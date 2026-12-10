import { FormEvent, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { Plus, Trash2, Edit3, FlaskConical, Users, BookOpen, AlertTriangle } from 'lucide-react';
import { OperationType, db, handleFirestoreError, stripUndefined } from '../firebase';
import {
  DeviceMode,
  FarmGuideline,
  GUIDELINE_CATEGORIES,
  GuidelineCategory,
  LIMITS,
  PumpState,
  SensorReading,
  WaterInteraction,
  formatTimestamp,
} from '../types';

interface AdminPageProps {
  user: User;
  guidelines: FarmGuideline[];
  onSimulateSensorData: (reading: SensorReading) => Promise<void>;
}

export function AdminPage({ user, guidelines, onSimulateSensorData }: AdminPageProps) {
  // Guideline Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<GuidelineCategory>('Soil Moisture');
  const [content, setContent] = useState('');
  const [savingGuideline, setSavingGuideline] = useState(false);
  const [guidelineError, setGuidelineError] = useState<string | null>(null);

  // Simulator State
  const [simTank, setSimTank] = useState(65);
  const [simSoil, setSimSoil] = useState(32);
  const [simMode, setSimMode] = useState<DeviceMode>('Automatic');
  const [simPump, setSimPump] = useState<PumpState>('ON');
  const [simulating, setSimulating] = useState(false);
  const [simFeedback, setSimFeedback] = useState<string | null>(null);

  // Consolidated All-Users Interactions State
  const [allInteractions, setAllInteractions] = useState<WaterInteraction[]>([]);
  const [interactionsLoading, setInteractionsLoading] = useState(true);
  const [interactionsError, setInteractionsError] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState('');

  useEffect(() => {
    const q = collectionGroup(db, 'interactions');
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: WaterInteraction[] = snapshot.docs.map((d) => {
          const data = d.data() as Omit<WaterInteraction, 'id'>;
          return { id: d.id, ...data };
        });
        list.sort((a, b) => {
          const aMs =
            a.createdAt && typeof a.createdAt === 'object' && 'toMillis' in a.createdAt
              ? (a.createdAt as { toMillis: () => number }).toMillis()
              : 0;
          const bMs =
            b.createdAt && typeof b.createdAt === 'object' && 'toMillis' in b.createdAt
              ? (b.createdAt as { toMillis: () => number }).toMillis()
              : 0;
          return bMs - aMs;
        });
        setAllInteractions(list);
        setInteractionsLoading(false);
        setInteractionsError(null);
      },
      (err) => {
        setInteractionsLoading(false);
        setInteractionsError(err.message);
        handleFirestoreError(err, OperationType.LIST, 'collectionGroup/interactions');
      },
    );
    return () => unsubscribe();
  }, []);

  const handleGuidelineSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim().slice(0, LIMITS.GUIDELINE_TITLE_MAX);
    const cleanContent = content.trim().slice(0, LIMITS.GUIDELINE_CONTENT_MAX);
    if (!cleanTitle || !cleanContent) {
      setGuidelineError('Please enter both a guideline title and details.');
      return;
    }

    setGuidelineError(null);
    setSavingGuideline(true);
    try {
      if (editingId) {
        const path = `guidelines/${editingId}`;
        try {
          await updateDoc(
            doc(db, 'guidelines', editingId),
            stripUndefined({
              title: cleanTitle,
              category,
              content: cleanContent,
              updatedAt: serverTimestamp(),
            }),
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        const path = 'guidelines';
        try {
          await addDoc(
            collection(db, 'guidelines'),
            stripUndefined({
              title: cleanTitle,
              category,
              content: cleanContent,
              authorId: user.uid,
              authorEmail: (user.email || '').slice(0, LIMITS.EMAIL_MAX),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      }

      setEditingId(null);
      setTitle('');
      setCategory('Soil Moisture');
      setContent('');
    } catch (err) {
      setGuidelineError(err instanceof Error ? err.message : 'Failed to save guideline.');
    } finally {
      setSavingGuideline(false);
    }
  };

  const handleEditGuideline = (g: FarmGuideline) => {
    setEditingId(g.id);
    setTitle(g.title);
    setCategory(g.category);
    setContent(g.content);
    setGuidelineError(null);
  };

  const handleDeleteGuideline = async (id: string) => {
    const path = `guidelines/${id}`;
    try {
      await deleteDoc(doc(db, 'guidelines', id));
      if (editingId === id) {
        setEditingId(null);
        setTitle('');
        setContent('');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const applyPreset = (tank: number, soil: number, pump: PumpState, mode: DeviceMode = 'Automatic') => {
    setSimTank(tank);
    setSimSoil(soil);
    setSimPump(pump);
    setSimMode(mode);
  };

  const handleSimulate = async () => {
    setSimulating(true);
    setSimFeedback(null);
    try {
      await onSimulateSensorData({
        tankLevel: simTank,
        soilMoisture: simSoil,
        pumpStatus: simPump,
        mode: simMode,
        timestamp: Date.now(),
      });
      setSimFeedback(
        `Simulated reading sent: Tank ${simTank}%, Soil ${simSoil}%, Pump ${simPump} (${simMode}).`,
      );
    } catch (err) {
      setSimFeedback(
        err instanceof Error ? `Simulation error: ${err.message}` : 'Failed to write simulated data.',
      );
    } finally {
      setSimulating(false);
    }
  };

  const filteredInteractions = allInteractions.filter((item) => {
    if (!searchFilter.trim()) return true;
    const term = searchFilter.toLowerCase();
    return (
      item.userName.toLowerCase().includes(term) ||
      item.userEmail.toLowerCase().includes(term) ||
      item.prompt.toLowerCase().includes(term) ||
      item.summary.toLowerCase().includes(term)
    );
  });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Super Admin Console</h1>
        <p className="text-base text-slate-600 mt-1">
          Manage farm water guidelines for the AI Water Assistant, simulate sensor readings for hardware-free testing, and review all farmer chat summaries.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Farm Guidelines Management */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-6 h-6 text-teal-700" />
            <h2 className="text-xl font-bold text-slate-900">Farm Water Guidelines</h2>
          </div>

          <form onSubmit={(e) => void handleGuidelineSubmit(e)} className="space-y-4 bg-slate-50 border border-slate-200 rounded-xl p-5">
            <h3 className="text-base font-bold text-slate-900">
              {editingId ? 'Edit Guideline' : 'Add New Guideline'}
            </h3>

            {guidelineError && (
              <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm font-medium text-red-800">
                {guidelineError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="guideline-title" className="block text-sm font-semibold text-slate-800 mb-1.5">
                  Title
                </label>
                <input
                  id="guideline-title"
                  type="text"
                  maxLength={LIMITS.GUIDELINE_TITLE_MAX}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Tomato Soil Moisture Target"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-base text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="guideline-category" className="block text-sm font-semibold text-slate-800 mb-1.5">
                  Category
                </label>
                <select
                  id="guideline-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as GuidelineCategory)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-base text-slate-900"
                >
                  {GUIDELINE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="guideline-content" className="block text-sm font-semibold text-slate-800 mb-1.5">
                Guideline Details
              </label>
              <textarea
                id="guideline-content"
                rows={3}
                maxLength={LIMITS.GUIDELINE_CONTENT_MAX}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Write plain instructions for farmers and the AI assistant..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-base text-slate-900"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={savingGuideline}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-teal-700 text-white text-sm font-bold hover:bg-teal-800 disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {savingGuideline
                  ? 'Saving...'
                  : editingId
                    ? 'Save Changes'
                    : 'Upload Guideline'}
              </button>

              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setTitle('');
                    setContent('');
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          {/* Existing Guidelines List */}
          {guidelines.length === 0 ? (
            <p className="text-base text-slate-600">
              No guidelines uploaded yet. Add ideal crop moisture, irrigation tips, or tank safety limits above.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200">
              {guidelines.map((g) => (
                <li key={g.id} className="py-4 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 mb-1">
                      <span className="font-bold text-teal-800">{g.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>Updated {formatTimestamp(g.updatedAt)}</span>
                    </div>
                    <h4 className="text-base font-bold text-slate-900">{g.title}</h4>
                    <p className="text-sm text-slate-700 mt-1 leading-relaxed whitespace-pre-wrap">
                      {g.content}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleEditGuideline(g)}
                      aria-label="Edit guideline"
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteGuideline(g.id)}
                      aria-label="Delete guideline"
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Right: Hardware-Free Sensor Simulator */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <FlaskConical className="w-6 h-6 text-amber-700" />
            <h2 className="text-xl font-bold text-slate-900">Test Without Hardware</h2>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Write sample sensor readings to <code className="font-mono">/device/readings</code> and <code className="font-mono">/device/history</code> in Firebase Realtime Database.
          </p>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => applyPreset(75, 28, 'ON', 'Automatic')}
              className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer"
            >
              Dry Soil + Irrigating
            </button>
            <button
              type="button"
              onClick={() => applyPreset(15, 30, 'OFF', 'Automatic')}
              className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer"
            >
              Low Tank Protection
            </button>
            <button
              type="button"
              onClick={() => applyPreset(82, 58, 'OFF', 'Automatic')}
              className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer"
            >
              Healthy &amp; Full
            </button>
            <button
              type="button"
              onClick={() => applyPreset(60, 80, 'OFF', 'Automatic')}
              className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer"
            >
              Too Wet Warning
            </button>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-sm font-semibold text-slate-800 mb-1">
                <label htmlFor="sim-tank">Tank Water Level</label>
                <span className="font-mono tabular-nums">{simTank}%</span>
              </div>
              <input
                id="sim-tank"
                type="range"
                min={0}
                max={100}
                value={simTank}
                onChange={(e) => setSimTank(Number(e.target.value))}
                className="w-full accent-teal-700"
              />
            </div>

            <div>
              <div className="flex justify-between text-sm font-semibold text-slate-800 mb-1">
                <label htmlFor="sim-soil">Soil Moisture</label>
                <span className="font-mono tabular-nums">{simSoil}%</span>
              </div>
              <input
                id="sim-soil"
                type="range"
                min={0}
                max={100}
                value={simSoil}
                onChange={(e) => setSimSoil(Number(e.target.value))}
                className="w-full accent-amber-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="sim-pump" className="block text-sm font-semibold text-slate-800 mb-1">
                  Pump Status
                </label>
                <select
                  id="sim-pump"
                  value={simPump}
                  onChange={(e) => setSimPump(e.target.value as PumpState)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900"
                >
                  <option value="OFF">OFF</option>
                  <option value="ON">ON</option>
                </select>
              </div>
              <div>
                <label htmlFor="sim-mode" className="block text-sm font-semibold text-slate-800 mb-1">
                  Mode
                </label>
                <select
                  id="sim-mode"
                  value={simMode}
                  onChange={(e) => setSimMode(e.target.value as DeviceMode)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900"
                >
                  <option value="Automatic">Automatic</option>
                  <option value="Manual">Manual</option>
                </select>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={simulating}
            onClick={() => void handleSimulate()}
            className="min-h-[48px] w-full px-5 py-3 rounded-xl bg-slate-900 text-white text-base font-bold hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
          >
            {simulating ? 'Writing to Realtime Database...' : 'Simulate sensor data'}
          </button>

          {simFeedback && (
            <p className="text-sm font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3">
              {simFeedback}
            </p>
          )}
        </section>
      </div>

      {/* Consolidated All Users Chat Summaries & Interactions */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Users className="w-6 h-6 text-teal-700" />
            <div>
              <h2 className="text-xl font-bold text-slate-900">All Farmer Chat Summaries &amp; Interactions</h2>
              <p className="text-sm text-slate-600">
                Consolidated Water Assistant interactions across all users ({allInteractions.length}).
              </p>
            </div>
          </div>

          <input
            type="search"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder="Filter by farmer name, email, or topic..."
            className="min-h-[44px] sm:w-72 px-4 py-2 rounded-xl border border-slate-300 bg-slate-50 text-sm text-slate-900"
          />
        </div>

        {interactionsError && (
          <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 flex items-center gap-2.5 text-sm font-medium">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span>{interactionsError}</span>
          </div>
        )}

        {interactionsLoading ? (
          <div className="h-32 rounded-xl bg-slate-100 animate-pulse" />
        ) : filteredInteractions.length === 0 ? (
          <p className="text-base text-slate-600 py-4">
            No matching farmer chat interactions found.
          </p>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredInteractions.map((item) => (
              <details key={`${item.userId}-${item.id}`} className="py-4 first:pt-0 last:pb-0 group">
                <summary className="cursor-pointer list-none flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mb-1">
                      <span className="font-bold text-slate-900 text-sm">{item.userName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.userEmail}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatTimestamp(item.createdAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        Tank {Math.round(item.tankLevel)}% / Soil {Math.round(item.soilMoisture)}%
                      </span>
                    </div>
                    <p className="text-base font-semibold text-slate-800">{item.summary}</p>
                  </div>
                  <span className="text-sm font-bold text-teal-700 shrink-0 group-open:hidden">
                    View full chat
                  </span>
                  <span className="text-sm font-bold text-slate-500 shrink-0 hidden group-open:inline">
                    Hide details
                  </span>
                </summary>

                <div className="mt-3 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-sm">
                  <div>
                    <p className="font-bold text-slate-900">Farmer Prompt:</p>
                    <p className="text-slate-700 whitespace-pre-wrap">{item.prompt}</p>
                  </div>
                  <div>
                    <p className="font-bold text-teal-800">Water Assistant Reply:</p>
                    <p className="text-slate-700 whitespace-pre-wrap">{item.response}</p>
                  </div>
                </div>
              </details>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
