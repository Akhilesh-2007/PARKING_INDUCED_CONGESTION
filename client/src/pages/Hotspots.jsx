import { useState } from 'react';
import HeatmapMap from '../components/map/HeatmapMap';
import HotspotCard from '../components/cards/HotspotCard';
import PageHeader from '../components/layout/PageHeader';
import LoadingState, { ErrorState } from '../components/common/LoadingState';
import useFetch from '../hooks/useFetch';
import { getMapMarkers } from '../services/api';

export default function Hotspots() {
  const [filter, setFilter] = useState('all');
  const [selectedStation, setSelectedStation] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedHotspot, setSelectedHotspot] = useState(null);
  
  const { data, loading, error } = useFetch(getMapMarkers);

  if (loading) return <LoadingState message="Detecting hotspot clusters via DBSCAN..." />;
  if (error) return <ErrorState message={error} />;

  const allHotspots = (data?.markers || []).map((m) => ({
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

  // Extract unique police stations from markers
  const uniqueStations = ['ALL', ...new Set(allHotspots.map(h => h.station).filter(Boolean))].sort();

  // Apply filters
  const filtered = allHotspots.filter((h) => {
    // 1. Severity/Risk filter
    if (filter === 'critical' && h.severity < 90) return false;
    if (filter === 'high' && (h.severity < 75 || h.severity >= 90)) return false;
    if (filter === 'medium' && (h.severity < 50 || h.severity >= 75)) return false;
    if (filter === 'low' && h.severity >= 50) return false;

    // 2. Police station filter
    if (selectedStation !== 'ALL' && h.station !== selectedStation) return false;

    // 3. Search query filter
    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      const nameMatch = h.name.toLowerCase().includes(q);
      const stationMatch = h.station.toLowerCase().includes(q);
      if (!nameMatch && !stationMatch) return false;
    }

    return true;
  });

  const getRiskColor = (severity) => {
    if (severity >= 90) return 'text-rose-400';
    if (severity >= 75) return 'text-amber-400';
    if (severity >= 50) return 'text-cyan-400';
    return 'text-emerald-400';
  };

  const getRiskBg = (severity) => {
    if (severity >= 90) return 'bg-rose-500/10 border-rose-500/30';
    if (severity >= 75) return 'bg-amber-500/10 border-amber-500/30';
    if (severity >= 50) return 'bg-cyan-500/10 border-cyan-500/30';
    return 'bg-emerald-500/10 border-emerald-500/30';
  };

  return (
    <div className="page-enter">
      <PageHeader
        title="Parking Hotspots"
        subtitle={`${allHotspots.length} hotspot clusters detected using DBSCAN spatial analysis on ${data?.count || 0} zones`}
      />

      {/* Advanced Filter Bar */}
      <div className="glass-card p-4 mb-6 flex flex-col md:flex-row gap-4 items-center justify-between">
        {/* Risk Level Filter Tabs */}
        <div className="flex bg-dark-700/50 rounded-xl p-1 border border-dark-500/50 w-full md:w-auto">
          {[
            { key: 'all', label: 'All Zones', count: allHotspots.length },
            { key: 'critical', label: 'Critical', count: allHotspots.filter((h) => h.severity >= 90).length },
            { key: 'high', label: 'High', count: allHotspots.filter((h) => h.severity >= 75 && h.severity < 90).length },
            { key: 'medium', label: 'Medium', count: allHotspots.filter((h) => h.severity >= 50 && h.severity < 75).length },
            { key: 'low', label: 'Low', count: allHotspots.filter((h) => h.severity < 50).length },
          ].map((f) => (
            <button
              key={f.key}
              onClick={() => {
                setFilter(f.key);
                setSelectedHotspot(null);
              }}
              className={`flex-1 md:flex-initial px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                filter === f.key
                  ? 'bg-gradient-to-r from-cyan-500/20 to-emerald-500/15 text-cyan-400 border border-cyan-500/20'
                  : 'text-slate-500 hover:text-white'
              }`}
            >
              {f.label}
              <span className="ml-1.5 text-[9px] px-1 py-0.5 rounded bg-dark-800/80 text-slate-400">{f.count}</span>
            </button>
          ))}
        </div>

        {/* Inputs */}
        <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto flex-1 md:max-w-xl justify-end">
          {/* Police Station Dropdown */}
          <div className="relative flex-1 sm:max-w-[220px]">
            <select
              value={selectedStation}
              onChange={(e) => {
                setSelectedStation(e.target.value);
                setSelectedHotspot(null);
              }}
              className="w-full bg-dark-700/70 border border-dark-500/50 rounded-xl px-3 py-2 text-xs text-white font-semibold outline-none focus:border-cyan-500/50 transition-colors appearance-none cursor-pointer"
            >
              <option value="ALL">All Police Stations</option>
              {uniqueStations.filter(s => s !== 'ALL').map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <div className="absolute right-3 top-2.5 pointer-events-none text-slate-400">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </div>
          </div>

          {/* Search Box */}
          <div className="relative flex-1 max-w-xs">
            <input
              type="text"
              placeholder="Search junction name..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSelectedHotspot(null);
              }}
              className="w-full bg-dark-700/70 border border-dark-500/50 rounded-xl pl-9 pr-4 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-500/50 transition-colors"
            />
            <div className="absolute left-3 top-2.5 text-slate-500">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {/* Main Map + Card Listing Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* Map view */}
        <div className="xl:col-span-2 glass-card p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
              Interactive Hotspot Map
            </h2>
            <span className="text-[10px] text-slate-500">Showing {filtered.length} of {allHotspots.length} clusters</span>
          </div>
          <HeatmapMap hotspots={filtered} height="520px" zoom={12} />
        </div>

        {/* Hotspots scrollable listing */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Detected Hotspots List</h2>
            <span className="text-xs text-slate-500 font-semibold">{filtered.length} matching</span>
          </div>
          <div className="space-y-3 overflow-y-auto max-h-[560px] pr-1">
            {filtered.length === 0 ? (
              <div className="glass-card p-8 text-center text-xs text-slate-500">
                No hotspots found matching your filter selections.
              </div>
            ) : (
              filtered.map((h, i) => (
                <div key={h.id} onClick={() => setSelectedHotspot(h)}>
                  <HotspotCard hotspot={h} rank={i + 1} />
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Selected Hotspot Detail Panel */}
      {selectedHotspot && (
        <div className="mt-6 glass-card p-6 border border-cyan-500/20 relative animate-count-up">
          <div className="flex items-center justify-between mb-4 border-b border-dark-500/30 pb-3">
            <div>
              <span className={`inline-block px-2.5 py-0.5 rounded text-[10px] font-bold border ${getRiskBg(selectedHotspot.severity)} ${getRiskColor(selectedHotspot.severity)}`}>
                {selectedHotspot.severity >= 90 ? 'Critical' : selectedHotspot.severity >= 75 ? 'High' : selectedHotspot.severity >= 50 ? 'Medium' : 'Low'} Risk Zone
              </span>
              <h2 className="text-lg font-bold text-white mt-1.5">{selectedHotspot.name}</h2>
              <p className="text-xs text-slate-500 mt-0.5">{selectedHotspot.station} Police Station Jurisdiction</p>
            </div>
            <button
              onClick={() => setSelectedHotspot(null)}
              className="text-slate-400 hover:text-white transition-colors text-xs px-3 py-1.5 rounded-lg bg-dark-700/70 border border-dark-500/50 cursor-pointer"
            >
              Close Panel
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4">
            {[
              { label: 'Risk Score', value: `${selectedHotspot.severity} / 100`, color: getRiskColor(selectedHotspot.severity) },
              { label: 'Total Violations', value: selectedHotspot.totalViolations.toLocaleString(), color: 'text-white font-bold' },
              { label: 'Hotspot Radius', value: `${Math.round(selectedHotspot.radius)} meters`, color: 'text-cyan-400' },
              { label: 'Peak Hour Shift', value: selectedHotspot.peakHour, color: 'text-amber-400' },
              { label: 'Primary Violation', value: selectedHotspot.dominantType, color: 'text-violet-400' },
              { label: 'Primary Vehicle', value: selectedHotspot.dominantVehicle, color: 'text-emerald-400' },
            ].map((item) => (
              <div key={item.label} className="p-3 rounded-xl bg-dark-700/40 border border-dark-500/30">
                <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1 font-semibold">{item.label}</p>
                <p className={`text-xs ${item.color} truncate`}>{item.value}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
