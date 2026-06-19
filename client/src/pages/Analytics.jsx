import { useState } from 'react';
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell, RadarChart,
  Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import PageHeader from '../components/layout/PageHeader';
import LoadingState, { ErrorState } from '../components/common/LoadingState';
import useFetch from '../hooks/useFetch';
import {
  getHourlyAnalytics, getDailyAnalytics, getMonthlyAnalytics,
  getVehicleDistribution, getViolationDistribution, getStationBreakdown,
  getCongestionScores, getHotspotTrends
} from '../services/api';

const VEHICLE_COLORS = ['#22d3ee', '#8b5cf6', '#f59e0b', '#10b981', '#f43f5e', '#a78bfa', '#fb923c', '#14b8a6', '#e879f9', '#facc15'];

const riskLevelStyles = {
  Critical: 'bg-rose-500/10 border border-rose-500/30 text-rose-400',
  High: 'bg-amber-500/10 border border-amber-500/30 text-amber-400',
  Medium: 'bg-cyan-500/10 border border-cyan-500/30 text-cyan-400',
  Low: 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400',
};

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

export default function Analytics() {
  const [timeRange, setTimeRange] = useState('hourly');
  const [selectedRiskJunction, setSelectedRiskJunction] = useState(0);
  const [riskFilter, setRiskFilter] = useState('ALL');

  const { data: hourly, loading: l1 } = useFetch(getHourlyAnalytics);
  const { data: daily, loading: l2 } = useFetch(getDailyAnalytics);
  const { data: monthly, loading: l3 } = useFetch(getMonthlyAnalytics);
  const { data: vehicles, loading: l4 } = useFetch(getVehicleDistribution);
  const { data: violations, loading: l5 } = useFetch(getViolationDistribution);
  const { data: stations, loading: l6 } = useFetch(getStationBreakdown);
  const { data: congestionData, loading: l7, error } = useFetch(getCongestionScores);
  const { data: trendData, loading: l8 } = useFetch(getHotspotTrends);

  if (error) return <ErrorState message={error} />;

  const chartDataMap = {
    hourly: (hourly?.data || []).map((d) => ({ label: d.hour_label, violations: d.violations })),
    weekly: (daily?.data || []).map((d) => ({ label: d.day_name, violations: d.violations })),
    monthly: (monthly?.data || []).map((d) => ({ label: d.month_name, violations: d.violations })),
  };
  const chartData = chartDataMap[timeRange] || [];

  // Build radar from violation types
  const violationData = violations?.data || [];
  const maxViol = violationData.length > 0 ? violationData[0].count : 1;
  const radarData = violationData.slice(0, 6).map((v) => ({
    subject: v.violation_type.split(' ').slice(0, 2).join(' '),
    A: Math.round((v.count / maxViol) * 100),
  }));

  const vehicleData = (vehicles?.data || []).map((d, i) => ({
    ...d, type: d.vehicle_type, color: VEHICLE_COLORS[i % VEHICLE_COLORS.length],
  }));

  const monthlyData = (monthly?.data || []).map((d) => ({
    month: d.month_name,
    violations: d.violations,
  }));

  const stationData = stations?.data || [];

  // Congestion Impact Scores list
  const rawScores = congestionData?.scores || [];
  const filteredScores = rawScores.filter(s => {
    if (riskFilter === 'ALL') return true;
    return s.risk_level.toUpperCase() === riskFilter;
  });

  const activeJunction = filteredScores[selectedRiskJunction] || filteredScores[0] || {};
  const trendRows = trendData?.trends || [];
  const trendSummary = trendData?.summary || {};

  return (
    <div className="page-enter">
      <PageHeader
        title="Congestion Analytics"
        subtitle="Deep-dive into parking violation patterns, trends, and AI Congestion Impact Scores"
      >
        <div className="flex bg-dark-700/50 rounded-xl p-1 border border-dark-500/50">
          {['hourly', 'weekly', 'monthly'].map((t) => (
            <button
              key={t}
              onClick={() => setTimeRange(t)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all ${
                timeRange === t
                  ? 'bg-gradient-to-r from-cyan-500/20 to-emerald-500/15 text-cyan-400'
                  : 'text-slate-500 hover:text-white'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </PageHeader>

      {/* AI Congestion Impact Score Center */}
      <div className="glass-card p-6 mb-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-dark-500/50 pb-4 mb-4">
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <svg className="w-5 h-5 text-cyan-400 animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              AI-Powered Congestion Impact Score (CIS) Center
            </h2>
            <p className="text-xs text-slate-400 mt-1">CIS = 40% Density + 30% Peak hour + 20% Repeat offences + 10% Road Importance</p>
          </div>
          
          {/* Risk Filters */}
          <div className="flex bg-dark-800/80 rounded-xl p-1 border border-dark-600/40 mt-3 md:mt-0">
            {['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((risk) => (
              <button
                key={risk}
                onClick={() => {
                  setRiskFilter(risk);
                  setSelectedRiskJunction(0);
                }}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all ${
                  riskFilter === risk
                    ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/25'
                    : 'text-slate-500 hover:text-white'
                }`}
              >
                {risk}
              </button>
            ))}
          </div>
        </div>

        {l7 ? <LoadingState message="Loading CIS statistics..." /> : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Junction List */}
            <div className="lg:col-span-1 space-y-2 max-h-[350px] overflow-y-auto pr-1">
              {filteredScores.length === 0 ? (
                <p className="text-xs text-slate-500 p-4 text-center">No junctions match this risk category.</p>
              ) : (
                filteredScores.map((score, idx) => (
                  <div
                    key={score.cluster_id}
                    onClick={() => setSelectedRiskJunction(idx)}
                    className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                      (filteredScores[selectedRiskJunction]?.cluster_id === score.cluster_id)
                        ? 'bg-cyan-500/10 border-cyan-500/30 shadow-md'
                        : 'bg-dark-700/30 border-dark-500/30 hover:border-dark-400'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-bold text-white">
                        {score.zone_name}
                      </p>
                      <span className="text-[10px] text-slate-500">Rank #{score.priority_ranking}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded text-[9px] font-bold border ${riskLevelStyles[score.risk_level]}`}>
                        {score.risk_level}
                      </span>
                      <span className="text-xs font-bold text-cyan-400">{score.risk_score}</span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Junction Detail Panel */}
            {activeJunction.cluster_id !== undefined ? (
              <div className="lg:col-span-2 p-5 rounded-2xl bg-dark-700/20 border border-dark-500/30">
                <div className="flex items-start justify-between mb-6">
                  <div>
                    <span className="text-[10px] text-cyan-400 font-semibold tracking-widest uppercase bg-cyan-500/10 px-2.5 py-1 rounded-full border border-cyan-500/20">
                      Rank #{activeJunction.priority_ranking} Priority
                    </span>
                    <h3 className="text-base font-bold text-white mt-2">{activeJunction.zone_name}</h3>
                    <p className="text-xs text-slate-400">Total violations registered: <strong className="text-white">{activeJunction.total_violations?.toLocaleString()}</strong></p>
                  </div>
                  <div className="text-right">
                    <span className={`px-3 py-1 rounded-xl text-xs font-bold border ${riskLevelStyles[activeJunction.risk_level]}`}>
                      {activeJunction.risk_level} Risk
                    </span>
                    <p className="text-2xl font-black text-white mt-1.5">{activeJunction.risk_score}<span className="text-xs font-medium text-slate-400">/100</span></p>
                  </div>
                </div>

                {/* Subscores breakdown */}
                <div className="space-y-4">
                  {[
                    { label: 'Violation Density', weight: '40%', value: activeJunction.violation_density_score, color: 'from-cyan-500 to-blue-500' },
                    { label: 'Peak Hour Violations', weight: '30%', value: activeJunction.peak_hour_score, color: 'from-amber-500 to-orange-500' },
                    { label: 'Repeat Offences', weight: '20%', value: activeJunction.repeat_offences_score, color: 'from-violet-500 to-fuchsia-500' },
                    { label: 'Road Importance', weight: '10%', value: activeJunction.road_importance_score, color: 'from-emerald-500 to-teal-500' },
                  ].map((sub) => (
                    <div key={sub.label}>
                      <div className="flex justify-between text-xs mb-1.5">
                        <span className="text-slate-300 font-medium">{sub.label} <span className="text-[10px] text-slate-500">({sub.weight})</span></span>
                        <span className="text-white font-bold">{sub.value}%</span>
                      </div>
                      <div className="h-2 bg-dark-800 rounded-full overflow-hidden border border-dark-600/20">
                        <div
                          className={`h-full rounded-full bg-gradient-to-r ${sub.color} transition-all duration-500`}
                          style={{ width: `${sub.value}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-5 p-3 rounded-xl bg-cyan-500/5 border border-cyan-500/10 flex gap-2.5 items-start">
                  <svg className="w-5 h-5 text-cyan-400 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                  <div>
                    <p className="text-xs font-semibold text-white">System Advisory</p>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                      This zone carries a <strong className="text-cyan-400">{activeJunction.risk_level}</strong> risk signature primarily driven by {
                        activeJunction.violation_density_score > 60 ? 'elevated violation density' : 'temporal traffic peaking'
                      }. Targeted enforcement sweeps are recommended during daily congestion peak hours.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="lg:col-span-2 flex items-center justify-center p-12 text-slate-500 text-xs">
                No active details available.
              </div>
            )}
          </div>
        )}
      </div>

      {/* Hotspot Trend Analysis */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 mb-6">
        <div className="xl:col-span-2 glass-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-white">Hotspot Trend Analysis</h2>
              <p className="text-xs text-slate-500 mt-0.5">Current Parking Impact Index compared with the previous period.</p>
            </div>
            <div className="flex gap-2">
              <span className="px-2 py-0.5 rounded bg-rose-500/10 border border-rose-500/25 text-[10px] font-bold text-rose-400">
                {trendSummary.increasing || 0} Increasing
              </span>
              <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-bold text-emerald-400">
                {trendSummary.decreasing || 0} Decreasing
              </span>
              <span className="px-2 py-0.5 rounded bg-dark-700/60 border border-dark-500/40 text-[10px] font-bold text-slate-400">
                {trendSummary.stable || 0} Stable
              </span>
            </div>
          </div>

          {l8 ? <LoadingState message="Comparing hotspot score periods..." /> : (
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={trendRows.slice(0, 12)}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1b2541" />
                <XAxis dataKey="zone_name" tick={{ fill: '#64748b', fontSize: 9 }} interval={0} height={70} angle={-25} textAnchor="end" />
                <YAxis tick={{ fill: '#64748b', fontSize: 10 }} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="change_pct" radius={[6, 6, 0, 0]} name="Impact Change %">
                  {trendRows.slice(0, 12).map((row) => (
                    <Cell
                      key={row.zone_id}
                      fill={row.trend_direction === 'Increasing' ? '#f43f5e' : row.trend_direction === 'Decreasing' ? '#10b981' : '#64748b'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="glass-card p-5">
          <h2 className="text-sm font-semibold text-white mb-4">Top Score Changes</h2>
          {l8 ? <LoadingState /> : (
            <div className="space-y-3 max-h-[320px] overflow-y-auto pr-1">
              {trendRows.slice(0, 6).map((trend) => {
                const tone = trend.trend_direction === 'Increasing'
                  ? 'text-rose-400 bg-rose-500/10 border-rose-500/25'
                  : trend.trend_direction === 'Decreasing'
                    ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25'
                    : 'text-slate-400 bg-dark-700/60 border-dark-500/40';
                return (
                  <div key={trend.zone_id} className="p-3 rounded-xl bg-dark-700/40 border border-dark-500/30">
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">{trend.zone_name}</p>
                        <p className="text-[10px] text-slate-500 truncate">{trend.station}</p>
                      </div>
                      <span className={`px-2 py-0.5 rounded text-[9px] font-bold border ${tone}`}>
                        {trend.trend_direction}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div>
                        <p className="text-xs font-bold text-cyan-400">{trend.current_impact_score}</p>
                        <p className="text-[9px] text-slate-500 uppercase">Current</p>
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-300">{trend.previous_impact_score}</p>
                        <p className="text-[9px] text-slate-500 uppercase">Previous</p>
                      </div>
                      <div>
                        <p className={`text-xs font-bold ${trend.change_pct >= 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                          {trend.change_pct >= 0 ? '+' : ''}{trend.change_pct}%
                        </p>
                        <p className="text-[9px] text-slate-500 uppercase">Change</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
        <div className="glass-card p-5">
          <h2 className="text-sm font-semibold text-white mb-4">
            Violation Trends — {timeRange.charAt(0).toUpperCase() + timeRange.slice(1)}
          </h2>
          {(l1 || l2 || l3) ? <LoadingState /> : (
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="trendGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#8b5cf6" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#8b5cf6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1b2541" />
                <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 10 }} interval={timeRange === 'hourly' ? 2 : 0} />
                <YAxis tick={{ fill: '#64748b', fontSize: 10 }} />
                <Tooltip content={<CustomTooltip />} />
                <Area type="monotone" dataKey="violations" stroke="#8b5cf6" fill="url(#trendGrad)" strokeWidth={2} name="Violations" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="glass-card p-5">
          <h2 className="text-sm font-semibold text-white mb-4">Violation Type Severity Radar</h2>
          {l5 ? <LoadingState /> : (
            <ResponsiveContainer width="100%" height={280}>
              <RadarChart data={radarData}>
                <PolarGrid stroke="#1b2541" />
                <PolarAngleAxis dataKey="subject" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                <PolarRadiusAxis tick={{ fill: '#64748b', fontSize: 9 }} />
                <Radar name="Severity" dataKey="A" stroke="#22d3ee" fill="#22d3ee" fillOpacity={0.2} strokeWidth={2} />
              </RadarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        <div className="lg:col-span-2 glass-card p-5">
          <h2 className="text-sm font-semibold text-white mb-4">Monthly Growth Trend</h2>
          {l3 ? <LoadingState /> : (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={monthlyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1b2541" />
                <XAxis dataKey="month" tick={{ fill: '#64748b', fontSize: 11 }} />
                <YAxis tick={{ fill: '#64748b', fontSize: 10 }} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="violations" fill="#8b5cf6" radius={[6, 6, 0, 0]} name="Violations" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="glass-card p-5">
          <h2 className="text-sm font-semibold text-white mb-4">Vehicle Breakdown</h2>
          {l4 ? <LoadingState /> : (
            <>
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie data={vehicleData} cx="50%" cy="50%" innerRadius={45} outerRadius={75} paddingAngle={3} dataKey="count" nameKey="type">
                    {vehicleData.map((entry, i) => (<Cell key={i} fill={entry.color} />))}
                  </Pie>
                  <Tooltip content={<CustomTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-1.5 mt-2">
                {vehicleData.slice(0, 5).map((v) => (
                  <div key={v.type} className="flex items-center gap-2 text-[11px]">
                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: v.color }} />
                    <span className="text-slate-400 flex-1 truncate">{v.type}</span>
                    <span className="text-white font-semibold">{v.percentage}%</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Station Workload Table */}
      <div className="glass-card p-5">
        <h2 className="text-sm font-semibold text-white mb-4">Police Station Violation Distribution</h2>
        {l6 ? <LoadingState /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-dark-500/50">
                  <th className="text-left py-3 px-4 text-slate-500 font-semibold uppercase tracking-wider">Station</th>
                  <th className="text-left py-3 px-4 text-slate-500 font-semibold uppercase tracking-wider">Violations</th>
                  <th className="text-left py-3 px-4 text-slate-500 font-semibold uppercase tracking-wider">Share</th>
                </tr>
              </thead>
              <tbody>
                {stationData.map((s) => {
                  const total = stationData.reduce((sum, st) => sum + st.violations, 0);
                  const pct = ((s.violations / total) * 100).toFixed(1);
                  return (
                    <tr key={s.station_name} className="border-b border-dark-700/50 hover:bg-dark-700/30 transition-colors">
                      <td className="py-3 px-4 text-white font-medium">{s.station_name}</td>
                      <td className="py-3 px-4 text-cyan-400 font-semibold">{s.violations.toLocaleString()}</td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <div className="w-24 h-1.5 bg-dark-700 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-500"
                              style={{ width: `${Math.min(100, pct * 3)}%` }}
                            />
                          </div>
                          <span className="font-semibold text-slate-300">{pct}%</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
