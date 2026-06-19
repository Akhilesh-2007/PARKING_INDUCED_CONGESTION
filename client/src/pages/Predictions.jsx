import { useState, useEffect } from 'react';
import {
  AreaChart, Area, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import PageHeader from '../components/layout/PageHeader';
import StatCard from '../components/cards/StatCard';
import LoadingState, { ErrorState } from '../components/common/LoadingState';
import useFetch from '../hooks/useFetch';
import {
  getPredictions,
  getHourlyAnalytics,
  getQueryPrediction,
  getNextDayPredictions,
  getTimeSlotRisk,
} from '../services/api';

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="glass-card p-3 border border-dark-500/50 text-xs">
      <p className="text-white font-semibold mb-1">{label}</p>
      {payload.map((p, i) => (
        <p key={i} style={{ color: p.color }}>
          {p.name}: <strong>{typeof p.value === 'number' ? p.value.toLocaleString() : p.value}</strong>
        </p>
      ))}
    </div>
  );
};

const riskColors = {
  Critical: 'text-rose-400 bg-rose-500/15 border border-rose-500/20',
  High: 'text-amber-400 bg-amber-500/15 border border-amber-500/20',
  Medium: 'text-cyan-400 bg-cyan-500/15 border border-cyan-500/20',
  Low: 'text-emerald-400 bg-emerald-500/15 border border-emerald-500/20',
};

const riskBgColors = {
  Critical: 'from-rose-500/20 to-rose-600/10 border-rose-500/30 text-rose-400',
  High: 'from-amber-500/20 to-amber-600/10 border-amber-500/30 text-amber-400',
  Medium: 'from-cyan-500/20 to-cyan-600/10 border-cyan-500/30 text-cyan-400',
  Low: 'from-emerald-500/20 to-emerald-600/10 border-emerald-500/30 text-emerald-400',
};

export default function Predictions() {
  const [selectedZone, setSelectedZone] = useState(0);
  const [selectedSlot, setSelectedSlot] = useState('morning');
  
  // Query Prediction Module States
  const [queryDay, setQueryDay] = useState('Monday');
  const [queryHour, setQueryHour] = useState(8);
  const [queryLocation, setQueryLocation] = useState('');
  const [queryResult, setQueryResult] = useState(null);
  const [queryLoading, setQueryLoading] = useState(false);

  const { data: predData, loading: l1, error: e1 } = useFetch(getPredictions);
  const { data: hourlyData, loading: l2 } = useFetch(getHourlyAnalytics);
  const { data: nextDayData, loading: l3 } = useFetch(getNextDayPredictions);

  const summaries = predData?.zone_summaries || [];
  const activeZoneObj = summaries[selectedZone] || {};
  const activeZoneId = activeZoneObj.zone_id;
  const effectiveQueryLocation = queryLocation || (summaries[0]?.zone_id ? String(summaries[0].zone_id) : '');
  const { data: timeSlotData, loading: l4 } = useFetch(
    () => getTimeSlotRisk(activeZoneId ?? null),
    [activeZoneId]
  );

  // Handle Query Execution
  useEffect(() => {
    if (!effectiveQueryLocation) return;
    
    const fetchQuery = async () => {
      setQueryLoading(true);
      try {
        const res = await getQueryPrediction(queryDay, queryHour, effectiveQueryLocation);
        setQueryResult(res);
      } catch (err) {
        console.error('Error fetching query prediction:', err);
      } finally {
        setQueryLoading(false);
      }
    };

    const debounce = setTimeout(fetchQuery, 300);
    return () => clearTimeout(debounce);
  }, [queryDay, queryHour, effectiveQueryLocation]);

  if (l1) return <LoadingState message="Running Random Forest 7-day forecast..." />;
  if (e1) return <ErrorState message={e1} />;

  // Filter 7-day predictions for the selected zone
  const allPredictions = predData?.predictions || [];
  const selectedZonePredictions = allPredictions.filter(p => p.zone_id === activeZoneId);

  // Compute stat metrics for the selected zone
  const totalPredicted = selectedZonePredictions.reduce((s, d) => s + d.predicted_violations, 0);
  const avgConfidence = selectedZonePredictions.length > 0
    ? (selectedZonePredictions.reduce((s, d) => s + d.confidence, 0) / selectedZonePredictions.length).toFixed(1)
    : '0.0';
  const peakDayObj = selectedZonePredictions.length > 0
    ? selectedZonePredictions.reduce((max, d) => (d.predicted_violations > max.predicted_violations ? d : max))
    : { date: 'N/A', predicted_violations: 0 };
  const criticalDays = selectedZonePredictions.filter((d) => d.risk_level === 'Critical' || d.risk_level === 'High').length;

  // Build the chart data structure for the 7-day forecast
  const chartData = selectedZonePredictions.map(p => ({
    date: p.date,
    predicted: p.predicted_violations,
    upperBound: p.upper_bound,
    lowerBound: p.lower_bound,
    confidence: p.confidence,
    riskLevel: p.risk_level
  }));

  // Build hourly mock distribution adjusted to zone's predicted average
  const hourlyBase = hourlyData?.data || [];
  const totalHourlyBase = hourlyBase.reduce((s, h) => s + h.violations, 0) || 1;
  const targetDailyAverage = activeZoneObj.predicted_daily_avg || 10;
  
  const activeZoneHourly = hourlyBase.map(h => ({
    hour: h.hour_label,
    predicted: Math.round((h.violations / totalHourlyBase) * targetDailyAverage * 1.5)
  }));

  const nextDayPredictions = nextDayData?.predictions || [];
  const highNextDay = nextDayPredictions.filter((item) => item.risk_level === 'High').length;
  const avgNextDayConfidence = nextDayPredictions.length > 0
    ? (nextDayPredictions.reduce((sum, item) => sum + item.confidence_pct, 0) / nextDayPredictions.length).toFixed(1)
    : '0.0';

  const slotRows = timeSlotData?.time_slots || [];
  const activeSlot = slotRows.find((slot) => slot.slot_key === selectedSlot) || slotRows[0] || {};
  const slotHotspots = activeSlot.top_hotspots || (
    activeSlot.slot_key
      ? [{
          ...activeSlot,
          zone_id: activeZoneId,
          zone_name: activeZoneObj.zone_name || `Zone ${activeZoneId}`,
          station: 'Selected hotspot',
        }]
      : []
  );

  return (
    <div className="page-enter">
      <PageHeader
        title="Future Congestion Prediction"
        subtitle="Random Forest-powered 7-day violation forecasting and real-time query tool"
      >
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-violet-500/10 border border-violet-500/20">
          <svg className="w-4 h-4 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
          </svg>
          <span className="text-xs font-medium text-violet-400">RF Predictor v2.1</span>
        </div>
      </PageHeader>

      {/* Interactive Congestion Predictor Query Module */}
      <div className="glass-card p-6 mb-6">
        <h2 className="text-sm font-bold text-white mb-4 flex items-center gap-2">
          <svg className="w-5 h-5 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          Real-Time Congestion Prediction Query
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Query Inputs Card */}
          <div className="lg:col-span-1 p-5 rounded-2xl bg-dark-700/20 border border-dark-500/30 space-y-4">
            {/* Day of Week */}
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-2 uppercase tracking-wider">Day of Week</label>
              <select
                value={queryDay}
                onChange={(e) => setQueryDay(e.target.value)}
                className="w-full bg-dark-700 border border-dark-500/50 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-violet-500/50 transition-colors"
              >
                {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(d => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>

            {/* Time of Day */}
            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-400 font-semibold uppercase tracking-wider">Time of Day</span>
                <span className="text-violet-400 font-bold">{String(queryHour).padStart(2, '0')}:00</span>
              </div>
              <input
                type="range"
                min="0"
                max="23"
                value={queryHour}
                onChange={(e) => setQueryHour(parseInt(e.target.value))}
                className="w-full accent-violet-500 h-1.5 bg-dark-800 rounded-lg appearance-none cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-600 mt-1">
                <span>12 AM</span>
                <span>6 AM</span>
                <span>12 PM</span>
                <span>6 PM</span>
              </div>
            </div>

            {/* Location Selector */}
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-2 uppercase tracking-wider">Location / Junction Zone</label>
              <select
                value={effectiveQueryLocation}
                onChange={(e) => setQueryLocation(e.target.value)}
                className="w-full bg-dark-700 border border-dark-500/50 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-violet-500/50 transition-colors"
              >
                {summaries.map((z) => (
                  <option key={z.zone_id} value={String(z.zone_id)}>
                    {z.zone_name === 'No Junction' ? `Zone ${z.zone_id}` : z.zone_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Query Outputs Results Card */}
          <div className="lg:col-span-2">
            {queryLoading ? (
              <div className="h-full min-h-[200px] flex items-center justify-center">
                <LoadingState message="Recalculating predictions..." />
              </div>
            ) : queryResult ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Probability card */}
                  <div className="p-5 rounded-2xl bg-gradient-to-br from-dark-800/80 to-dark-700/40 border border-dark-500/40 flex flex-col justify-between items-center text-center">
                    <div>
                      <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider mb-2">Congestion Probability</p>
                      <p className="text-3xl font-black text-white">{queryResult.congestion_probability}%</p>
                    </div>
                    {/* Tiny visual progress bar */}
                    <div className="w-full h-1.5 bg-dark-900 rounded-full mt-4 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-violet-500 to-cyan-400"
                        style={{ width: `${queryResult.congestion_probability}%` }}
                      />
                    </div>
                  </div>

                  {/* Expected violation count */}
                  <div className="p-5 rounded-2xl bg-gradient-to-br from-dark-800/80 to-dark-700/40 border border-dark-500/40 flex flex-col justify-between items-center text-center">
                    <div>
                      <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider mb-2">Expected Violations</p>
                      <p className="text-3xl font-black text-violet-400">{queryResult.expected_violations}</p>
                    </div>
                    <span className="text-[10px] text-slate-500 mt-4 font-semibold">Predicted for hour index {queryResult.hour}</span>
                  </div>

                  {/* Risk Level */}
                  <div className={`p-5 rounded-2xl bg-gradient-to-br ${riskBgColors[queryResult.risk_level] || riskBgColors.Low} border flex flex-col justify-between items-center text-center`}>
                    <div>
                      <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider mb-2">Predicted Risk Level</p>
                      <p className="text-3xl font-black">{queryResult.risk_level}</p>
                    </div>
                    <span className="text-[10px] font-semibold mt-4">Requires active patrols</span>
                  </div>
                </div>

                {/* Recommendation prompt */}
                <div className="p-4 rounded-xl bg-violet-500/5 border border-violet-500/10 flex gap-3 items-start">
                  <svg className="w-5 h-5 text-violet-400 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <div>
                    <h4 className="text-xs font-semibold text-white">Prediction Insight advisory</h4>
                    <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                      RF model estimates a <strong className="text-white">{queryResult.expected_violations}</strong> violation count for <strong>{queryResult.zone_name}</strong> on <strong>{queryResult.day}s at {String(queryResult.hour).padStart(2, '0')}:00</strong>. This correlates to a <strong className="text-violet-400">{queryResult.congestion_probability}%</strong> congestion risk probability signature. Patrols should be scheduled accordingly.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-full min-h-[200px] flex items-center justify-center text-slate-500 text-xs">
                Select location parameters to preview results.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Future Hotspot Prediction */}
      <div className="glass-card p-5 mb-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-white">Next-Day Hotspot Risk</h2>
            <p className="text-xs text-slate-500 mt-0.5">Risk is derived from historical violation patterns and the Parking Impact Index.</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[10px] font-bold text-amber-400">
              {highNextDay} High Risk
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-[10px] font-bold text-emerald-400">
              {avgNextDayConfidence}% Avg Confidence
            </span>
          </div>
        </div>

        {l3 ? <LoadingState message="Scoring next-day hotspots..." /> : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {nextDayPredictions.slice(0, 6).map((item) => (
              <div key={item.zone_id} className="p-4 rounded-xl bg-dark-700/40 border border-dark-500/30 hover:border-violet-500/30 transition-all">
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-white truncate">{item.zone_name}</h3>
                    <p className="text-[11px] text-slate-500 truncate">{item.station}</p>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${riskColors[item.risk_level] || riskColors.Low}`}>
                    {item.risk_level}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-lg bg-dark-800/70">
                    <p className="text-lg font-black text-amber-400">{item.risk_score}</p>
                    <p className="text-[9px] text-slate-500 uppercase">Risk</p>
                  </div>
                  <div className="p-2 rounded-lg bg-dark-800/70">
                    <p className="text-lg font-black text-emerald-400">{item.confidence_pct}%</p>
                    <p className="text-[9px] text-slate-500 uppercase">Confidence</p>
                  </div>
                  <div className="p-2 rounded-lg bg-dark-800/70">
                    <p className="text-lg font-black text-cyan-400">{item.parking_impact_index}</p>
                    <p className="text-[9px] text-slate-500 uppercase">PII</p>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400">
                  <span>{item.predicted_violations} predicted violations</span>
                  <span className={item.trend_direction === 'Increasing' ? 'text-rose-400' : item.trend_direction === 'Decreasing' ? 'text-emerald-400' : 'text-slate-400'}>
                    {item.trend_direction} {item.trend_change_pct >= 0 ? '+' : ''}{item.trend_change_pct}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Time-Based Congestion Forecast */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 mb-6">
        <div className="xl:col-span-2 glass-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-white">Time-Based Congestion Forecast</h2>
              <p className="text-xs text-slate-500 mt-0.5">{timeSlotData?.zone_name || 'All Zones'} by time slot</p>
            </div>
            <div className="flex bg-dark-700/50 rounded-xl p-1 border border-dark-500/50">
              {slotRows.map((slot) => (
                <button
                  key={slot.slot_key}
                  onClick={() => setSelectedSlot(slot.slot_key)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all ${
                    (activeSlot.slot_key || selectedSlot) === slot.slot_key
                      ? 'bg-violet-500/20 text-violet-400 border border-violet-500/25'
                      : 'text-slate-500 hover:text-white'
                  }`}
                >
                  {slot.time_slot}
                </button>
              ))}
            </div>
          </div>
          {l4 ? <LoadingState message="Forecasting time slots..." /> : (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={slotRows}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1b2541" />
                <XAxis dataKey="time_slot" tick={{ fill: '#64748b', fontSize: 11 }} />
                <YAxis tick={{ fill: '#64748b', fontSize: 10 }} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="risk_score" fill="#22d3ee" radius={[6, 6, 0, 0]} name="Risk Score" />
                <Bar dataKey="expected_violations" fill="#8b5cf6" radius={[6, 6, 0, 0]} name="Expected Violations" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="glass-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-white">{activeSlot.time_slot || 'Slot'} Hotspots</h2>
            {activeSlot.risk_level && (
              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${riskColors[activeSlot.risk_level] || riskColors.Low}`}>
                {activeSlot.risk_level}
              </span>
            )}
          </div>

          {slotHotspots.length > 0 ? (
            <div className="space-y-3 max-h-[310px] overflow-y-auto pr-1">
              {slotHotspots.slice(0, 4).map((hotspot, idx) => (
                <div key={`${hotspot.zone_id}-${hotspot.slot_key}`} className="p-3 rounded-xl bg-dark-700/40 border border-dark-500/30">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">#{idx + 1} {hotspot.zone_name}</p>
                      <p className="text-[10px] text-slate-500 truncate">{hotspot.station}</p>
                    </div>
                    <span className="text-xs font-bold text-cyan-400">{hotspot.risk_score}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 mt-3 text-center">
                    <div>
                      <p className="text-xs font-bold text-violet-400">{hotspot.expected_violations}</p>
                      <p className="text-[9px] text-slate-500 uppercase">Expected</p>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-emerald-400">{hotspot.confidence_pct}%</p>
                      <p className="text-[9px] text-slate-500 uppercase">Conf.</p>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-amber-400">{hotspot.peak_hour}</p>
                      <p className="text-[9px] text-slate-500 uppercase">Peak</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-6 rounded-xl bg-dark-700/30 border border-dark-500/30 text-xs text-slate-500 text-center">
              Select all zones to view top hotspot cards for each time slot.
            </div>
          )}
        </div>
      </div>

      {/* Select Zone Section */}
      <div className="glass-card p-4 mb-6">
        <label className="block text-xs font-semibold text-slate-400 mb-2 uppercase tracking-wider">Select Hotspot Zone for 7-Day Forecast</label>
        <div className="flex flex-wrap gap-2 max-h-[120px] overflow-y-auto pr-1">
          {summaries.slice(0, 10).map((z, i) => (
            <button
              key={z.zone_id}
              onClick={() => setSelectedZone(i)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                selectedZone === i
                  ? 'bg-gradient-to-r from-violet-500/20 to-cyan-500/15 text-violet-400 border border-violet-500/30 shadow-md'
                  : 'bg-dark-700/50 text-slate-400 border border-dark-500/50 hover:text-white hover:border-dark-400'
              }`}
            >
              {z.zone_name === 'No Junction' ? `Zone ${z.zone_id}` : z.zone_name}
              <span className="ml-2 text-[10px] text-slate-500">{z.growth_pct >= 0 ? '+' : ''}{z.growth_pct}%</span>
            </button>
          ))}
        </div>
      </div>

      {/* Prediction Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard
          title="Predicted (7 Days)"
          value={Math.round(totalPredicted).toLocaleString()}
          subtitle="Total expected violations"
          icon="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"
          color="violet"
        />
        <StatCard
          title="Avg Confidence"
          value={`${avgConfidence}%`}
          subtitle="Tree-variance accuracy score"
          icon="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
          color="emerald"
        />
        <StatCard
          title="Peak Day"
          value={peakDayObj.date}
          subtitle={`${Math.round(peakDayObj.predicted_violations).toLocaleString()} violations expected`}
          icon="M13 17h8m0 0V9m0 8l-8-8-4 4-6-6"
          color="rose"
        />
        <StatCard
          title="High/Critical Days"
          value={criticalDays}
          subtitle="Days requiring elevated patrols"
          icon="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
          color="amber"
        />
      </div>

      {/* 7-Day Forecast Chart */}
      <div className="glass-card p-5 mb-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-white">7-Day Violation Forecast with Confidence Interval</h2>
          <span className="text-xs text-slate-500 font-medium">Zone: {activeZoneObj.zone_name === 'No Junction' ? `Zone ${activeZoneObj.zone_id}` : activeZoneObj.zone_name}</span>
        </div>
        <ResponsiveContainer width="100%" height={320}>
          <AreaChart data={chartData}>
            <defs>
              <linearGradient id="predGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#8b5cf6" stopOpacity={0.3} />
                <stop offset="100%" stopColor="#8b5cf6" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="boundGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.1} />
                <stop offset="100%" stopColor="#22d3ee" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#1b2541" />
            <XAxis dataKey="date" tick={{ fill: '#64748b', fontSize: 11 }} />
            <YAxis tick={{ fill: '#64748b', fontSize: 10 }} />
            <Tooltip content={<CustomTooltip />} />
            <Area type="monotone" dataKey="upperBound" stroke="transparent" fill="url(#boundGrad)" name="Upper Bound" />
            <Area type="monotone" dataKey="predicted" stroke="#8b5cf6" fill="url(#predGrad)" strokeWidth={3} name="Predicted" />
            <Area type="monotone" dataKey="lowerBound" stroke="#22d3ee" fill="transparent" strokeDasharray="5 5" strokeWidth={1} name="Lower Bound" />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {/* Day-by-Day Cards */}
      <div className="glass-card p-5 mb-6">
        <h2 className="text-sm font-semibold text-white mb-4">Day-by-Day Breakdown</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {chartData.map((d) => (
            <div key={d.date} className="p-3 rounded-xl bg-dark-700/40 border border-dark-500/30 text-center hover:border-violet-500/30 transition-all">
              <p className="text-xs font-bold text-white mb-2">{d.date}</p>
              <p className="text-xl font-bold text-violet-400">{Math.round(d.predicted).toLocaleString()}</p>
              <p className="text-[10px] text-slate-500 mt-1">±{Math.round(d.upperBound - d.predicted)}</p>
              <span className={`inline-block mt-2 px-2 py-0.5 rounded-md text-[10px] font-semibold ${riskColors[d.riskLevel] || riskColors.Low}`}>
                {d.riskLevel}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Zone Predictions */}
      <div className="glass-card p-5">
        <h2 className="text-sm font-semibold text-white mb-4">Zone-wise Projected Hourly Violations</h2>
        {l2 ? <LoadingState /> : (
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={activeZoneHourly}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1b2541" />
              <XAxis dataKey="hour" tick={{ fill: '#64748b', fontSize: 9 }} />
              <YAxis tick={{ fill: '#64748b', fontSize: 10 }} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="predicted" fill="#8b5cf6" radius={[4, 4, 0, 0]} name="Predicted Violations" />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
