export default function StatCard({ title, value, subtitle, icon, color = 'cyan', delay = 0 }) {
  const colorMap = {
    cyan: {
      bg: 'from-cyan-500/15 to-cyan-600/5',
      border: 'border-cyan-500/20',
      text: 'text-cyan-400',
      glow: 'glow-cyan',
      iconBg: 'from-cyan-500 to-cyan-600',
    },
    emerald: {
      bg: 'from-emerald-500/15 to-emerald-600/5',
      border: 'border-emerald-500/20',
      text: 'text-emerald-400',
      glow: 'glow-emerald',
      iconBg: 'from-emerald-500 to-emerald-600',
    },
    amber: {
      bg: 'from-amber-500/15 to-amber-600/5',
      border: 'border-amber-500/20',
      text: 'text-amber-400',
      glow: 'glow-amber',
      iconBg: 'from-amber-500 to-amber-600',
    },
    rose: {
      bg: 'from-rose-500/15 to-rose-600/5',
      border: 'border-rose-500/20',
      text: 'text-rose-400',
      glow: 'glow-rose',
      iconBg: 'from-rose-500 to-rose-600',
    },
    violet: {
      bg: 'from-violet-500/15 to-violet-600/5',
      border: 'border-violet-500/20',
      text: 'text-violet-400',
      glow: '',
      iconBg: 'from-violet-500 to-violet-600',
    },
  };

  const c = colorMap[color] || colorMap.cyan;

  return (
    <div
      className={`glass-card p-5 bg-gradient-to-br ${c.bg} border ${c.border} ${c.glow} hover:scale-[1.02] transition-all duration-300 animate-count-up`}
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">{title}</p>
          <p className={`text-2xl font-bold ${c.text} tracking-tight`}>{value}</p>
          {subtitle && (
            <p className="text-xs text-slate-400 mt-1.5">{subtitle}</p>
          )}
        </div>
        <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${c.iconBg} flex items-center justify-center shadow-lg flex-shrink-0`}>
          <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d={icon} />
          </svg>
        </div>
      </div>
    </div>
  );
}
