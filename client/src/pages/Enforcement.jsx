import { useState, useEffect, useMemo } from 'react';
import PageHeader from '../components/layout/PageHeader';
import StatCard from '../components/cards/StatCard';
import LoadingState, { ErrorState } from '../components/common/LoadingState';
import PatrolMap from '../components/map/PatrolMap';
import useFetch from '../hooks/useFetch';
import { getEnforcement, simulateEnforcement } from '../services/api';

const priorityStyles = {
  CRITICAL: {
    bg: 'bg-rose-500/10',
    border: 'border-rose-500/25',
    text: 'text-rose-400',
    badge: 'bg-rose-500/15 border border-rose-500/30 text-rose-400',
    glow: 'hover:shadow-[0_0_30px_rgba(244,63,94,0.1)]',
  },
  HIGH: {
    bg: 'bg-amber-500/10',
    border: 'border-amber-500/25',
    text: 'text-amber-400',
    badge: 'bg-amber-500/15 border border-amber-500/30 text-amber-400',
    glow: 'hover:shadow-[0_0_30px_rgba(245,158,11,0.1)]',
  },
  MEDIUM: {
    bg: 'bg-cyan-500/10',
    border: 'border-cyan-500/25',
    text: 'text-cyan-400',
    badge: 'bg-cyan-500/15 border border-cyan-500/30 text-cyan-400',
    glow: 'hover:shadow-[0_0_30px_rgba(6,182,212,0.1)]',
  },
  LOW: {
    bg: 'bg-emerald-500/10',
    border: 'border-emerald-500/25',
    text: 'text-emerald-400',
    badge: 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-400',
    glow: 'hover:shadow-[0_0_30px_rgba(16,185,129,0.1)]',
  },
};

const sanitizePdfText = (value) => String(value ?? '')
  .replace(/[^\x20-\x7E]/g, ' ')
  .replace(/\\/g, '\\\\')
  .replace(/\(/g, '\\(')
  .replace(/\)/g, '\\)')
  .replace(/\s+/g, ' ')
  .trim();

const wrapPdfText = (value, maxLength = 92) => {
  const words = sanitizePdfText(value).split(' ').filter(Boolean);
  const lines = [];
  let line = '';

  words.forEach((word) => {
    const next = line ? `${line} ${word}` : word;
    if (next.length > maxLength && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  });

  if (line) lines.push(line);
  return lines.length ? lines : [''];
};

const buildPdfBlob = (lines) => {
  const pageLineLimit = 48;
  const pages = [];
  for (let i = 0; i < lines.length; i += pageLineLimit) {
    pages.push(lines.slice(i, i + pageLineLimit));
  }

  const objects = [];
  const addObject = (body) => {
    objects.push(body);
    return objects.length;
  };

  const catalogId = addObject('');
  const pagesId = addObject('');
  const fontId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pageIds = [];

  pages.forEach((pageLines) => {
    const stream = pageLines.map((line, index) => {
      const y = 790 - index * 15;
      const size = line.startsWith('# ') ? 16 : line.startsWith('## ') ? 12 : 10;
      const text = line.replace(/^##?\s/, '');
      return `BT /F1 ${size} Tf 40 ${y} Td (${sanitizePdfText(text)}) Tj ET`;
    }).join('\n');
    const contentId = addObject(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const pageId = addObject(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`);
    pageIds.push(pageId);
  });

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((body, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.slice(1).forEach((offset) => {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  return new Blob([pdf], { type: 'application/pdf' });
};

const buildEnforcementPdf = (recommendations, selectedPriority) => {
  const lines = [
    '# ParkSight AI Enforcement Report',
    `Generated: ${new Date().toLocaleString()}`,
    `Priority Filter: ${selectedPriority}`,
    `Zones Included: ${recommendations.length}`,
    '',
    '## Summary',
    `Critical Zones: ${recommendations.filter((item) => item.priority === 'CRITICAL').length}`,
    `High Priority Zones: ${recommendations.filter((item) => item.priority === 'HIGH').length}`,
    `Total Officers Required: ${recommendations.reduce((sum, item) => sum + item.officers_needed, 0)}`,
    '',
    '## Enforcement Plans',
  ];

  recommendations.forEach((rec, index) => {
    const zoneName = rec.zone_name === 'No Junction' ? `Zone ${rec.cluster_id}` : rec.zone_name;
    lines.push('');
    lines.push(`${index + 1}. ${zoneName}`);
    lines.push(`Priority: ${rec.priority} | Score: ${Math.round(rec.priority_score)} | Station: ${rec.assigned_station}`);
    lines.push(`Schedule: ${rec.patrol_schedule.split(' (')[0]} | Officers: ${rec.officers_needed} | Impact: ${rec.estimated_impact}`);
    wrapPdfText(`Action: ${rec.recommended_action}`).forEach((line) => lines.push(line));
    wrapPdfText(`Reason: ${rec.reason}`).forEach((line) => lines.push(line));
    lines.push(`Equipment: ${rec.equipment_needed.join(', ')}`);
  });

  return buildPdfBlob(lines);
};

export default function Enforcement() {
  const [selectedPriority, setSelectedPriority] = useState('ALL');
  
  // Patrol Optimizer states
  const [selectedStation, setSelectedStation] = useState('ALL');
  const [patrolTeams, setPatrolTeams] = useState(2);
  const [patrolRoute, setPatrolRoute] = useState([]);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [simulationZone, setSimulationZone] = useState('');
  const [simulationOfficers, setSimulationOfficers] = useState(2);
  const [simulation, setSimulation] = useState(null);
  const [simulationLoading, setSimulationLoading] = useState(false);

  const { data: recData, loading, error } = useFetch(
    () => getEnforcement(selectedPriority === 'ALL' ? null : selectedPriority),
    [selectedPriority]
  );

  const recommendations = useMemo(() => recData?.recommendations || [], [recData]);

  // Extract unique assigned police stations
  const uniqueStations = ['ALL', ...new Set(recommendations.map(r => r.assigned_station).filter(Boolean))].sort();
  const defaultPatrolRoute = useMemo(() => recommendations.slice(0, 4).map(t => ({
    id: t.cluster_id,
    name: t.zone_name === 'No Junction' ? `Zone ${t.cluster_id}` : t.zone_name,
    lat: t.centroid_lat,
    lng: t.centroid_lng,
    priority: t.priority,
    priorityScore: t.priority_score,
    schedule: t.patrol_schedule.split(' (')[0],
    officers: t.officers_needed,
    action: t.recommended_action
  })), [recommendations]);
  const activePatrolRoute = patrolRoute.length > 0 ? patrolRoute : defaultPatrolRoute;
  const activeSimulationZone = useMemo(() => {
    if (!recommendations.length) return '';
    if (simulationZone && recommendations.some((rec) => String(rec.cluster_id) === simulationZone)) {
      return simulationZone;
    }
    return String(recommendations[0].cluster_id);
  }, [recommendations, simulationZone]);

  // Handle Route Optimization simulation
  const handleOptimizeRoute = () => {
    setIsOptimizing(true);
    setTimeout(() => {
      // Filter recommendations based on station selection
      let targets = [...recommendations];
      if (selectedStation !== 'ALL') {
        targets = targets.filter(t => t.assigned_station === selectedStation);
      }
      
      // Select top stops based on patrol teams count
      const stopsCount = Math.min(targets.length, patrolTeams * 2);
      const optimizedStops = targets.slice(0, stopsCount).map((t) => ({
        id: t.cluster_id,
        name: t.zone_name === 'No Junction' ? `Zone ${t.cluster_id}` : t.zone_name,
        lat: t.centroid_lat,
        lng: t.centroid_lng,
        priority: t.priority,
        priorityScore: t.priority_score,
        schedule: t.patrol_schedule.split(' (')[0],
        officers: t.officers_needed,
        action: t.recommended_action
      }));

      setPatrolRoute(optimizedStops);
      setIsOptimizing(false);
    }, 800);
  };

  useEffect(() => {
    if (!activeSimulationZone) return;

    let cancelled = false;
    const fetchSimulation = async () => {
      setSimulationLoading(true);
      try {
        const result = await simulateEnforcement(activeSimulationZone, simulationOfficers);
        if (!cancelled) setSimulation(result);
      } catch (err) {
        if (!cancelled) {
          console.error('Error running enforcement simulation:', err);
          setSimulation(null);
        }
      } finally {
        if (!cancelled) setSimulationLoading(false);
      }
    };

    const debounce = setTimeout(fetchSimulation, 250);
    return () => {
      cancelled = true;
      clearTimeout(debounce);
    };
  }, [activeSimulationZone, simulationOfficers]);

  const handleExport = () => {
    if (!recommendations.length) return;
    const pdfBlob = buildEnforcementPdf(recommendations, selectedPriority);
    const pdfUrl = URL.createObjectURL(pdfBlob);
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', pdfUrl);
    downloadAnchor.setAttribute('download', `enforcement_report_${selectedPriority.toLowerCase()}.pdf`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    URL.revokeObjectURL(pdfUrl);
  };

  if (loading) return <LoadingState message="Generating AI Enforcement Recommendations..." />;
  if (error) return <ErrorState message={error} />;

  const totalOfficers = recommendations.reduce((s, r) => s + r.officers_needed, 0);
  const criticalZones = recommendations.filter((r) => r.priority === 'CRITICAL').length;

  return (
    <div className="page-enter">
      <PageHeader
        title="Enforcement Recommendations"
        subtitle="AI-generated prioritized patrol schedules and targeted deployment strategies"
      >
        <button
          onClick={handleExport}
          className="px-4 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-cyan-500 to-emerald-500 text-white hover:opacity-90 transition-opacity shadow-lg"
        >
          Export PDF
        </button>
      </PageHeader>

      {/* Summary Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard
          title="Active Zones"
          value={recommendations.length}
          subtitle="Zones analyzed with action plans"
          icon="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
          color="cyan"
        />
        <StatCard
          title="Critical Zones"
          value={criticalZones}
          subtitle="Immediate response recommended"
          icon="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
          color="rose"
        />
        <StatCard
          title="Officers Required"
          value={totalOfficers}
          subtitle="Total marshal deployment count"
          icon="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
          color="amber"
        />
        <StatCard
          title="Avg Est. Reduction"
          value={`${recommendations.length > 0 ? Math.round(recommendations.reduce((s, r) => s + parseFloat(r.estimated_impact), 0) / recommendations.length) : 0}%`}
          subtitle="Projected violation drop"
          icon="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"
          color="emerald"
        />
      </div>

      {/* Enforcement Impact Simulation */}
      <div className="glass-card p-6 mb-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-dark-500/50 pb-4 mb-4">
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <svg className="w-5 h-5 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M11 11V3a1 1 0 012 0v8h8a1 1 0 010 2h-8v8a1 1 0 01-2 0v-8H3a1 1 0 010-2h8z" />
              </svg>
              Enforcement Impact Simulation
            </h2>
            <p className="text-xs text-slate-400 mt-1">Estimate violation and Parking Impact Index reduction after officer deployment.</p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 lg:w-[520px]">
            <select
              value={activeSimulationZone}
              onChange={(e) => setSimulationZone(e.target.value)}
              className="flex-1 bg-dark-700 border border-dark-500/50 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-cyan-500/50"
            >
              {recommendations.map((rec) => (
                <option key={rec.cluster_id} value={String(rec.cluster_id)}>
                  {rec.zone_name === 'No Junction' ? `Zone ${rec.cluster_id}` : rec.zone_name}
                </option>
              ))}
            </select>

            <div className="sm:w-48">
              <div className="flex justify-between text-[10px] font-bold text-slate-400 mb-1">
                <span>OFFICERS</span>
                <span className="text-cyan-400">{simulationOfficers}</span>
              </div>
              <input
                type="range"
                min="1"
                max="12"
                value={simulationOfficers}
                onChange={(e) => setSimulationOfficers(parseInt(e.target.value))}
                className="w-full accent-cyan-500 h-1 bg-dark-800 rounded-lg appearance-none cursor-pointer"
              />
            </div>
          </div>
        </div>

        {simulationLoading ? <LoadingState message="Running deployment simulation..." /> : simulation?.before ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-dark-700/30 border border-dark-500/30">
              <p className="text-[10px] text-slate-500 uppercase font-bold tracking-wider mb-1">Selected Hotspot</p>
              <h3 className="text-sm font-bold text-white">{simulation.zone_name}</h3>
              <p className="text-xs text-slate-400 mt-1">{simulation.officers_deployed} officers deployed in simulation</p>
              <div className="mt-4 h-2 bg-dark-900 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-500"
                  style={{ width: `${simulation.impact.reduction_pct}%` }}
                />
              </div>
              <p className="text-[11px] text-emerald-400 font-semibold mt-2">{simulation.impact.reduction_pct}% estimated reduction</p>
            </div>

            <div className="p-4 rounded-xl bg-rose-500/5 border border-rose-500/20">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-xs font-bold text-white">Before Deployment</h3>
                <span className="px-2 py-0.5 rounded bg-rose-500/10 border border-rose-500/25 text-[10px] font-bold text-rose-400">
                  {simulation.before.risk_level}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2 rounded-lg bg-dark-800/70">
                  <p className="text-lg font-black text-white">{simulation.before.violations.toLocaleString()}</p>
                  <p className="text-[9px] text-slate-500 uppercase">Violations</p>
                </div>
                <div className="p-2 rounded-lg bg-dark-800/70">
                  <p className="text-lg font-black text-rose-400">{simulation.before.parking_impact_index}</p>
                  <p className="text-[9px] text-slate-500 uppercase">PII</p>
                </div>
                <div className="p-2 rounded-lg bg-dark-800/70">
                  <p className="text-lg font-black text-amber-400">{simulation.before.severity}</p>
                  <p className="text-[9px] text-slate-500 uppercase">Severity</p>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-emerald-500/5 border border-emerald-500/20">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-xs font-bold text-white">After Deployment</h3>
                <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-bold text-emerald-400">
                  {simulation.after.risk_level}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2 rounded-lg bg-dark-800/70">
                  <p className="text-lg font-black text-white">{simulation.after.violations.toLocaleString()}</p>
                  <p className="text-[9px] text-slate-500 uppercase">Violations</p>
                </div>
                <div className="p-2 rounded-lg bg-dark-800/70">
                  <p className="text-lg font-black text-emerald-400">{simulation.after.parking_impact_index}</p>
                  <p className="text-[9px] text-slate-500 uppercase">PII</p>
                </div>
                <div className="p-2 rounded-lg bg-dark-800/70">
                  <p className="text-lg font-black text-cyan-400">{simulation.impact.violations_prevented.toLocaleString()}</p>
                  <p className="text-[9px] text-slate-500 uppercase">Prevented</p>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-6 rounded-xl bg-dark-700/30 border border-dark-500/30 text-xs text-slate-500 text-center">
            Select a hotspot to run an enforcement impact simulation.
          </div>
        )}
      </div>

      {/* Live Dispatch & Route Optimizer Desk */}
      <div className="glass-card p-6 mb-6">
        <div className="flex items-center justify-between border-b border-dark-500/50 pb-4 mb-4">
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <svg className="w-5 h-5 text-emerald-400 animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
              </svg>
              AI Patrol Route Optimizer & Dispatch Desk
            </h2>
            <p className="text-xs text-slate-400 mt-1">Generates optimized chronological patrol routes to maximize coverage efficiency.</p>
          </div>
          
          <button
            onClick={handleOptimizeRoute}
            disabled={isOptimizing}
            className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-emerald-500 text-dark-900 hover:bg-emerald-400 disabled:opacity-50 transition-colors shadow-md cursor-pointer"
          >
            {isOptimizing ? 'Optimizing...' : 'Re-Route Patrol'}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Controls + Playbook */}
          <div className="lg:col-span-1 space-y-4">
            <div className="p-4 rounded-xl bg-dark-700/20 border border-dark-500/30 space-y-3">
              <div>
                <label className="block text-[10px] font-bold text-slate-400 mb-1.5 uppercase">Dispatch Center</label>
                <select
                  value={selectedStation}
                  onChange={(e) => setSelectedStation(e.target.value)}
                  className="w-full bg-dark-700 border border-dark-500/50 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500/50"
                >
                  <option value="ALL">All Stations Combined</option>
                  {uniqueStations.filter(s => s !== 'ALL').map(s => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex justify-between text-[10px] font-bold text-slate-400 mb-1">
                  <span>DEPLOYED PATROL TEAMS</span>
                  <span className="text-emerald-400">{patrolTeams} teams</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="5"
                  value={patrolTeams}
                  onChange={(e) => setPatrolTeams(parseInt(e.target.value))}
                  className="w-full accent-emerald-500 h-1 bg-dark-800 rounded-lg appearance-none cursor-pointer"
                />
              </div>
            </div>

            {/* Playbook Stop Itinerary */}
            <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-1">Patrol Itinerary Stops</span>
              {activePatrolRoute.length === 0 ? (
                <p className="text-xs text-slate-500 italic p-3">No optimized stops found for filters.</p>
              ) : (
                activePatrolRoute.map((stop, idx) => (
                  <div key={`${stop.id}-${idx}`} className="p-3 rounded-xl bg-dark-700/40 border border-dark-500/30 flex items-start gap-2.5 text-xs">
                    <span className="w-5 h-5 rounded-full bg-emerald-500/10 text-emerald-400 flex items-center justify-center font-bold text-[10px] flex-shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-white truncate">{stop.name}</p>
                      <p className="text-[10px] text-slate-400 mt-0.5 truncate">{stop.action}</p>
                      <div className="flex justify-between text-[9px] text-slate-500 mt-1.5">
                        <span>Time: <strong>{stop.schedule}</strong></span>
                        <span>Force: <strong>{stop.officers} marshals</strong></span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Patrol Map display */}
          <div className="lg:col-span-2">
            <PatrolMap routePoints={activePatrolRoute} height="380px" zoom={12} />
          </div>
        </div>
      </div>

      {/* Recommendations List */}
      <div className="flex items-center justify-between mb-4 mt-6">
        <h2 className="text-sm font-semibold text-white">All Priority Enforcement Plans</h2>
        
        {/* Filter Tabs */}
        <div className="flex bg-dark-700/50 rounded-xl p-1 border border-dark-500/50 max-w-md">
          {['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((p) => (
            <button
              key={p}
              onClick={() => {
                setSelectedPriority(p);
                setPatrolRoute([]);
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all ${
                selectedPriority === p
                  ? 'bg-gradient-to-r from-cyan-500/20 to-emerald-500/15 text-cyan-400 border border-cyan-500/20'
                  : 'text-slate-500 hover:text-white'
              }`}
            >
              {p.toLowerCase()}
            </button>
          ))}
        </div>
      </div>

      {/* Enforcement Cards */}
      <div className="space-y-4">
        {recommendations.length === 0 ? (
          <div className="glass-card p-12 text-center text-slate-500 text-sm">
            No active enforcement recommendations found for priority level "{selectedPriority.toLowerCase()}".
          </div>
        ) : (
          recommendations.map((rec) => {
            const style = priorityStyles[rec.priority] || priorityStyles.MEDIUM;
            return (
              <div
                key={rec.cluster_id}
                className={`glass-card p-5 border ${style.border} ${style.glow} transition-all duration-300`}
              >
                <div className="flex flex-col lg:flex-row lg:items-start gap-4">
                  {/* Left: Priority + Zone */}
                  <div className="flex items-start gap-3 lg:w-72 flex-shrink-0">
                    <div className="flex flex-col items-center gap-1">
                      <span className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold ${style.bg} ${style.text}`}>
                        {Math.round(rec.priority_score)}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md text-[9px] font-bold border ${style.badge}`}>
                        {rec.priority}
                      </span>
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-white">
                        {rec.zone_name === 'No Junction' ? `Zone ${rec.cluster_id}` : rec.zone_name}
                      </h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">{rec.assigned_station} Station</p>
                    </div>
                  </div>

                  {/* Center: Action + Reason */}
                  <div className="flex-1 min-w-0">
                    <div className="mb-2">
                      <span className="text-[10px] text-slate-500 uppercase font-semibold tracking-wider">Recommended Action</span>
                      <p className={`text-sm font-semibold ${style.text} mt-0.5`}>{rec.recommended_action}</p>
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">{rec.reason}</p>
                    <div className="mt-3 flex flex-wrap gap-1">
                      {rec.equipment_needed.map((eq) => (
                        <span key={eq} className="px-2 py-0.5 rounded bg-dark-700 text-[10px] text-slate-400 border border-dark-600/30">
                          {eq}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Right: Metrics */}
                  <div className="grid grid-cols-3 lg:grid-cols-1 gap-2 lg:w-44 flex-shrink-0">
                    <div className="p-2 rounded-lg bg-dark-700/40 text-center">
                      <p className="text-[10px] text-slate-500 uppercase">Impact</p>
                      <p className="text-xs font-bold text-emerald-400">{rec.estimated_impact}</p>
                    </div>
                    <div className="p-2 rounded-lg bg-dark-700/40 text-center">
                      <p className="text-[10px] text-slate-500 uppercase">Schedule</p>
                      <p className="text-xs font-bold text-cyan-400">{rec.patrol_schedule.split(' (')[0]}</p>
                    </div>
                    <div className="p-2 rounded-lg bg-dark-700/40 text-center">
                      <p className="text-[10px] text-slate-500 uppercase">Officers</p>
                      <p className="text-xs font-bold text-violet-400">{rec.officers_needed}</p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
