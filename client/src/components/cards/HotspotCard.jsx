export default function HotspotCard({ hotspot, rank }) {
  const severityColor =
    hotspot.severity >= 90
      ? 'text-rose-400 bg-rose-500/15 border-rose-500/20'
      : hotspot.severity >= 75
        ? 'text-amber-400 bg-amber-500/15 border-amber-500/20'
        : 'text-emerald-400 bg-emerald-500/15 border-emerald-500/20';

  const severityLabel =
    hotspot.severity >= 90 ? 'Critical' : hotspot.severity >= 75 ? 'High' : 'Medium';

  return (
    <div className="glass-card p-4 hover:scale-[1.02] transition-all duration-300 group cursor-pointer">
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg bg-dark-500/80 flex items-center justify-center text-xs font-bold text-slate-300">
            #{rank}
          </span>
          <div>
            <h3 className="text-sm font-semibold text-white group-hover:text-cyan-400 transition-colors">
              {hotspot.name}
            </h3>
            <p className="text-[11px] text-slate-500">{hotspot.station}</p>
          </div>
        </div>
        <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${severityColor}`}>
          {severityLabel}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-3">
        <div className="text-center p-2 rounded-lg bg-dark-700/50">
          <p className="text-lg font-bold text-white">{hotspot.severity}</p>
          <p className="text-[10px] text-slate-500 uppercase">Risk Score</p>
        </div>
        <div className="text-center p-2 rounded-lg bg-dark-700/50">
          <p className="text-lg font-bold text-cyan-400">{hotspot.totalViolations.toLocaleString()}</p>
          <p className="text-[10px] text-slate-500 uppercase">Violations</p>
        </div>
        <div className="text-center p-2 rounded-lg bg-dark-700/50">
          <p className={`text-lg font-bold ${hotspot.trendDir === 'up' ? 'text-rose-400' : 'text-emerald-400'}`}>
            {hotspot.trend}
          </p>
          <p className="text-[10px] text-slate-500 uppercase">Trend</p>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-slate-400">
        <span className="flex items-center gap-1">
          <svg className="w-3.5 h-3.5 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          Peak: {hotspot.peakHour}
        </span>
        <span className="flex items-center gap-1">
          <svg className="w-3.5 h-3.5 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
          </svg>
          {hotspot.dominantVehicle}
        </span>
      </div>
    </div>
  );
}
