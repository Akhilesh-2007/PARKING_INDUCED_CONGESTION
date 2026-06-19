"""
ParkVision AI - Hotspot Detection Engine
Uses DBSCAN spatial clustering to identify illegal parking hotspots.
"""
import numpy as np
import pandas as pd
from sklearn.cluster import DBSCAN
from app.config import DBSCAN_EPS_KM, DBSCAN_MIN_SAMPLES, EARTH_RADIUS_KM


def detect_hotspots(df: pd.DataFrame) -> list[dict]:
    """
    Run DBSCAN on violation lat/lng to detect spatial clusters (hotspots).

    Returns a list of hotspot dicts with:
      - cluster_id, centroid_lat, centroid_lng
      - total_violations, severity_score
      - dominant_violation, dominant_vehicle
      - top_police_station, top_junction
      - peak_hour, radius_meters
      - monthly_trend
    """
    coords = df[["latitude", "longitude"]].values
    coords_rad = np.radians(coords)

    # DBSCAN with haversine metric (expects radians)
    eps_rad = DBSCAN_EPS_KM / EARTH_RADIUS_KM
    dbscan = DBSCAN(
        eps=eps_rad,
        min_samples=DBSCAN_MIN_SAMPLES,
        metric="haversine",
        algorithm="ball_tree",
    )
    labels = dbscan.fit_predict(coords_rad)
    df = df.copy()
    df["cluster"] = labels

    # Filter only clustered points (label != -1)
    clustered = df[df["cluster"] != -1]
    if clustered.empty:
        return []

    hotspots = []
    for cluster_id, group in clustered.groupby("cluster"):
        n = len(group)

        # Centroid
        clat = group["latitude"].mean()
        clng = group["longitude"].mean()

        # Radius (max distance from centroid in meters)
        dlat = np.radians(group["latitude"].values - clat)
        dlng = np.radians(group["longitude"].values - clng)
        a = np.sin(dlat / 2) ** 2 + np.cos(np.radians(clat)) * np.cos(
            np.radians(group["latitude"].values)
        ) * np.sin(dlng / 2) ** 2
        dists_km = 2 * EARTH_RADIUS_KM * np.arcsin(np.sqrt(a))
        radius_m = float(np.max(dists_km) * 1000)

        # Dominant categories
        dominant_violation = group["primary_violation"].mode().iloc[0]
        dominant_vehicle = group["vehicle_type"].mode().iloc[0]
        top_station = group["police_station"].mode().iloc[0]
        top_junction = group["junction_name"].mode().iloc[0]

        # Peak hour
        peak_hour = int(group["hour"].mode().iloc[0])

        # Recency score (fraction of violations in last 30 days of the dataset)
        max_date = df["created_datetime"].max()
        cutoff = max_date - pd.Timedelta(days=30)
        recent_count = group[group["created_datetime"] >= cutoff].shape[0]
        recency = recent_count / n if n > 0 else 0

        # Monthly trend (last month vs previous month)
        cutoff_prev = cutoff - pd.Timedelta(days=30)
        prev_count = group[
            (group["created_datetime"] >= cutoff_prev)
            & (group["created_datetime"] < cutoff)
        ].shape[0]
        if prev_count > 0:
            trend_pct = round(((recent_count - prev_count) / prev_count) * 100, 1)
        else:
            trend_pct = 0.0

        # Vehicle diversity (unique vehicle types)
        vehicle_diversity = group["vehicle_type"].nunique() / 7  # normalize by max types

        # Violation type severity weights
        severity_weights = {
            "NO PARKING": 1.0,
            "WRONG PARKING": 0.9,
            "PARKING IN A MAIN ROAD": 0.95,
            "PARKING NEAR ROAD CROSSING": 0.85,
            "PARKING NEAR BUS STOP": 0.8,
            "PARKING ON FOOTPATH": 0.75,
        }
        avg_type_severity = group["primary_violation"].map(
            lambda v: severity_weights.get(v, 0.5)
        ).mean()

        # Composite severity score (0-100)
        count_score = min(n / 500, 1.0)  # saturate at 500 violations
        severity = round(
            (count_score * 40 + recency * 30 + vehicle_diversity * 15 + avg_type_severity * 15)
            , 1
        )
        severity = min(severity, 100.0)

        hotspots.append({
            "cluster_id": int(cluster_id),
            "centroid_lat": round(clat, 6),
            "centroid_lng": round(clng, 6),
            "total_violations": n,
            "severity_score": severity,
            "dominant_violation": dominant_violation,
            "dominant_vehicle": dominant_vehicle,
            "top_police_station": top_station,
            "top_junction": top_junction,
            "peak_hour": peak_hour,
            "radius_meters": round(radius_m, 1),
            "monthly_trend_pct": trend_pct,
            "trend_direction": "up" if trend_pct > 0 else "down" if trend_pct < 0 else "stable",
            "recency_score": round(recency, 3),
        })

    # Sort by severity descending
    hotspots.sort(key=lambda h: h["severity_score"], reverse=True)

    # Assign ranks
    for i, h in enumerate(hotspots):
        h["rank"] = i + 1

    print(f"[HotspotDetector] Detected {len(hotspots)} hotspots from {len(clustered)} clustered violations")
    return hotspots
