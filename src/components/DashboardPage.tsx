import { useState } from 'react';
import {
  Droplets,
  Sprout,
  Power,
  Wifi,
  WifiOff,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Clock,
} from 'lucide-react';
import {
  DeviceControl,
  DeviceMode,
  PumpState,
  SensorReading,
  SemanticTone,
  formatTimestamp,
  getIrrigationStage,
  getPlainStatusMessage,
  getSoilStatus,
  getTankStatus,
  isDeviceOnline,
} from '../types';

interface DashboardPageProps {
  reading: SensorReading | null;
  control: DeviceControl | null;
  rtdbLoading: boolean;
  rtdbError: string | null;
  onUpdateControl: (nextMode: DeviceMode, nextPump: PumpState) => Promise<void>;
}

const TONE_CLASSES: Record<
  SemanticTone,
  { bg: string; border: string; text: string; bar: string }
> = {
  green: {
    bg: 'bg-emerald-50',
    border: 'border-emerald-300',
    text: 'text-emerald-900',
    bar: 'bg-emerald-600',
  },
  yellow: {
    bg: 'bg-amber-50',
    border: 'border-amber-300',
    text: 'text-amber-900',
    bar: 'bg-amber-500',
  },
  red: {
    bg: 'bg-red-50',
    border: 'border-red-300',
    text: 'text-red-900',
    bar: 'bg-red-600',
  },
};

function ToneIcon({ tone }: { tone: SemanticTone }) {
  if (tone === 'green') return <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0" />;
  if (tone === 'yellow') return <AlertTriangle className="w-6 h-6 text-amber-700 shrink-0" />;
  return <XCircle className="w-6 h-6 text-red-700 shrink-0" />;
}

const TRACKER_STEPS = [
  { step: 1, title: 'Check soil', detail: 'Reads soil moisture' },
  { step: 2, title: 'Check tank', detail: 'Needs tank > 20%' },
  { step: 3, title: 'Pump ON', detail: 'Waters if soil < 40%' },
  { step: 4, title: 'Soil moist', detail: 'Reaches 60% target' },
  { step: 5, title: 'Pump OFF', detail: 'Stops safely' },
];

export function DashboardPage({
  reading,
  control,
  rtdbLoading,
  rtdbError,
  onUpdateControl,
}: DashboardPageProps) {
  const [savingControl, setSavingControl] = useState(false);
  const [controlError, setControlError] = useState<string | null>(null);

  const online = isDeviceOnline(reading?.timestamp);
  const tankStatus = reading ? getTankStatus(reading.tankLevel) : null;
  const soilStatus = reading ? getSoilStatus(reading.soilMoisture) : null;
  const plainStatus = getPlainStatusMessage(reading, online);
  const currentStage = getIrrigationStage(reading);

  const activeMode: DeviceMode = control?.mode ?? reading?.mode ?? 'Automatic';
  const activePumpCommand: PumpState = control?.pumpCommand ?? reading?.pumpStatus ?? 'OFF';
  const actualPumpStatus: PumpState = reading?.pumpStatus ?? 'OFF';

  const handleModeChange = async (nextMode: DeviceMode) => {
    setControlError(null);
    setSavingControl(true);
    try {
      // When switching to Automatic, command defaults to OFF so manual override doesn't linger
      const nextPump = nextMode === 'Automatic' ? 'OFF' : activePumpCommand;
      await onUpdateControl(nextMode, nextPump);
    } catch (err) {
      setControlError(err instanceof Error ? err.message : 'Could not change mode. Please try again.');
    } finally {
      setSavingControl(false);
    }
  };

  const handlePumpToggle = async () => {
    if (activeMode !== 'Manual') return;
    setControlError(null);
    setSavingControl(true);
    try {
      const nextPump: PumpState = activePumpCommand === 'ON' ? 'OFF' : 'ON';
      await onUpdateControl('Manual', nextPump);
    } catch (err) {
      setControlError(err instanceof Error ? err.message : 'Could not send pump command. Please try again.');
    } finally {
      setSavingControl(false);
    }
  };

  if (rtdbLoading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="h-24 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="h-52 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          <div className="h-52 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          <div className="h-52 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Page Title & Live Connection Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Farm Water Dashboard</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <Clock className="w-4 h-4 text-slate-500" />
            <span>Last update:</span>
            <span className="font-mono tabular-nums font-medium text-slate-800">
              {reading ? formatTimestamp(reading.timestamp) : 'No readings yet'}
            </span>
          </div>
        </div>

        <div
          className={`inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl border text-base font-semibold ${
            online
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-red-50 border-red-300 text-red-900'
          }`}
        >
          {online ? (
            <>
              <Wifi className="w-5 h-5 text-emerald-700 shrink-0" />
              <span>Device Online · Good</span>
            </>
          ) : (
            <>
              <WifiOff className="w-5 h-5 text-red-700 shrink-0" />
              <span>Device Offline · Problem</span>
            </>
          )}
        </div>
      </div>

      {rtdbError && (
        <div role="alert" className="p-4 rounded-2xl bg-red-50 border border-red-300 text-red-900">
          <p className="font-bold text-base">Realtime Database connection issue</p>
          <p className="text-sm mt-1 leading-relaxed">{rtdbError}</p>
        </div>
      )}

      {/* Plain-Language Status Banner */}
      <section
        aria-label="Current farm water message"
        className={`p-5 sm:p-6 rounded-2xl border ${TONE_CLASSES[plainStatus.tone].bg} ${TONE_CLASSES[plainStatus.tone].border} ${TONE_CLASSES[plainStatus.tone].text}`}
      >
        <div className="flex items-start gap-3.5">
          <ToneIcon tone={plainStatus.tone} />
          <div>
            <p className="text-sm font-semibold">
              Current Status: {plainStatus.toneWord}
            </p>
            <p className="text-xl sm:text-2xl font-bold mt-1 leading-snug">
              {plainStatus.message}
            </p>
          </div>
        </div>
      </section>

      {/* 3 Primary Sensor & Pump Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Tank Water Level Card */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <Droplets className="w-6 h-6 text-teal-700" />
                <h2 className="text-lg font-bold text-slate-900">Tank Water Level</h2>
              </div>
              {tankStatus && <ToneIcon tone={tankStatus.tone} />}
            </div>

            <div className="flex items-baseline gap-3 mb-3">
              <span className="text-4xl sm:text-5xl font-bold font-mono tabular-nums text-slate-900">
                {reading ? `${Math.round(reading.tankLevel)}%` : '--'}
              </span>
              {tankStatus && (
                <span className={`text-lg font-bold ${TONE_CLASSES[tankStatus.tone].text}`}>
                  {tankStatus.label} · {tankStatus.toneWord}
                </span>
              )}
            </div>

            <div className="w-full h-4 bg-slate-100 rounded-full overflow-hidden border border-slate-200 mb-4">
              <div
                className={`h-full transition-all duration-300 ${
                  tankStatus ? TONE_CLASSES[tankStatus.tone].bar : 'bg-slate-400'
                }`}
                style={{ width: `${reading ? Math.max(0, Math.min(100, reading.tankLevel)) : 0}%` }}
              />
            </div>
          </div>

          <p className="text-base text-slate-700 leading-relaxed">
            {tankStatus ? tankStatus.helper : 'Waiting for ultrasonic tank sensor reading.'}
          </p>
        </div>

        {/* Soil Moisture Card */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <Sprout className="w-6 h-6 text-emerald-700" />
                <h2 className="text-lg font-bold text-slate-900">Soil Moisture</h2>
              </div>
              {soilStatus && <ToneIcon tone={soilStatus.tone} />}
            </div>

            <div className="flex items-baseline gap-3 mb-3">
              <span className="text-4xl sm:text-5xl font-bold font-mono tabular-nums text-slate-900">
                {reading ? `${Math.round(reading.soilMoisture)}%` : '--'}
              </span>
              {soilStatus && (
                <span className={`text-lg font-bold ${TONE_CLASSES[soilStatus.tone].text}`}>
                  {soilStatus.label} · {soilStatus.toneWord}
                </span>
              )}
            </div>

            <div className="w-full h-4 bg-slate-100 rounded-full overflow-hidden border border-slate-200 mb-4">
              <div
                className={`h-full transition-all duration-300 ${
                  soilStatus ? TONE_CLASSES[soilStatus.tone].bar : 'bg-slate-400'
                }`}
                style={{ width: `${reading ? Math.max(0, Math.min(100, reading.soilMoisture)) : 0}%` }}
              />
            </div>
          </div>

          <p className="text-base text-slate-700 leading-relaxed">
            {soilStatus ? soilStatus.helper : 'Waiting for capacitive soil moisture reading.'}
          </p>
        </div>

        {/* Water Pump Status Card */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <Power className="w-6 h-6 text-slate-800" />
                <h2 className="text-lg font-bold text-slate-900">Water Pump</h2>
              </div>
              <ToneIcon tone={actualPumpStatus === 'ON' ? 'yellow' : 'green'} />
            </div>

            <div className="flex items-baseline gap-3 mb-3">
              <span className="text-4xl sm:text-5xl font-bold font-mono text-slate-900">
                {actualPumpStatus}
              </span>
              <span
                className={`text-lg font-bold ${
                  actualPumpStatus === 'ON' ? 'text-amber-800' : 'text-emerald-800'
                }`}
              >
                {actualPumpStatus === 'ON' ? 'Watering Now' : 'Resting'}
              </span>
            </div>

            <p className="text-sm font-medium text-slate-600 mb-4">
              Mode: <span className="font-bold text-slate-900">{activeMode}</span>
              {control?.pumpCommand && activeMode === 'Manual' && (
                <>
                  {' · '}Commanded: <span className="font-bold text-slate-900">{control.pumpCommand}</span>
                </>
              )}
            </p>
          </div>

          <p className="text-base text-slate-700 leading-relaxed">
            {activeMode === 'Automatic'
              ? 'Automatic mode controls the pump using your soil and tank limits.'
              : 'Manual mode lets you turn the pump ON or OFF directly.'}
          </p>
        </div>
      </section>

      {/* Big Farmer-Friendly Mode Switch & Pump Control */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
          <div>
            <h2 className="text-xl font-bold text-slate-900 mb-2">Pump Control Mode</h2>
            <p className="text-base text-slate-700 mb-5 leading-relaxed">
              Choose <strong>Automatic</strong> so the controller waters crops on its own, or choose <strong>Manual</strong> to turn the pump ON and OFF yourself.
            </p>

            <div className="grid grid-cols-2 gap-3 bg-slate-100 p-1.5 rounded-xl">
              <button
                type="button"
                disabled={savingControl}
                onClick={() => void handleModeChange('Automatic')}
                className={`min-h-[54px] px-4 py-3 rounded-lg text-base font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  activeMode === 'Automatic'
                    ? 'bg-teal-700 text-white'
                    : 'bg-transparent text-slate-700 hover:bg-white'
                }`}
              >
                Automatic
              </button>
              <button
                type="button"
                disabled={savingControl}
                onClick={() => void handleModeChange('Manual')}
                className={`min-h-[54px] px-4 py-3 rounded-lg text-base font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  activeMode === 'Manual'
                    ? 'bg-teal-700 text-white'
                    : 'bg-transparent text-slate-700 hover:bg-white'
                }`}
              >
                Manual
              </button>
            </div>
          </div>

          <div className="flex flex-col justify-center">
            <h3 className="text-lg font-bold text-slate-900 mb-2">Manual Pump Switch</h3>
            {controlError && (
              <div role="alert" className="mb-3 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 font-medium">
                {controlError}
              </div>
            )}
            <button
              type="button"
              disabled={activeMode !== 'Manual' || savingControl}
              onClick={() => void handlePumpToggle()}
              className={`min-h-[68px] w-full px-6 py-4 rounded-2xl text-xl font-bold flex items-center justify-center gap-3 transition-colors ${
                activeMode !== 'Manual'
                  ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                  : activePumpCommand === 'ON'
                    ? 'bg-red-600 hover:bg-red-700 text-white cursor-pointer'
                    : 'bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer'
              }`}
            >
              <Power className="w-7 h-7 shrink-0" />
              {savingControl
                ? 'Sending command...'
                : activeMode !== 'Manual'
                  ? 'Pump Button Disabled (Automatic Mode)'
                  : activePumpCommand === 'ON'
                    ? 'Turn Pump OFF'
                    : 'Turn Pump ON'}
            </button>
            <p className="mt-2.5 text-sm text-slate-600">
              {activeMode === 'Automatic'
                ? 'Switch to Manual mode above to enable the Pump ON/OFF button.'
                : `Current pump command in database: ${activePumpCommand}`}
            </p>
          </div>
        </div>
      </section>

      {/* Step-by-Step Irrigation Tracker */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-6">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Step-by-Step Irrigation Tracker</h2>
            <p className="text-base text-slate-600 mt-1">
              Default automatic rule: Turns pump ON when soil is below 40% and tank is above 20%; stops when soil reaches 60% or tank drops to 20% or below.
            </p>
          </div>
        </div>

        <ol className="grid grid-cols-1 sm:grid-cols-5 gap-3">
          {TRACKER_STEPS.map((item) => {
            const isCurrent = item.step === currentStage;
            const isCompleted = item.step < currentStage;
            return (
              <li
                key={item.step}
                className={`p-4 rounded-xl border transition-colors ${
                  isCurrent
                    ? 'bg-teal-50 border-teal-600 text-teal-950'
                    : isCompleted
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="font-mono text-sm font-bold">Step {item.step}</span>
                  <span className="text-xs font-bold">
                    {isCurrent ? 'Current' : isCompleted ? 'Done' : 'Next'}
                  </span>
                </div>
                <p className="text-base font-bold">{item.title}</p>
                <p className="text-sm mt-0.5 opacity-90">{item.detail}</p>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
