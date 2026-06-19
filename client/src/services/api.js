/**
 * ParkVision AI — API Service Layer
 * Connects the React frontend to the FastAPI backend.
 */

const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:8000/api';

async function fetchJSON(endpoint) {
  const res = await fetch(`${API_BASE}${endpoint}`);
  if (!res.ok) throw new Error(`API Error ${res.status}: ${endpoint}`);
  return res.json();
}

// ── Dashboard ────────────────────────────────────────────
export const getDashboardSummary = () => fetchJSON('/dashboard/summary');

// ── Hotspots ─────────────────────────────────────────────
export const getHotspots = (minSeverity = 0, limit = 200) =>
  fetchJSON(`/hotspots?min_severity=${minSeverity}&limit=${limit}`);

export const getHotspotDetail = (clusterId) =>
  fetchJSON(`/hotspots/${clusterId}`);

// ── Congestion ───────────────────────────────────────────
export const getCongestionScores = (limit = 200) =>
  fetchJSON(`/congestion?limit=${limit}`);

// ── Analytics ────────────────────────────────────────────
export const getHourlyAnalytics = () => fetchJSON('/analytics/hourly');
export const getDailyAnalytics = () => fetchJSON('/analytics/daily');
export const getMonthlyAnalytics = () => fetchJSON('/analytics/monthly');
export const getVehicleDistribution = () => fetchJSON('/analytics/vehicles');
export const getViolationDistribution = () => fetchJSON('/analytics/violations');
export const getStationBreakdown = () => fetchJSON('/analytics/stations');
export const getHeatmapData = () => fetchJSON('/analytics/heatmap');

// ── Predictions ──────────────────────────────────────────
export const getPredictions = () => fetchJSON('/predictions');
export const getZonePredictions = (zoneId) =>
  fetchJSON(`/predictions/zone/${zoneId}`);
export const getQueryPrediction = (day, hour, location) =>
  fetchJSON(`/predictions/query?day=${day}&hour=${hour}&location=${encodeURIComponent(location)}`);

// ── Enforcement ──────────────────────────────────────────
export const getEnforcement = (priority = null, limit = 200) => {
  const params = new URLSearchParams({ limit });
  if (priority) params.set('priority', priority);
  return fetchJSON(`/enforcement?${params}`);
};

// ── Map ──────────────────────────────────────────────────
export const getMapMarkers = () => fetchJSON('/map/markers');

// ── Health ───────────────────────────────────────────────
export const getHealth = () => fetchJSON('/health');

// ── Advanced Predictive Intelligence ─────────────────────
export const getNextDayPredictions = () => fetchJSON('/predictions/next-day');
export const getTimeSlotRisk = (zoneId = null) =>
  fetchJSON(`/predictions/time-slots${zoneId !== null ? `?zone_id=${zoneId}` : ''}`);
export const getHotspotTrends = () => fetchJSON('/analytics/trends');
export const getSmartAlerts = () => fetchJSON('/alerts');
export const simulateEnforcement = (zoneId, officers) =>
  fetchJSON(`/enforcement/simulate?zone_id=${zoneId}&officers=${officers}`);
