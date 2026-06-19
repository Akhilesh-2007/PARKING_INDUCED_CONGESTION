import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import StatCard from '../components/cards/StatCard';
import HotspotCard from '../components/cards/HotspotCard';
import HeatmapMap from '../components/map/HeatmapMap';
import PageHeader from '../components/layout/PageHeader';
import LoadingState, { ErrorState } from '../components/common/LoadingState';
import useFetch from '../hooks/useFetch';
import {
  getDashboardSummary, getMapMarkers, getHourlyAnalytics,
  getDailyAnalytics, getVehicleDistribution, getViolationDistribution,
  getSmartAlerts, getNextDayPredictions,
} from '../services/api';

const VEHICLE_COLORS = ['#22d3ee', '#8b5cf6', '#f59e0b', '#10b981', '#f43f5e', '#a78bfa', '#fb923c', '#14b8a6', '#e879f9', '#facc15'];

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

export default function Dashboard() {
  const { data: summary, loading: l1, error: e1 } = useFetch(getDashboardSummary);
  const { data: markers, loading: l2 } = useFetch(getMapMarkers);
  const { data: hourly, loading: l3 } = useFetch(getHourlyAnalytics);
  const { data: daily, loading: l4 } = useFetch(getDailyAnalytics);
  const { data: vehicles, loading: l5 } = useFetch(getVehicleDistribution);
  const { data: violations, loading: l6 } = useFetch(getViolationDistribution);
  const { data: alertsData, loading: l7 } = useFetch(getSmartAlerts);
  const { data: nextDayData } = useFetch(getNextDayPredictions);

  if (l1 || l2) return <LoadingState message="Loading dashboard data from AI pipeline..." />;
  if (e1) return <ErrorState message={e1} />;

  const hotspots = (markers?.markers || []).map((m) => ({
    id: m.id,
    name: m.name,
    lat: m.lat,
    lng: m.lng,
    severity: m.severity,
    totalViolations: m.violations,
    dominantType: m.dominant_violation,
    dominantVehicle: m.dominant_vehicle,
    trend: `${m.trend > 0 ? '+' : ''}${m.trend}%`,
    trendDir: m.trend > 0 ? 'up' : m.trend < 0 ? 'down' : 'stable',
    station: m.station,
    peakHour: `${String(m.peak_hour).padStart(2, '0')}:00 - ${String((m.peak_hour + 1) % 24).padStart(2, '0')}:00`,
    radius: m.radius,
  }));

  const hourlyData = (hourly?.data || []).map((d) => ({
    hour: d.hour_label,
    violations: d.violations,
  }));

  const dailyData = (daily?.data || []).map((d) => ({
    day: d.day_name,
    violations: d.violations,
  }));

  const vehicleData = (vehicles?.data || []).map((d, i) => ({
    ...d, type: d.vehicle_type, count: d.count, color: VEHICLE_COLORS[i % VEHICLE_COLORS.length],
  }));

  const violationData = violations?.data || [];
  const s = summary || {};
  const maxViolationCount = violationData.length > 0 ? violationData[0].count : 1;
  const alerts = alertsData?.alerts || [];
  const topRisk = (nextDayData?.predictions || [])[0] || s.highest_next_day_risk || null;

  return (
    <div className="page-enter">
      <PageHeader
        title="Command Center"
        subtitle={`Real-time analysis of ${(s.total_violations || 0).toLocaleString()} parking violations (${s.date_range?.start || ''} to ${s.date_range?.end || ''})`}
      >
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse-dot" />
          <span className="text-xs font-medium text-emerald-400">Live Data</span>
        </div>
      </PageHeader>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-4 mb-6">
        <StatCard
          title="Total Violations"
          value={(s.total_violations || 0).toLocaleString()}
          subtitle={`${(s.avg_daily_violations || 0).toLocaleString()} avg/day`}
          icon="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
          color="cyan"
          delay={0}
        />
        <StatCard
          title="Top Hotspot"
          value={s.top_hotspot?.name || 'N/A'}
          subtitle={`Score: ${s.top_hotspot?.severity || 0} | ${(s.top_hotspot?.violations || 0).toLocaleString()} violations`}
          icon="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
          color="rose"
          delay={100}
        />
        <StatCard
          title="Peak Hour"
          value={s.peak_hour || 'N/A'}
          subtitle={`Peak day: ${s.peak_day || 'N/A'}`}
          icon="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
          color="amber"
          delay={200}
        />
        <StatCard
          title="Active Hotspots"
          value={s.active_hotspots || 0}
          subtitle={`${s.high_risk_zones || 0} high-risk zones`}
          icon="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
          color="violet"
          delay={300}
        />
        <StatCard
          title="AI Accuracy"
          value={`${((s.prediction_accuracy || 0) * 100).toFixed(1)}%`}
          subtitle="Random Forest R² score"
          icon="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
          color="emerald"
          delay={400}
        />
      </div>

      {/* Smart Alert System */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 mb-6">
        <div className="xl:col-span-2 glass-card p-5 border border-rose-500/10">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-white">Smart Dashboard Alerts</h2>
              <p className="text-xs text-slate-500 mt-0.5">Hotspots flagged by rising Parking Impact Index and next-day risk.</p>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-rose-500/10 border border-rose-500/20 text-[10px] font-bold text-rose-400">
              {alerts.length} Active
            </span>
          </div>
          {l7 ? <LoadingState message="Scanning impact score changes..." /> : alerts.length === 0 ? (
            <div className="p-4 rounded-xl bg-dark-700/30 border border-dark-500/30 text-xs text-slate-500">
              No significant impact-score increases detected in the current period.
            </div>
          ) : (
            <div className="space-y-3">
              {alerts.slice(0, 3).map((alert) => (
                <div key={alert.zone_id} className="p-3 rounded-xl bg-dark-700/40 border border-dark-500/30 flex flex-col md:flex-row md:items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`px-2 py-0.5 rounded text-[9px] font-bold border ${
                        alert.severity === 'critical'
                          ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                          : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                      }`}>
                        {alert.severity.toUpperCase()}
                      </span>
                      <h3 className="text-xs font-bold text-white truncate">{alert.zone_name}</h3>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">{alert.reasons?.[0]}</p>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center md:w-72">
                    <div className="p-2 rounded-lg bg-dark-800/70">
                      <p className="text-[9px] text-slate-500 uppercase">Impact</p>
                      <p className="text-xs font-bold text-rose-400">{alert.impact_change_pct >= 0 ? '+' : ''}{alert.impact_change_pct}%</p>
                    </div>
                    <div className="p-2 rounded-lg bg-dark-800/70">
                      <p className="text-[9px] text-slate-500 uppercase">Now</p>
                      <p className="text-xs font-bold text-cyan-400">{alert.current_impact_score}</p>
                    </div>
                    <div className="p-2 rounded-lg bg-dark-800/70">
                      <p className="text-[9px] text-slate-500 uppercase">Risk</p>
                      <p className="text-xs font-bold text-amber-400">{alert.next_day_risk}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="glass-card p-5">
          <h2 className="text-sm font-semibold text-white mb-4">Highest Next-Day Risk</h2>
          {topRisk ? (
            <div className="space-y-4">
              <div>
                <p className="text-xs text-slate-500 uppercase tracking-wider mb-1">Hotspot</p>
                <h3 className="text-sm font-bold text-white">{topRisk.zone_name || topRisk.name}</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">{topRisk.station || 'Station unavailable'}</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-dark-700/40 border border-dark-500/30 text-center">
                  <p className="text-2xl font-black text-amber-400">{topRisk.risk_score || topRisk.probability_score || 0}</p>
                  <p className="text-[10px] text-slate-500 uppercase">Risk Score</p>
                </div>
                <div className="p-3 rounded-xl bg-dark-700/40 border border-dark-500/30 text-center">
                  <p className="text-2xl font-black text-emerald-400">{topRisk.confidence_pct || 0}%</p>
                  <p className="text-[10px] text-slate-500 uppercase">Confidence</p>
                </div>
              </div>
              <div className="h-2 bg-dark-800 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-500 to-rose-500"
                  style={{ width: `${Math.min(100, topRisk.risk_score || topRisk.probability_score || 0)}%` }}
                />
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Next-day risk data is not available yet.</p>
          )}
        </div>
      </div>

      {/* Map + Top Hotspots */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 mb-6">
        <div className="xl:col-span-2 glass-card p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-white">Violation Hotspot Map — Bengaluru</h2>
            <div className="flex items-center gap-3 text-[10px]">
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-rose-400" /> Critical ≥90</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> High ≥80</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-cyan-400" /> Medium ≥70</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-400" /> Low</span>
            </div>
          </div>
          <HeatmapMap hotspots={hotspots} height="380px" />
        </div>
        <div className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-white">Top Hotspots</h2>
          <div className="space-y-3 overflow-y-auto max-h-[420px] pr-1">
            {hotspots.slice(0, 5).map((h, i) => (
              <HotspotCard key={h.id} hotspot={h} rank={i + 1} />
            ))}
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
        <div className="glass-card p-5">
          <h2 className="text-sm font-semibold text-white mb-4">Hourly Violation Pattern</h2>
          {l3 ? <LoadingState message="Loading hourly data..." /> : (
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={hourlyData}>
                <defs>
                  <linearGradient id="gradCyan" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#22d3ee" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1b2541" />
                <XAxis dataKey="hour" tick={{ fill: '#64748b', fontSize: 10 }} interval={2} />
                <YAxis tick={{ fill: '#64748b', fontSize: 10 }} />
                <Tooltip content={<CustomTooltip />} />
                <Area type="monotone" dataKey="violations" stroke="#22d3ee" fill="url(#gradCyan)" strokeWidth={2} name="Violations" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="glass-card p-5">
          <h2 className="text-sm font-semibold text-white mb-4">Weekly Distribution</h2>
          {l4 ? <LoadingState message="Loading weekly data..." /> : (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={dailyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1b2541" />
                <XAxis dataKey="day" tick={{ fill: '#64748b', fontSize: 11 }} />
                <YAxis tick={{ fill: '#64748b', fontSize: 10 }} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="violations" fill="#8b5cf6" radius={[6, 6, 0, 0]} name="Violations" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Bottom Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card p-5">
          <h2 className="text-sm font-semibold text-white mb-4">Vehicle Type Distribution</h2>
          {l5 ? <LoadingState /> : (
            <div className="flex items-center gap-6">
              <ResponsiveContainer width="50%" height={200}>
                <PieChart>
                  <Pie data={vehicleData} cx="50%" cy="50%" innerRadius={50} outerRadius={80} paddingAngle={3} dataKey="count" nameKey="type">
                    {vehicleData.map((entry, i) => (<Cell key={i} fill={entry.color} />))}
                  </Pie>
                  <Tooltip content={<CustomTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex-1 space-y-2">
                {vehicleData.slice(0, 7).map((v) => (
                  <div key={v.type} className="flex items-center gap-2 text-xs">
                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: v.color }} />
                    <span className="text-slate-400 flex-1 truncate">{v.type}</span>
                    <span className="text-white font-semibold">{v.percentage}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="glass-card p-5">
          <h2 className="text-sm font-semibold text-white mb-4">Violation Type Breakdown</h2>
          {l6 ? <LoadingState /> : (
            <div className="space-y-3">
              {violationData.map((v) => (
                <div key={v.violation_type}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-slate-400">{v.violation_type}</span>
                    <span className="text-white font-semibold">{v.count.toLocaleString()} ({v.percentage}%)</span>
                  </div>
                  <div className="h-2 bg-dark-700 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-500 transition-all duration-1000"
                      style={{ width: `${(v.count / maxViolationCount) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
