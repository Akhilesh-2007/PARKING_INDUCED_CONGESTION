/**
 * ParkVision AI API service layer.
 *
 * Local development uses the FastAPI backend at VITE_API_BASE or localhost.
 * Static deployments fall back to snapshots generated into public/snapshots.
 */

const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:8000/api';
const SNAPSHOT_BASE = '/snapshots';
const snapshotCache = new Map();

async function fetchJSON(endpoint) {
  try {
    const res = await fetch(`${API_BASE}${endpoint}`);
    if (!res.ok) throw new Error(`API Error ${res.status}: ${endpoint}`);
    return res.json();
  } catch (err) {
    try {
      return await fetchSnapshot(endpoint);
    } catch (fallbackErr) {
      const combinedError = new Error(
        `${err.message}. Snapshot fallback failed: ${fallbackErr.message}`,
        { cause: fallbackErr },
      );
      combinedError.apiError = err;
      throw combinedError;
    }
  }
}

async function readSnapshot(fileName) {
  if (snapshotCache.has(fileName)) return snapshotCache.get(fileName);

  const res = await fetch(`${SNAPSHOT_BASE}/${fileName}`);
  if (!res.ok) throw new Error(`Missing snapshot ${fileName}`);

  const data = await res.json();
  snapshotCache.set(fileName, data);
  return data;
}

const endpointUrl = (endpoint) => new URL(endpoint, 'http://parkvision.local');

const clamp = (value, low = 0, high = 100) => Math.max(low, Math.min(high, value));

const riskLevel = (score) => {
  if (score >= 75) return 'Critical';
  if (score >= 55) return 'High';
  if (score >= 35) return 'Medium';
  return 'Low';
};

function limitParam(params, fallback = 50) {
  const raw = Number(params.get('limit') || fallback);
  return Number.isFinite(raw) && raw > 0 ? raw : fallback;
}

async function fetchSnapshot(endpoint) {
  const url = endpointUrl(endpoint);
  const { pathname, searchParams } = url;

  if (pathname === '/health') return readSnapshot('health.json');
  if (pathname === '/dashboard/summary') return readSnapshot('dashboard-summary.json');
  if (pathname === '/map/markers') return readSnapshot('map-markers.json');
  if (pathname === '/analytics/hourly') return readSnapshot('analytics-hourly.json');
  if (pathname === '/analytics/daily') return readSnapshot('analytics-daily.json');
  if (pathname === '/analytics/monthly') return readSnapshot('analytics-monthly.json');
  if (pathname === '/analytics/vehicles') return readSnapshot('analytics-vehicles.json');
  if (pathname === '/analytics/violations') return readSnapshot('analytics-violations.json');
  if (pathname === '/analytics/stations') return readSnapshot('analytics-stations.json');
  if (pathname === '/analytics/heatmap') return readSnapshot('analytics-heatmap.json');
  if (pathname === '/analytics/trends') return readSnapshot('analytics-trends.json');
  if (pathname === '/alerts') return readSnapshot('alerts.json');
  if (pathname === '/predictions') return readSnapshot('predictions.json');
  if (pathname === '/predictions/next-day') return readSnapshot('predictions-next-day.json');

  if (pathname === '/hotspots') {
    const data = await readSnapshot('hotspots.json');
    const minSeverity = Number(searchParams.get('min_severity') || 0);
    const limit = limitParam(searchParams, 50);
    const hotspots = (data.hotspots || [])
      .filter((item) => item.severity_score >= minSeverity)
      .slice(0, limit);
    return { count: hotspots.length, hotspots };
  }

  if (pathname.startsWith('/hotspots/')) {
    const clusterId = Number(pathname.split('/').pop());
    const [hotspotsData, congestionData] = await Promise.all([
      readSnapshot('hotspots.json'),
      readSnapshot('congestion.json'),
    ]);
    const hotspot = (hotspotsData.hotspots || []).find((item) => item.cluster_id === clusterId);
    const congestion = (congestionData.scores || []).find((item) => item.cluster_id === clusterId) || {};
    return hotspot ? { hotspot, congestion } : { error: 'Hotspot not found' };
  }

  if (pathname === '/congestion') {
    const data = await readSnapshot('congestion.json');
    const limit = limitParam(searchParams, 50);
    const scores = (data.scores || []).slice(0, limit);
    return { ...data, count: scores.length, scores };
  }

  if (pathname.startsWith('/predictions/zone/')) {
    const zoneId = Number(pathname.split('/').pop());
    const data = await readSnapshot('predictions.json');
    return {
      zone_summary: (data.zone_summaries || []).find((item) => item.zone_id === zoneId) || null,
      daily_predictions: (data.predictions || []).filter((item) => item.zone_id === zoneId),
    };
  }

  if (pathname === '/predictions/query') {
    return buildQueryPrediction(searchParams);
  }

  if (pathname === '/predictions/time-slots') {
    const zoneId = searchParams.get('zone_id');
    if (!zoneId) return readSnapshot('predictions-time-slots-all.json');

    const zoneMap = await readSnapshot('predictions-time-slots-zones.json');
    const zoneRows = zoneMap[String(zoneId)]?.time_slots || [];
    const zoneName = zoneMap[String(zoneId)]?.zone_name || `Zone ${zoneId}`;
    return { zone_id: Number(zoneId), zone_name: zoneName, time_slots: zoneRows };
  }

  if (pathname === '/enforcement') {
    const data = await readSnapshot('enforcement.json');
    const priority = searchParams.get('priority');
    const limit = limitParam(searchParams, 50);
    const recommendations = (data.recommendations || [])
      .filter((item) => !priority || item.priority === priority.toUpperCase())
      .slice(0, limit);
    return { count: recommendations.length, recommendations };
  }

  if (pathname === '/enforcement/simulate') {
    return buildEnforcementSimulation(searchParams);
  }

  throw new Error(`No snapshot route for ${endpoint}`);
}

async function buildQueryPrediction(params) {
  const [predictionsData, hourlyData, dailyData] = await Promise.all([
    readSnapshot('predictions.json'),
    readSnapshot('analytics-hourly.json'),
    readSnapshot('analytics-daily.json'),
  ]);

  const day = params.get('day') || 'Monday';
  const hour = Number(params.get('hour') || 0);
  const location = params.get('location') || '';
  const zoneSummaries = predictionsData.zone_summaries || [];
  const query = location.toLowerCase();
  const activeZone = zoneSummaries.find((zone) => (
    String(zone.zone_id) === location || zone.zone_name.toLowerCase().includes(query)
  )) || zoneSummaries[0];

  if (!activeZone) return { error: 'No zones loaded' };

  const dailyAvg = activeZone.predicted_daily_avg || 1;
  const hourlyRows = hourlyData.data || [];
  const totalHourly = hourlyRows.reduce((sum, item) => sum + item.violations, 0) || 1;
  const hourViolations = hourlyRows.find((item) => item.hour === hour)?.violations || 1;
  const hourFactor = (hourViolations / totalHourly) * 24;

  const dayIndex = {
    monday: 0,
    tuesday: 1,
    wednesday: 2,
    thursday: 3,
    friday: 4,
    saturday: 5,
    sunday: 6,
  }[day.toLowerCase()] ?? 0;

  const dailyRows = dailyData.data || [];
  const totalDaily = dailyRows.reduce((sum, item) => sum + item.violations, 0) || 1;
  const dayViolations = dailyRows.find((item) => item.day_of_week === dayIndex)?.violations || 1;
  const dayFactor = (dayViolations / totalDaily) * 7;
  const expected = Number(Math.max(0, dailyAvg * hourFactor * dayFactor / 24).toFixed(2));
  const probability = Number(clamp((expected / (dailyAvg / 12 + 0.1)) * 55, 5, 98).toFixed(1));

  return {
    zone_id: activeZone.zone_id,
    zone_name: activeZone.zone_name,
    day,
    hour,
    expected_violations: expected,
    congestion_probability: probability,
    risk_level: riskLevel(probability),
  };
}

async function buildEnforcementSimulation(params) {
  const zoneId = Number(params.get('zone_id'));
  const officers = clamp(Number(params.get('officers') || 2), 1, 20);
  const [markersData, congestionData] = await Promise.all([
    readSnapshot('map-markers.json'),
    readSnapshot('congestion.json'),
  ]);

  const marker = (markersData.markers || []).find((item) => item.id === zoneId);
  const congestion = (congestionData.scores || []).find((item) => item.cluster_id === zoneId) || {};
  if (!marker) return { error: 'Zone not found' };

  const currentViolations = marker.violations || 0;
  const severity = marker.severity || 0;
  const impactIndex = congestion.congestion_impact_score || congestion.risk_score || severity;
  let reduction = 0;
  for (let index = 0; index < officers; index += 1) {
    reduction += Math.max(2, 8 - index * 1.2);
  }
  reduction = Math.min(reduction, 55);

  const afterViolations = Math.round(currentViolations * (1 - reduction / 100));
  const afterImpact = Number(Math.max(5, impactIndex * (1 - reduction * 0.6 / 100)).toFixed(1));
  const afterSeverity = Number(Math.max(5, severity * (1 - reduction * 0.5 / 100)).toFixed(1));

  return {
    zone_id: zoneId,
    zone_name: marker.name,
    officers_deployed: officers,
    before: {
      violations: currentViolations,
      severity: Number(severity.toFixed(1)),
      parking_impact_index: Number(impactIndex.toFixed(1)),
      cis: Number(impactIndex.toFixed(1)),
      risk_level: riskLevel(impactIndex),
    },
    after: {
      violations: afterViolations,
      severity: afterSeverity,
      parking_impact_index: afterImpact,
      cis: afterImpact,
      risk_level: riskLevel(afterImpact),
    },
    impact: {
      violations_prevented: currentViolations - afterViolations,
      reduction_pct: Number(reduction.toFixed(1)),
      impact_score_reduction: Number((impactIndex - afterImpact).toFixed(1)),
      cis_reduction: Number((impactIndex - afterImpact).toFixed(1)),
    },
  };
}

// Dashboard
export const getDashboardSummary = () => fetchJSON('/dashboard/summary');

// Hotspots
export const getHotspots = (minSeverity = 0, limit = 200) =>
  fetchJSON(`/hotspots?min_severity=${minSeverity}&limit=${limit}`);
export const getHotspotDetail = (clusterId) => fetchJSON(`/hotspots/${clusterId}`);

// Congestion
export const getCongestionScores = (limit = 200) => fetchJSON(`/congestion?limit=${limit}`);

// Analytics
export const getHourlyAnalytics = () => fetchJSON('/analytics/hourly');
export const getDailyAnalytics = () => fetchJSON('/analytics/daily');
export const getMonthlyAnalytics = () => fetchJSON('/analytics/monthly');
export const getVehicleDistribution = () => fetchJSON('/analytics/vehicles');
export const getViolationDistribution = () => fetchJSON('/analytics/violations');
export const getStationBreakdown = () => fetchJSON('/analytics/stations');
export const getHeatmapData = () => fetchJSON('/analytics/heatmap');

// Predictions
export const getPredictions = () => fetchJSON('/predictions');
export const getZonePredictions = (zoneId) => fetchJSON(`/predictions/zone/${zoneId}`);
export const getQueryPrediction = (day, hour, location) =>
  fetchJSON(`/predictions/query?day=${day}&hour=${hour}&location=${encodeURIComponent(location)}`);

// Enforcement
export const getEnforcement = (priority = null, limit = 200) => {
  const params = new URLSearchParams({ limit });
  if (priority) params.set('priority', priority);
  return fetchJSON(`/enforcement?${params}`);
};

// Map
export const getMapMarkers = () => fetchJSON('/map/markers');

// Health
export const getHealth = () => fetchJSON('/health');

// Predictive intelligence
export const getNextDayPredictions = () => fetchJSON('/predictions/next-day');
export const getTimeSlotRisk = (zoneId = null) =>
  fetchJSON(`/predictions/time-slots${zoneId !== null ? `?zone_id=${zoneId}` : ''}`);
export const getHotspotTrends = () => fetchJSON('/analytics/trends');
export const getSmartAlerts = () => fetchJSON('/alerts');
export const simulateEnforcement = (zoneId, officers) =>
  fetchJSON(`/enforcement/simulate?zone_id=${zoneId}&officers=${officers}`);
