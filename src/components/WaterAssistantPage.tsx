import { FormEvent, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { addDoc, collection, deleteDoc, doc, serverTimestamp } from 'firebase/firestore';
import { Send, Trash2, AlertTriangle, RefreshCw, MessageSquareText } from 'lucide-react';
import { OperationType, db, handleFirestoreError, stripUndefined } from '../firebase';
import {
  FarmGuideline,
  LIMITS,
  SensorReading,
  WaterInteraction,
  formatTimestamp,
  isDeviceOnline,
} from '../types';

interface WaterAssistantPageProps {
  user: User;
  reading: SensorReading | null;
  guidelines: FarmGuideline[];
  interactions: WaterInteraction[];
  interactionsLoading: boolean;
}

interface PendingSavePayload {
  userId: string;
  userEmail: string;
  userName: string;
  prompt: string;
  response: string;
  summary: string;
  tankLevel: number;
  soilMoisture: number;
  pumpStatus: 'ON' | 'OFF';
  mode: 'Automatic' | 'Manual';
}

const STARTER_QUESTIONS = [
  'Should I water my crops right now?',
  'Why is my pump ON or OFF right now?',
  'Is my water tank level safe for today?',
  'What does my current soil moisture mean for vegetables?',
];

const REQUEST_TIMEOUT_MS = 40_000;

function toTimestampMs(ts: unknown): number {
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function WaterAssistantPage({
  user,
  reading,
  guidelines,
  interactions,
  interactionsLoading,
}: WaterAssistantPageProps) {
  const [promptInput, setPromptInput] = useState('');
  const [sending, setSending] = useState(false);
  const [progressText, setProgressText] = useState('Checking sensors...');
  const [assistantError, setAssistantError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [pendingSave, setPendingSave] = useState<PendingSavePayload | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [retryingSave, setRetryingSave] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const online = isDeviceOnline(reading?.timestamp);

  useEffect(() => {
    if (!sending) {
      setProgressText('Checking sensors...');
      return;
    }
    setProgressText('Checking sensors...');
    const t1 = setTimeout(() => setProgressText('Reading farm guidelines...'), 1500);
    const t2 = setTimeout(() => setProgressText('Writing your answer...'), 3500);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [sending]);

  // Ordered oldest-to-newest for multi-turn conversation flow in the main pane
  const conversationTurns = [...interactions].sort((a, b) => {
    const aMs =
      a.createdAt && typeof a.createdAt === 'object' && 'toMillis' in a.createdAt
        ? (a.createdAt as { toMillis: () => number }).toMillis()
        : 0;
    const bMs =
      b.createdAt && typeof b.createdAt === 'object' && 'toMillis' in b.createdAt
        ? (b.createdAt as { toMillis: () => number }).toMillis()
        : 0;
    return aMs - bMs;
  });

  const persistInteraction = async (payload: PendingSavePayload): Promise<void> => {
    const path = `users/${user.uid}/interactions`;
    const cleanPayload = stripUndefined({
      ...payload,
      createdAt: serverTimestamp(),
    });
    try {
      await addDoc(collection(db, path), cleanPayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleSubmit = async (e?: FormEvent, overridePrompt?: string) => {
    if (e) e.preventDefault();
    const trimmed = (overridePrompt ?? promptInput).trim().slice(0, LIMITS.PROMPT_MAX);
    if (!trimmed || sending) return;

    setAssistantError(null);
    setLastFailedPrompt(null);
    setSaveError(null);
    setSending(true);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const idToken = await user.getIdToken();

      // Limit context: last 6 conversation messages (3 turns) + 5 most recent guidelines (max 500 chars each)
      const recentHistory = conversationTurns
        .slice(-3)
        .flatMap((item) => [
          { role: 'user' as const, text: item.prompt },
          { role: 'model' as const, text: item.response },
        ])
        .slice(-6);

      const recentGuidelines = [...guidelines]
        .sort(
          (a, b) =>
            (toTimestampMs(b.updatedAt) || toTimestampMs(b.createdAt)) -
            (toTimestampMs(a.updatedAt) || toTimestampMs(a.createdAt)),
        )
        .slice(0, 5)
        .map((g) => ({
          title: g.title,
          category: g.category,
          content: g.content.slice(0, 500),
        }));

      const response = await fetch('/api/assistant', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          prompt: trimmed,
          history: recentHistory,
          sensorReadings: {
            tankLevel: reading?.tankLevel ?? 0,
            soilMoisture: reading?.soilMoisture ?? 0,
            pumpStatus: reading?.pumpStatus ?? 'OFF',
            mode: reading?.mode ?? 'Automatic',
            online,
            lastUpdated: reading ? formatTimestamp(reading.timestamp) : 'No reading yet',
          },
          guidelines: recentGuidelines,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        reply?: string;
        summary?: string;
        error?: string;
      };

      if (!response.ok || !data.reply) {
        throw new Error(data.error || 'Water Assistant could not respond. Please try again.');
      }

      const payload: PendingSavePayload = {
        userId: user.uid,
        userEmail: (user.email || 'unknown@farmer.local').slice(0, LIMITS.EMAIL_MAX),
        userName: (user.displayName || user.email || 'Farmer').slice(0, LIMITS.DISPLAY_NAME_MAX),
        prompt: trimmed,
        response: data.reply.slice(0, LIMITS.RESPONSE_MAX),
        summary: (data.summary || data.reply.slice(0, 150)).slice(0, LIMITS.SUMMARY_MAX),
        tankLevel: Math.max(0, Math.min(100, reading?.tankLevel ?? 0)),
        soilMoisture: Math.max(0, Math.min(100, reading?.soilMoisture ?? 0)),
        pumpStatus: reading?.pumpStatus === 'ON' ? 'ON' : 'OFF',
        mode: reading?.mode === 'Manual' ? 'Manual' : 'Automatic',
      };

      // Only clear input buffer AFTER Firestore save settles cleanly
      try {
        await persistInteraction(payload);
        setPendingSave(null);
        setPromptInput('');
      } catch (saveErr) {
        setPendingSave(payload);
        setSaveError(
          saveErr instanceof Error
            ? 'Received answer, but could not save to your history. Click Retry Save below.'
            : 'Could not save interaction. Please retry.',
        );
      }
    } catch (err) {
      setLastFailedPrompt(trimmed);
      if (err instanceof Error && err.name === 'AbortError') {
        setAssistantError(
          'Water Assistant took longer than 40 seconds to respond. Please try again.',
        );
      } else {
        setAssistantError(
          err instanceof Error ? err.message : 'Unable to reach Water Assistant right now.',
        );
      }
    } finally {
      clearTimeout(timeoutId);
      setSending(false);
    }
  };

  const handleRetrySave = async () => {
    if (!pendingSave || retryingSave) return;
    setRetryingSave(true);
    setSaveError(null);
    try {
      await persistInteraction(pendingSave);
      setPendingSave(null);
      setPromptInput('');
    } catch {
      setSaveError('Save still failed. Please check your connection and try Retry Save again.');
    } finally {
      setRetryingSave(false);
    }
  };

  const handleDeleteInteraction = async (interactionId: string) => {
    setDeletingId(interactionId);
    const path = `users/${user.uid}/interactions/${interactionId}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'interactions', interactionId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Water Assistant</h1>
        <p className="text-base text-slate-600 mt-1">
          Ask questions about your water supply, soil moisture, pump, or crop watering. Advice uses your live sensors and farm guidelines.
        </p>
      </div>

      {/* Unboxed Live Context Summary */}
      <div className="bg-white border border-slate-200 rounded-2xl px-5 py-3.5 text-sm text-slate-700 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-bold text-slate-900">Live context sent to assistant:</span>
        <span className="font-mono tabular-nums">
          Tank {reading ? `${Math.round(reading.tankLevel)}%` : '--'}
        </span>
        <span aria-hidden="true">·</span>
        <span className="font-mono tabular-nums">
          Soil {reading ? `${Math.round(reading.soilMoisture)}%` : '--'}
        </span>
        <span aria-hidden="true">·</span>
        <span>Pump {reading?.pumpStatus ?? 'OFF'}</span>
        <span aria-hidden="true">·</span>
        <span>{guidelines.length} farm guideline{guidelines.length === 1 ? '' : 's'} active</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Chat Area */}
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl flex flex-col min-h-[500px]">
          <div className="flex-1 p-5 sm:p-6 space-y-5 overflow-y-auto max-h-[540px]">
            {interactionsLoading ? (
              <div className="space-y-4" aria-busy="true">
                <div className="h-20 rounded-xl bg-slate-100 animate-pulse" />
                <div className="h-24 rounded-xl bg-slate-100 animate-pulse" />
              </div>
            ) : conversationTurns.length === 0 ? (
              <div className="py-8 text-center">
                <MessageSquareText className="w-10 h-10 text-teal-700 mx-auto mb-3" />
                <h2 className="text-lg font-bold text-slate-900 mb-2">
                  Ask your first farm water question
                </h2>
                <p className="text-base text-slate-600 max-w-md mx-auto mb-6">
                  Tap a quick question below or write your own question about watering and tank safety.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl mx-auto text-left">
                  {STARTER_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={sending}
                      onClick={() => void handleSubmit(undefined, q)}
                      className="min-h-[48px] p-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-teal-50 hover:border-teal-300 text-sm font-semibold text-slate-800 transition-colors text-left cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              conversationTurns.map((turn) => (
                <div key={turn.id} className="space-y-3">
                  {/* Farmer Prompt */}
                  <div className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl bg-teal-700 text-white px-4 py-3">
                      <p className="text-base leading-relaxed whitespace-pre-wrap">{turn.prompt}</p>
                      <p className="text-xs text-teal-100 mt-1.5 font-mono tabular-nums">
                        {formatTimestamp(turn.createdAt)} · Soil {Math.round(turn.soilMoisture)}% · Tank {Math.round(turn.tankLevel)}%
                      </p>
                    </div>
                  </div>

                  {/* Gemini Response */}
                  <div className="flex justify-start">
                    <div className="max-w-[90%] rounded-2xl bg-slate-100 border border-slate-200 text-slate-900 px-4 py-3.5">
                      <p className="text-xs font-bold text-teal-800 mb-1">Water Assistant</p>
                      <p className="text-base leading-relaxed whitespace-pre-wrap">{turn.response}</p>
                    </div>
                  </div>
                </div>
              ))
            )}

            {/* Pending unsaved preview if Firestore write failed */}
            {pendingSave && (
              <div className="space-y-3">
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl bg-teal-700 text-white px-4 py-3">
                    <p className="text-base leading-relaxed">{pendingSave.prompt}</p>
                  </div>
                </div>
                <div className="flex justify-start">
                  <div className="max-w-[90%] rounded-2xl bg-amber-50 border border-amber-300 text-slate-900 px-4 py-3.5">
                    <p className="text-xs font-bold text-amber-800 mb-1">Water Assistant (Unsaved)</p>
                    <p className="text-base leading-relaxed whitespace-pre-wrap">{pendingSave.response}</p>
                  </div>
                </div>
              </div>
            )}

            {sending && (
              <div className="flex justify-start">
                <div className="rounded-2xl bg-slate-100 border border-slate-200 px-4 py-3 text-base font-medium text-slate-700">
                  {progressText}
                </div>
              </div>
            )}
          </div>

          {/* Error & Retry Save Banners */}
          {assistantError && (
            <div role="alert" className="mx-5 mb-3 p-3.5 rounded-xl bg-red-50 border border-red-300 text-red-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                <p className="text-sm font-semibold">{assistantError}</p>
              </div>
              {lastFailedPrompt && (
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void handleSubmit(undefined, lastFailedPrompt)}
                  className="min-h-[40px] px-4 py-2 rounded-lg bg-red-700 text-white text-sm font-bold hover:bg-red-800 inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  Try again
                </button>
              )}
            </div>
          )}

          {saveError && pendingSave && (
            <div role="alert" className="mx-5 mb-3 p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-700" />
                <p className="text-sm font-semibold">{saveError}</p>
              </div>
              <button
                type="button"
                disabled={retryingSave}
                onClick={() => void handleRetrySave()}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-amber-700 text-white text-sm font-bold hover:bg-amber-800 inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                {retryingSave ? 'Saving...' : 'Retry Save'}
              </button>
            </div>
          )}

          {/* Prompt Input Form */}
          <form onSubmit={(e) => void handleSubmit(e)} className="p-4 sm:p-5 border-t border-slate-200 bg-slate-50 rounded-b-2xl">
            <label htmlFor="assistant-prompt" className="sr-only">
              Ask Water Assistant a question
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                id="assistant-prompt"
                type="text"
                maxLength={LIMITS.PROMPT_MAX}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder="Ask about watering, soil moisture, or tank supply..."
                disabled={sending}
                className="flex-1 min-h-[50px] px-4 py-3 rounded-xl border border-slate-300 bg-white text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
              <button
                type="submit"
                disabled={sending || !promptInput.trim()}
                className="min-h-[50px] px-6 py-3 rounded-xl bg-teal-700 text-white text-base font-bold hover:bg-teal-800 disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Send className="w-5 h-5" />
                {sending ? 'Sending...' : 'Ask'}
              </button>
            </div>
          </form>
        </section>

        {/* Private Chat History List */}
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5">
          <h2 className="text-lg font-bold text-slate-900 mb-1">Your Past Chats</h2>
          <p className="text-sm text-slate-600 mb-4">
            Saved privately to your account ({interactions.length}).
          </p>

          {interactions.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">
              No saved chats yet. Your questions and replies will appear here.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 max-h-[480px] overflow-y-auto">
              {interactions.map((item) => (
                <li key={item.id} className="py-3.5 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 line-clamp-2">
                        {item.prompt}
                      </p>
                      <p className="text-sm text-slate-600 mt-1 line-clamp-2">
                        {item.summary}
                      </p>
                      <p className="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
                        {formatTimestamp(item.createdAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={deletingId === item.id}
                      onClick={() => void handleDeleteInteraction(item.id)}
                      aria-label="Delete saved chat"
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
