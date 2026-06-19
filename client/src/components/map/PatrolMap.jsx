import { MapContainer, TileLayer, CircleMarker, Popup, Polyline } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { CITY_CENTER } from '../../data/mockData';

export default function PatrolMap({ routePoints, zoom = 12, height = '100%' }) {
  const getSeverityColor = (priority) => {
    if (priority === 'CRITICAL') return '#f43f5e';
    if (priority === 'HIGH') return '#f59e0b';
    if (priority === 'MEDIUM') return '#22d3ee';
    return '#10b981';
  };

  // Extract coordinates for Polyline
  const polylineCoords = routePoints.map((p) => [p.lat, p.lng]);

  return (
    <div style={{ height, width: '100%' }} className="rounded-2xl overflow-hidden border border-dark-500/50 relative">
      <MapContainer
        center={routePoints[0] ? [routePoints[0].lat, routePoints[0].lng] : CITY_CENTER}
        zoom={zoom}
        style={{ height: '100%', width: '100%' }}
        zoomControl={true}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>'
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        />

        {/* Draw Route Line */}
        {polylineCoords.length > 1 && (
          <Polyline
            positions={polylineCoords}
            pathOptions={{
              color: '#8b5cf6', // Violet route line
              weight: 3,
              opacity: 0.8,
              dashArray: '8, 12',
            }}
          />
        )}

        {/* Draw Waypoints */}
        {routePoints.map((p, idx) => {
          const color = getSeverityColor(p.priority);
          return (
            <CircleMarker
              key={`${p.id}-${idx}`}
              center={[p.lat, p.lng]}
              radius={15}
              pathOptions={{
                fillColor: color,
                fillOpacity: 0.4,
                color: color,
                weight: 2,
                opacity: 0.9,
              }}
            >
              <Popup>
                <div className="p-3 w-52 font-sans">
                  <div className="border-b border-dark-500/50 pb-2 mb-2">
                    <span className="text-[10px] text-violet-400 font-bold uppercase">Patrol Waypoint #{idx + 1}</span>
                    <h4 className="text-white font-bold text-xs mt-1">{p.name}</h4>
                  </div>
                  <div className="space-y-1 text-[11px] text-slate-300">
                    <div className="flex justify-between">
                      <span>Priority:</span>
                      <strong style={{ color }}>{p.priority}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Schedule:</span>
                      <span className="font-semibold text-white">{p.schedule}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Marshals:</span>
                      <span className="font-semibold text-white">{p.officers}</span>
                    </div>
                  </div>
                </div>
              </Popup>
            </CircleMarker>
          );
        })}
      </MapContainer>

      {/* Map Floating Route Stats */}
      {routePoints.length > 0 && (
        <div className="absolute top-4 right-4 z-[1000] glass-card px-3 py-2 border border-dark-500/50 text-[10px] space-y-1">
          <p className="font-bold text-white uppercase tracking-wider">Patrol Route Summary</p>
          <div className="flex justify-between gap-6 text-slate-400">
            <span>Total Stops:</span>
            <strong className="text-white">{routePoints.length}</strong>
          </div>
          <div className="flex justify-between gap-6 text-slate-400">
            <span>Marshals Deployed:</span>
            <strong className="text-violet-400">{routePoints.reduce((sum, p) => sum + p.officers, 0)}</strong>
          </div>
        </div>
      )}
    </div>
  );
}
