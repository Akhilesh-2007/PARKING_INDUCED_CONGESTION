import { MapContainer, TileLayer, CircleMarker, Popup } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { CITY_CENTER } from '../../data/mockData';

export default function HeatmapMap({ hotspots, zoom = 12, height = '100%' }) {
  const getSeverityColor = (severity) => {
    if (severity >= 90) return '#f43f5e'; // Critical (red-pink)
    if (severity >= 75) return '#f59e0b'; // High (orange-amber)
    if (severity >= 50) return '#22d3ee'; // Medium (cyan)
    return '#10b981'; // Low (emerald)
  };

  const getRiskLevelName = (severity) => {
    if (severity >= 90) return 'Critical';
    if (severity >= 75) return 'High';
    if (severity >= 50) return 'Medium';
    return 'Low';
  };

  return (
    <div style={{ height, width: '100%' }} className="rounded-2xl overflow-hidden border border-dark-500/50 relative">
      <MapContainer
        center={CITY_CENTER}
        zoom={zoom}
        style={{ height: '100%', width: '100%' }}
        zoomControl={true}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>'
          url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
        />
        {hotspots.map((h) => {
          const color = getSeverityColor(h.severity);
          const riskLevel = getRiskLevelName(h.severity);
          
          return (
            <CircleMarker
              key={h.id}
              center={[h.lat, h.lng]}
              radius={Math.max(10, Math.min(30, h.radius / 15 || h.severity / 4))}
              pathOptions={{
                fillColor: color,
                fillOpacity: 0.35,
                color: color,
                weight: 1.5,
                opacity: 0.8,
              }}
            >
              <Popup closeButton={true}>
                <div className="p-4 w-60 font-sans">
                  {/* Header */}
                  <div className="border-b border-dark-500/50 pb-2 mb-2">
                    <span className={`inline-block px-2 py-0.5 rounded text-[9px] font-bold border ${
                      riskLevel === 'Critical' ? 'bg-rose-500/10 border-rose-500/30 text-rose-400' :
                      riskLevel === 'High' ? 'bg-amber-500/10 border-amber-500/30 text-amber-400' :
                      riskLevel === 'Medium' ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400' :
                      'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                    }`}>
                      {riskLevel} Risk
                    </span>
                    <h4 className="text-white font-bold text-xs mt-1.5 truncate">{h.name}</h4>
                    <p className="text-[10px] text-slate-500">{h.station} Police Jurisdiction</p>
                  </div>

                  {/* Body Metrics */}
                  <div className="space-y-1.5 text-[11px] text-slate-300">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Risk Score:</span>
                      <span className="font-bold text-white" style={{ color }}>{h.severity} / 100</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Total Violations:</span>
                      <span className="font-bold text-white">{h.totalViolations.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Peak Hour:</span>
                      <span className="font-semibold text-white">{h.peakHour}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Dominant Type:</span>
                      <span className="font-semibold text-cyan-400 truncate max-w-[120px] inline-block">{h.dominantType}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Primary Vehicle:</span>
                      <span className="font-semibold text-violet-400">{h.dominantVehicle}</span>
                    </div>
                  </div>
                </div>
              </Popup>
            </CircleMarker>
          );
        })}
      </MapContainer>

      {/* Floating Map Legend */}
      <div className="absolute bottom-4 right-4 z-[1000] glass-card px-3 py-2.5 border border-dark-500/50 text-[10px] space-y-1.5 pointer-events-auto">
        <p className="font-bold text-white border-b border-dark-500/30 pb-1 mb-1 uppercase tracking-wider">Risk Level Legend</p>
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
          <span className="text-slate-300 font-medium">Critical (≥90)</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
          <span className="text-slate-300 font-medium">High (75 - 89)</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-cyan-500" />
          <span className="text-slate-300 font-medium">Medium (50 - 74)</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
          <span className="text-slate-300 font-medium">Low (&lt;50)</span>
        </div>
      </div>
    </div>
  );
}
