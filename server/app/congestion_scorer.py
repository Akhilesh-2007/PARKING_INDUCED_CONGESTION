"""
ParkVision AI - Congestion Impact Score Calculator
Calculates a composite congestion impact for each zone/junction based on:
  - 40% Violation Density
  - 30% Peak Hour Violations
  - 20% Repeat Offences
  - 10% Road Importance
"""
import pandas as pd
import numpy as np


def calculate_congestion_scores(df: pd.DataFrame, hotspots: list[dict]) -> list[dict]:
    """
    Calculate Congestion Impact Score (CIS) for each hotspot.

    CIS = 0.40 * DensityScore + 0.30 * PeakHourScore + 0.20 * RepeatOffenceScore + 0.10 * RoadImportanceScore

    Components:
      - Violation Density (40%): Count / Radius in meters. Normalized to 0-100 range.
      - Peak Hour Violations (30%): % of violations during peak traffic hours (08:00-11:00, 17:00-20:00).
      - Repeat Offences (20%): % of violations associated with vehicles seen multiple times in the cluster.
      - Road Importance (10%): Scored based on key traffic terminologies in the location description.
    """
    results = []
    
    # Pre-calculate violation counts per vehicle across the entire dataset to optimize check
    # But since we want repeat offences *in the cluster*, we can do that on cluster subsets.
    
    # First, collect raw values for all hotspots to perform normalization for density
    raw_metrics = []
    
    for hs in hotspots:
        clat, clng = hs["centroid_lat"], hs["centroid_lng"]
        radius = max(50.0, hs.get("radius_meters", 100.0))  # avoid divide by zero

        # Get violations near this hotspot (approximate by radius)
        radius_deg = (radius / 111_000) * 1.2
        mask = (
            (df["latitude"].between(clat - radius_deg, clat + radius_deg)) &
            (df["longitude"].between(clng - radius_deg, clng + radius_deg))
        )
        cluster_df = df[mask]
        n = len(cluster_df)
        if n == 0:
            continue

        # 1. Density: count / radius_meters
        raw_density = n / radius

        # 2. Peak Hour Violations: fraction of violations in peak hours (8-11, 17-20)
        peak_mask = cluster_df["hour"].isin([8, 9, 10, 17, 18, 19])
        peak_ratio = peak_mask.sum() / n if n > 0 else 0.0

        # 3. Repeat Offences: fraction of violations from repeat offenders in this cluster
        non_null_vehicles = cluster_df[cluster_df["vehicle_number"] != "UNKNOWN"]
        if not non_null_vehicles.empty:
            vc = non_null_vehicles["vehicle_number"].value_counts()
            repeat_vehicles = vc[vc > 1].index
            repeat_count = non_null_vehicles["vehicle_number"].isin(repeat_vehicles).sum()
            repeat_ratio = repeat_count / len(non_null_vehicles)
        else:
            repeat_ratio = 0.0

        # 4. Road Importance: score based on keywords in location text
        road_score = 30.0  # default baseline
        location_text = " ".join(cluster_df["location"].astype(str).tolist()[:20]).upper()
        junction_text = " ".join(cluster_df["junction_name"].astype(str).tolist()[:20]).upper()
        
        # Keywords
        high_importance_keywords = ["MAIN ROAD", "HIGHWAY", "RING ROAD", "EXPRESSWAY", "NH ", "AH ", "FLYOVER"]
        med_importance_keywords = ["CROSS", "JUNCTION", "CIRCLE", "ROAD", "STREET", "STAGE"]
        
        if any(kw in location_text or kw in junction_text for kw in high_importance_keywords):
            road_score = 100.0
        elif any(kw in location_text or kw in junction_text for kw in med_importance_keywords):
            road_score = 70.0
        elif "FOOTPATH" in location_text or "LANE" in location_text:
            road_score = 50.0

        raw_metrics.append({
            "cluster_id": hs["cluster_id"],
            "zone_name": hs.get("top_junction", "Unknown"),
            "raw_density": raw_density,
            "peak_ratio": peak_ratio,
            "repeat_ratio": repeat_ratio,
            "road_score": road_score,
            "total_violations": n,
            "centroid_lat": clat,
            "centroid_lng": clng,
        })

    if not raw_metrics:
        return []

    # Find max density for normalization
    max_raw_density = max(item["raw_density"] for item in raw_metrics) or 1.0

    # Calculate final CIS scores
    for item in raw_metrics:
        # Normalize density to 0 - 100 scale
        density_score = min(100.0, (item["raw_density"] / max_raw_density) * 100.0)
        
        # Scale others to 0 - 100
        peak_score = item["peak_ratio"] * 100.0
        repeat_score = item["repeat_ratio"] * 100.0
        road_importance_score = item["road_score"]

        # CIS Formula: 40% Density + 30% Peak Hour + 20% Repeat Offences + 10% Road Importance
        cis = (
            0.40 * density_score +
            0.30 * peak_score +
            0.20 * repeat_score +
            0.10 * road_importance_score
        )
        cis = round(min(100.0, cis), 2)

        # Risk Level based on CIS
        if cis >= 75.0:
            risk_level = "Critical"
        elif cis >= 55.0:
            risk_level = "High"
        elif cis >= 35.0:
            risk_level = "Medium"
        else:
            risk_level = "Low"

        results.append({
            "cluster_id": item["cluster_id"],
            "zone_name": item["zone_name"] if item["zone_name"] != "No Junction" else f"Zone {item['cluster_id']}",
            "congestion_impact_score": cis,
            "risk_score": cis,
            "risk_level": risk_level,
            "violation_density_score": round(density_score, 1),
            "peak_hour_score": round(peak_score, 1),
            "repeat_offences_score": round(repeat_score, 1),
            "road_importance_score": round(road_importance_score, 1),
            "total_violations": item["total_violations"],
            "centroid_lat": item["centroid_lat"],
            "centroid_lng": item["centroid_lng"],
        })

    # Sort by CIS descending to establish Priority Ranking
    results.sort(key=lambda r: r["congestion_impact_score"], reverse=True)
    for i, r in enumerate(results):
        r["priority_ranking"] = i + 1

    print(f"[CongestionScorer] Computed AI-powered CIS for {len(results)} zones")
    return results
