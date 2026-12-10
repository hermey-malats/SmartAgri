import { useMemo, useState } from 'react';
import { HistoryEntry, formatTimestamp, getSoilStatus, getTankStatus } from '../types';

interface HistoryPageProps {
  history: HistoryEntry[];
  loading: boolean;
  error: string | null;
}

export function HistoryPage({ history, loading, error }: HistoryPageProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  // Oldest-to-newest for chart left-to-right, newest-to-oldest for table
  const chartData = useMemo(() => {
    const sorted = [...history].sort((a, b) => a.timestamp - b.timestamp);
    return sorted.slice(-30);
  }, [history]);

  const tableRows = useMemo(() => {
    return [...history].sort((a, b) => b.timestamp - a.timestamp).slice(0, 50);
  }, [history]);

  const chartDimensions = {
    width: 820,
    height: 280,
    padLeft: 48,
    padRight: 20,
    padTop: 20,
    padBottom: 42,
  };

  const innerWidth = chartDimensions.width - chartDimensions.padLeft - chartDimensions.padRight;
  const innerHeight = chartDimensions.height - chartDimensions.padTop - chartDimensions.padBottom;

  const getX = (idx: number, count: number) => {
    if (count <= 1) return chartDimensions.padLeft + innerWidth / 2;
    return chartDimensions.padLeft + (idx / (count - 1)) * innerWidth;
  };

  const getY = (val: number) => {
    const clamped = Math.max(0, Math.min(100, val));
    return chartDimensions.padTop + innerHeight - (clamped / 100) * innerHeight;
  };

  const soilPath = useMemo(() => {
    if (chartData.length === 0) return '';
    return chartData
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${getX(i, chartData.length).toFixed(1)} ${getY(pt.soilMoisture).toFixed(1)}`)
      .join(' ');
  }, [chartData]);

  const tankPath = useMemo(() => {
    if (chartData.length === 0) return '';
    return chartData
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${getX(i, chartData.length).toFixed(1)} ${getY(pt.tankLevel).toFixed(1)}`)
      .join(' ');
  }, [chartData]);

  const inspectedPoint =
    selectedIdx !== null && chartData[selectedIdx] ? chartData[selectedIdx] : chartData[chartData.length - 1] ?? null;

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="h-72 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Sensor History</h1>
        <p className="text-base text-slate-600 mt-1">
          Past soil moisture, tank water level, and pump activity saved from your ESP32 device.
        </p>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-2xl bg-red-50 border border-red-300 text-red-900">
          <p className="font-bold text-base">Could not load sensor history</p>
          <p className="text-sm mt-1">{error}</p>
        </div>
      )}

      {chartData.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <h2 className="text-xl font-bold text-slate-900 mb-2">No sensor history recorded yet</h2>
          <p className="text-base text-slate-600 max-w-lg mx-auto">
            When your ESP32 sends readings to the Realtime Database under <code className="font-mono text-sm">/device/history</code> (or when an administrator runs a sensor simulation), your chart and table will appear here.
          </p>
        </div>
      ) : (
        <>
          {/* Line Chart Card */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-5">
              <div>
                <h2 className="text-xl font-bold text-slate-900">Tank &amp; Soil Trend</h2>
                {inspectedPoint && (
                  <p className="text-sm text-slate-600 mt-1 font-mono tabular-nums">
                    {formatTimestamp(inspectedPoint.timestamp)} · Tank {Math.round(inspectedPoint.tankLevel)}% · Soil {Math.round(inspectedPoint.soilMoisture)}% · Pump {inspectedPoint.pumpStatus}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-5 text-sm font-semibold text-slate-700">
                <span className="inline-flex items-center gap-2">
                  <span className="w-4 h-1 rounded bg-teal-700 inline-block" />
                  Tank Water (%)
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="w-4 h-1 rounded bg-amber-600 inline-block" />
                  Soil Moisture (%)
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-emerald-600 inline-block" />
                  Pump ON
                </span>
              </div>
            </div>

            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartDimensions.width} ${chartDimensions.height}`}
                className="w-full min-w-[540px] h-auto select-none"
                role="img"
                aria-label="Line chart of tank water level and soil moisture over time"
              >
                {/* Horizontal grid lines */}
                {[0, 20, 40, 60, 80, 100].map((tick) => {
                  const y = getY(tick);
                  return (
                    <g key={tick}>
                      <line
                        x1={chartDimensions.padLeft}
                        y1={y}
                        x2={chartDimensions.width - chartDimensions.padRight}
                        y2={y}
                        stroke={tick === 20 || tick === 40 ? '#cbd5e1' : '#e2e8f0'}
                        strokeDasharray={tick === 20 || tick === 40 ? '4 4' : undefined}
                        strokeWidth={1}
                      />
                      <text
                        x={chartDimensions.padLeft - 8}
                        y={y + 4}
                        textAnchor="end"
                        className="fill-slate-500 text-[11px] font-mono"
                      >
                        {tick}%
                      </text>
                    </g>
                  );
                })}

                {/* Tank & Soil Lines */}
                <path d={tankPath} fill="none" stroke="#0f766e" strokeWidth={3} strokeLinejoin="round" />
                <path d={soilPath} fill="none" stroke="#d97706" strokeWidth={3} strokeLinejoin="round" />

                {/* Interactive data points */}
                {chartData.map((pt, i) => {
                  const cx = getX(i, chartData.length);
                  const cyTank = getY(pt.tankLevel);
                  const cySoil = getY(pt.soilMoisture);
                  const isActive = selectedIdx === i;
                  return (
                    <g
                      key={pt.id}
                      onMouseEnter={() => setSelectedIdx(i)}
                      onClick={() => setSelectedIdx(i)}
                      className="cursor-pointer"
                    >
                      {pt.pumpStatus === 'ON' && (
                        <circle
                          cx={cx}
                          cy={chartDimensions.height - chartDimensions.padBottom + 14}
                          r={4.5}
                          fill="#059669"
                        />
                      )}
                      <circle
                        cx={cx}
                        cy={cyTank}
                        r={isActive ? 6 : 3.5}
                        fill="#0f766e"
                        stroke="#ffffff"
                        strokeWidth={1.5}
                      />
                      <circle
                        cx={cx}
                        cy={cySoil}
                        r={isActive ? 6 : 3.5}
                        fill="#d97706"
                        stroke="#ffffff"
                        strokeWidth={1.5}
                      />
                    </g>
                  );
                })}

                {/* Start & End time labels */}
                {chartData.length > 0 && (
                  <>
                    <text
                      x={chartDimensions.padLeft}
                      y={chartDimensions.height - 6}
                      textAnchor="start"
                      className="fill-slate-500 text-[11px] font-mono"
                    >
                      {formatTimestamp(chartData[0].timestamp)}
                    </text>
                    <text
                      x={chartDimensions.width - chartDimensions.padRight}
                      y={chartDimensions.height - 6}
                      textAnchor="end"
                      className="fill-slate-500 text-[11px] font-mono"
                    >
                      {formatTimestamp(chartData[chartData.length - 1].timestamp)}
                    </text>
                  </>
                )}
              </svg>
            </div>
          </section>

          {/* Readings Table */}
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-xl font-bold text-slate-900">Recorded Readings</h2>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-sm font-bold text-slate-700">
                    <th className="py-3.5 px-5">Time</th>
                    <th className="py-3.5 px-5 text-right">Soil Moisture</th>
                    <th className="py-3.5 px-5 text-right">Tank Level</th>
                    <th className="py-3.5 px-5">Pump</th>
                    <th className="py-3.5 px-5">Mode</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-base">
                  {tableRows.map((row) => {
                    const soil = getSoilStatus(row.soilMoisture);
                    const tank = getTankStatus(row.tankLevel);
                    return (
                      <tr key={row.id} className="hover:bg-slate-50">
                        <td className="py-3.5 px-5 font-mono tabular-nums text-sm text-slate-700 whitespace-nowrap">
                          {formatTimestamp(row.timestamp)}
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <span className="font-mono tabular-nums font-bold text-slate-900">
                            {Math.round(row.soilMoisture)}%
                          </span>
                          <span
                            className={`ml-2 text-sm font-semibold ${
                              soil.tone === 'green'
                                ? 'text-emerald-700'
                                : soil.tone === 'yellow'
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                            }`}
                          >
                            {soil.label}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <span className="font-mono tabular-nums font-bold text-slate-900">
                            {Math.round(row.tankLevel)}%
                          </span>
                          <span
                            className={`ml-2 text-sm font-semibold ${
                              tank.tone === 'green'
                                ? 'text-emerald-700'
                                : tank.tone === 'yellow'
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                            }`}
                          >
                            {tank.label}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 font-bold whitespace-nowrap">
                          <span
                            className={
                              row.pumpStatus === 'ON' ? 'text-emerald-700' : 'text-slate-700'
                            }
                          >
                            {row.pumpStatus}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-slate-700 whitespace-nowrap">
                          {row.mode}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
