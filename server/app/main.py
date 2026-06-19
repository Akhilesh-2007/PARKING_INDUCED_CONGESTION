"""
ParkVision AI — FastAPI Backend
================================
AI-powered parking violation analysis, hotspot detection,
congestion scoring, future prediction, and enforcement recommendations.

Startup Pipeline:
  1. Load & clean CSV dataset
  2. Run DBSCAN hotspot detection
  3. Calculate Congestion Impact Scores
  4. Train Random Forest predictor
  5. Generate enforcement recommendations
  6. Compute analytics / distributions

All results are cached in memory and served via REST APIs.
"""
import time
from contextlib import asynccontextmanager
from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware

from app.config import CORS_ORIGINS
from app.data_loader import load_dataset
from app.hotspot_detector import detect_hotspots
from app.congestion_scorer import calculate_congestion_scores
from app.predictor import train_and_predict
from app.recommender import generate_recommendations
from app.analytics import compute_analytics
from app.intelligence import (
    compute_predictive_intelligence,
    get_time_slot_forecast,
    simulate_enforcement_impact,
)

# ── In-memory store ──────────────────────────────────────────────
store = {
    "df": None,
    "hotspots": [],
    "congestion_scores": [],
    "predictions": {},
    "recommendations": [],
    "analytics": {},
    "intelligence": {},
    "pipeline_time": 0,
}


# ── Startup pipeline ────────────────────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    t0 = time.time()
    print("\n" + "=" * 60)
    print("  ParkVision AI — Starting ML Pipeline")
    print("=" * 60)

    # Step 1: Load data
    df = load_dataset()
    store["df"] = df

    # Step 2: Detect hotspots
    hotspots = detect_hotspots(df)
    store["hotspots"] = hotspots

    # Step 3: Congestion impact scores
    congestion = calculate_congestion_scores(df, hotspots)
    store["congestion_scores"] = congestion

    # Step 4: Train predictor
    predictions = train_and_predict(df, hotspots)
    store["predictions"] = predictions

    # Step 5: Enforcement recommendations
    recs = generate_recommendations(hotspots, congestion, predictions)
    store["recommendations"] = recs

    # Step 6: Predictive intelligence
    intelligence = compute_predictive_intelligence(df, hotspots, congestion, predictions)
    store["intelligence"] = intelligence

    # Step 7: Analytics
    analytics = compute_analytics(df)
    store["analytics"] = analytics

    elapsed = time.time() - t0
    store["pipeline_time"] = round(elapsed, 2)

    print(f"\n{'=' * 60}")
    print(f"  Pipeline complete in {elapsed:.1f}s")
    print(f"  {len(df)} violations -> {len(hotspots)} hotspots")
    print(f"  {len(congestion)} congestion scores")
    print(f"  {len(predictions.get('predictions', []))} prediction rows")
    print(f"  {len(recs)} enforcement recommendations")
    print(f"  {len(intelligence.get('alerts', []))} smart alerts")
    print(f"{'=' * 60}\n")

    yield  # App runs

    print("[ParkVision] Shutting down...")


# ── FastAPI App ──────────────────────────────────────────────────
app = FastAPI(
    title="ParkVision AI",
    description="AI-powered parking violation analysis & enforcement recommendation engine",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Health Check ─────────────────────────────────────────────────
@app.get("/api/health", tags=["System"])
def health():
    return {
        "status": "online",
        "pipeline_time_seconds": store["pipeline_time"],
        "total_violations": len(store["df"]) if store["df"] is not None else 0,
        "hotspots_detected": len(store["hotspots"]),
    }


# ── Dashboard Summary ───────────────────────────────────────────
@app.get("/api/dashboard/summary", tags=["Dashboard"])
def dashboard_summary():
    """High-level stats for the dashboard page."""
    analytics = store["analytics"]
    summary = analytics.get("summary", {})
    hotspots = store["hotspots"]
    recs = store["recommendations"]
    intelligence = store.get("intelligence", {})

    top_hotspot = hotspots[0] if hotspots else {}
    critical_zones = sum(1 for r in recs if r["priority"] == "CRITICAL")
    next_day = intelligence.get("next_day", [])
    highest_next_day = next_day[0] if next_day else {}

    return {
        **summary,
        "active_hotspots": len(hotspots),
        "high_risk_zones": sum(1 for h in hotspots if h["severity_score"] >= 75),
        "critical_enforcement_zones": critical_zones,
        "active_alerts": len(intelligence.get("alerts", [])),
        "highest_next_day_risk": highest_next_day,
        "top_hotspot": {
            "name": top_hotspot.get("top_junction", "N/A"),
            "severity": top_hotspot.get("severity_score", 0),
            "violations": top_hotspot.get("total_violations", 0),
        },
        "prediction_accuracy": store["predictions"].get("model_metrics", {}).get("r2", 0),
    }


# ── Hotspots ─────────────────────────────────────────────────────
@app.get("/api/hotspots", tags=["Hotspots"])
def get_hotspots(
    min_severity: float = Query(0, ge=0, le=100),
    limit: int = Query(50, ge=1, le=200),
):
    """List all detected parking violation hotspots."""
    results = [
        h for h in store["hotspots"]
        if h["severity_score"] >= min_severity
    ]
    return {"count": len(results[:limit]), "hotspots": results[:limit]}


@app.get("/api/hotspots/{cluster_id}", tags=["Hotspots"])
def get_hotspot_detail(cluster_id: int):
    """Get detailed info for a single hotspot."""
    for h in store["hotspots"]:
        if h["cluster_id"] == cluster_id:
            # Attach congestion score
            cong = next(
                (c for c in store["congestion_scores"] if c["cluster_id"] == cluster_id),
                {},
            )
            return {"hotspot": h, "congestion": cong}
    return {"error": "Hotspot not found"}


# ── Congestion Scores ────────────────────────────────────────────
@app.get("/api/congestion", tags=["Congestion"])
def get_congestion_scores(limit: int = Query(50, ge=1, le=200)):
    """Congestion Impact Scores for all hotspot zones."""
    return {
        "count": min(limit, len(store["congestion_scores"])),
        "scores": store["congestion_scores"][:limit],
    }


# ── Analytics ────────────────────────────────────────────────────
@app.get("/api/analytics/hourly", tags=["Analytics"])
def analytics_hourly():
    return {"data": store["analytics"].get("hourly", [])}


@app.get("/api/analytics/daily", tags=["Analytics"])
def analytics_daily():
    return {"data": store["analytics"].get("daily", [])}


@app.get("/api/analytics/monthly", tags=["Analytics"])
def analytics_monthly():
    return {"data": store["analytics"].get("monthly", [])}


@app.get("/api/analytics/vehicles", tags=["Analytics"])
def analytics_vehicles():
    return {"data": store["analytics"].get("vehicle_distribution", [])}


@app.get("/api/analytics/violations", tags=["Analytics"])
def analytics_violations():
    return {"data": store["analytics"].get("violation_distribution", [])}


@app.get("/api/analytics/stations", tags=["Analytics"])
def analytics_stations():
    return {"data": store["analytics"].get("station_breakdown", [])}


@app.get("/api/analytics/heatmap", tags=["Analytics"])
def analytics_heatmap():
    """Lat/lng + weight data for map heatmap layer."""
    return {"count": len(store["analytics"].get("heatmap_data", [])),
            "data": store["analytics"].get("heatmap_data", [])}


# ── Predictions ──────────────────────────────────────────────────
@app.get("/api/predictions", tags=["Predictions"])
def get_predictions():
    """7-day violation predictions for all zones."""
    return store["predictions"]


@app.get("/api/predictions/zone/{zone_id}", tags=["Predictions"])
def get_zone_predictions(zone_id: int):
    """7-day predictions for a specific zone."""
    zone_preds = [
        p for p in store["predictions"].get("predictions", [])
        if p["zone_id"] == zone_id
    ]
    zone_summary = next(
        (z for z in store["predictions"].get("zone_summaries", []) if z["zone_id"] == zone_id),
        None,
    )
    return {"zone_summary": zone_summary, "daily_predictions": zone_preds}


@app.get("/api/predictions/query", tags=["Predictions"])
def query_predictions(
    day: str = Query(..., description="Day of week (e.g. Monday)"),
    hour: int = Query(..., ge=0, le=23, description="Hour (0-23)"),
    location: str = Query(..., description="Location name or Zone ID"),
):
    """Query future predictions for a specific day, hour, and location."""
    # Find matching zone
    zone_summaries = store["predictions"].get("zone_summaries", [])
    active_zone = None
    
    if location.isdigit():
        target_id = int(location)
        for z in zone_summaries:
            if z["zone_id"] == target_id:
                active_zone = z
                break
    else:
        # Substring match
        q = location.lower()
        for z in zone_summaries:
            if q in z["zone_name"].lower():
                active_zone = z
                break
                
    if not active_zone and zone_summaries:
        # Default fallback
        active_zone = zone_summaries[0]
        
    if not active_zone:
        return {"error": "No zones loaded"}

    # Calculate expected violation count based on:
    # 1. Zone predicted daily average
    # 2. Hourly distribution multiplier
    daily_avg = active_zone["predicted_daily_avg"]
    
    hourly_data = store["analytics"].get("hourly", [])
    total_hourly_violations = sum(h["violations"] for h in hourly_data) or 1
    hour_violations = next((h["violations"] for h in hourly_data if h["hour"] == hour), 1)
    hour_factor = (hour_violations / total_hourly_violations) * 24.0

    # 3. Day of week distribution multiplier
    daily_data = store["analytics"].get("daily", [])
    total_daily_violations = sum(d["violations"] for d in daily_data) or 1
    
    # Map day string to index
    day_indices = {
        "monday": 0, "tuesday": 1, "wednesday": 2, "thursday": 3,
        "friday": 4, "saturday": 5, "sunday": 6
    }
    target_idx = day_indices.get(day.lower(), 0)
    day_violations = next((d["violations"] for d in daily_data if d["day_of_week"] == target_idx), 1)
    day_factor = (day_violations / total_daily_violations) * 7.0

    # Composite violation prediction for that specific hour/day/location
    expected_violations = round(max(0.0, daily_avg * hour_factor * day_factor / 24.0), 2)
    
    # Probability score based on ratio compared to average
    probability = round(min(98.0, max(5.0, (expected_violations / (daily_avg / 12.0 + 0.1)) * 55.0)), 1)
    
    # Risk Level mapping
    if probability >= 75.0:
        risk_level = "Critical"
    elif probability >= 55.0:
        risk_level = "High"
    elif probability >= 35.0:
        risk_level = "Medium"
    else:
        risk_level = "Low"

    return {
        "zone_id": active_zone["zone_id"],
        "zone_name": active_zone["zone_name"],
        "day": day,
        "hour": hour,
        "expected_violations": expected_violations,
        "congestion_probability": probability,
        "risk_level": risk_level,
    }


# ── Enforcement Recommendations ──────────────────────────────────
@app.get("/api/enforcement", tags=["Enforcement"])
def get_enforcement(
    priority: str = Query(None, description="Filter by priority: CRITICAL, HIGH, MEDIUM, LOW"),
    limit: int = Query(50, ge=1, le=200),
):
    """AI-generated enforcement recommendations."""
    recs = store["recommendations"]
    if priority:
        recs = [r for r in recs if r["priority"] == priority.upper()]
    return {"count": min(limit, len(recs)), "recommendations": recs[:limit]}


# ── Heatmap for Map ──────────────────────────────────────────────
@app.get("/api/map/markers", tags=["Map"])
def map_markers():
    """Hotspot markers for the interactive map."""
    markers = [
        {
            "id": h["cluster_id"],
            "lat": h["centroid_lat"],
            "lng": h["centroid_lng"],
            "name": h.get("top_junction", f"Cluster {h['cluster_id']}"),
            "severity": h["severity_score"],
            "violations": h["total_violations"],
            "radius": h["radius_meters"],
            "dominant_violation": h["dominant_violation"],
            "dominant_vehicle": h["dominant_vehicle"],
            "peak_hour": h["peak_hour"],
            "trend": h["monthly_trend_pct"],
            "station": h.get("top_police_station", "N/A"),
        }
        for h in store["hotspots"]
    ]
    return {"count": len(markers), "markers": markers}


# ── Advanced Predictive Intelligence ─────────────────────────────

@app.get("/api/predictions/next-day", tags=["Predictive Intelligence"])
def next_day_predictions():
    """Predict congestion risk for the next day using historical violation patterns."""
    results = store.get("intelligence", {}).get("next_day", [])
    return {"count": len(results), "predictions": results}


@app.get("/api/predictions/time-slots", tags=["Predictive Intelligence"])
def time_slot_risk(zone_id: int = Query(None, description="Optional zone ID")):
    """Predict risk by time slot (Morning, Afternoon, Evening, Night)."""
    return get_time_slot_forecast(store.get("intelligence", {}), zone_id)


@app.get("/api/analytics/trends", tags=["Predictive Intelligence"])
def hotspot_trends():
    """Show whether each hotspot is Increasing, Decreasing, or Stable with percentage change."""
    return store.get("intelligence", {}).get(
        "trends",
        {"summary": {"increasing": 0, "decreasing": 0, "stable": 0}, "trends": []},
    )


@app.get("/api/alerts", tags=["Predictive Intelligence"])
def smart_alerts():
    """Automatically identify hotspots with rapidly increasing impact scores."""
    alerts = store.get("intelligence", {}).get("alerts", [])
    return {"count": len(alerts), "alerts": alerts}


@app.get("/api/enforcement/simulate", tags=["Predictive Intelligence"])
def enforcement_simulation(
    zone_id: int = Query(..., description="Zone ID to simulate"),
    officers: int = Query(2, ge=1, le=20, description="Number of officers deployed"),
):
    """Simulate the impact of deploying officers to a zone."""
    return simulate_enforcement_impact(
        store["hotspots"],
        store["congestion_scores"],
        zone_id,
        officers,
    )
