"""
ParkVision AI - Predictive Intelligence
Builds next-day risk, time-slot forecasts, trend analysis, alerts, and
enforcement simulations from the existing Parking Impact Index pipeline.
"""
from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd


TIME_SLOTS = [
    {"key": "morning", "label": "Morning", "hours": list(range(6, 12)), "display": "06:00 - 12:00"},
    {"key": "afternoon", "label": "Afternoon", "hours": list(range(12, 17)), "display": "12:00 - 17:00"},
    {"key": "evening", "label": "Evening", "hours": list(range(17, 21)), "display": "17:00 - 21:00"},
    {"key": "night", "label": "Night", "hours": list(range(21, 24)) + list(range(0, 6)), "display": "21:00 - 06:00"},
]


def _clamp(value: float, low: float = 0.0, high: float = 100.0) -> float:
    return max(low, min(high, value))


def _risk_level(score: float) -> str:
    if score >= 70:
        return "High"
    if score >= 40:
        return "Medium"
    return "Low"


def _trend_direction(change_pct: float) -> str:
    if change_pct > 8:
        return "Increasing"
    if change_pct < -8:
        return "Decreasing"
    return "Stable"


def _cluster_mask(df: pd.DataFrame, hotspot: dict[str, Any]) -> pd.Series:
    radius = max(50.0, float(hotspot.get("radius_meters", 300.0)))
    radius_deg = (radius / 111_000) * 1.2
    clat = hotspot["centroid_lat"]
    clng = hotspot["centroid_lng"]
    return (
        df["latitude"].between(clat - radius_deg, clat + radius_deg)
        & df["longitude"].between(clng - radius_deg, clng + radius_deg)
    )


def _road_importance_score(cluster_df: pd.DataFrame) -> float:
    if cluster_df.empty:
        return 30.0

    location_text = " ".join(cluster_df["location"].astype(str).tolist()[:20]).upper()
    junction_text = " ".join(cluster_df["junction_name"].astype(str).tolist()[:20]).upper()
    high_keywords = ["MAIN ROAD", "HIGHWAY", "RING ROAD", "EXPRESSWAY", "NH ", "AH ", "FLYOVER"]
    medium_keywords = ["CROSS", "JUNCTION", "CIRCLE", "ROAD", "STREET", "STAGE"]

    if any(keyword in location_text or keyword in junction_text for keyword in high_keywords):
        return 100.0
    if any(keyword in location_text or keyword in junction_text for keyword in medium_keywords):
        return 70.0
    if "FOOTPATH" in location_text or "LANE" in location_text:
        return 50.0
    return 30.0


def _repeat_ratio(cluster_df: pd.DataFrame) -> float:
    vehicles = cluster_df[cluster_df["vehicle_number"] != "UNKNOWN"]
    if vehicles.empty:
        return 0.0

    counts = vehicles["vehicle_number"].value_counts()
    repeat_vehicles = counts[counts > 1].index
    return float(vehicles["vehicle_number"].isin(repeat_vehicles).sum() / len(vehicles))


def _period_impact_scores(
    df: pd.DataFrame,
    hotspots: list[dict[str, Any]],
    start_date: pd.Timestamp,
    end_date: pd.Timestamp,
) -> dict[int, dict[str, Any]]:
    """Score each hotspot for a date window using the existing PII formula."""
    rows = []
    period_df = df[
        (df["created_datetime"] >= start_date)
        & (df["created_datetime"] < end_date)
    ]

    for hotspot in hotspots:
        cluster_df = period_df[_cluster_mask(period_df, hotspot)]
        count = len(cluster_df)
        radius = max(50.0, float(hotspot.get("radius_meters", 300.0)))

        if count == 0:
            rows.append({
                "cluster_id": hotspot["cluster_id"],
                "raw_density": 0.0,
                "peak_ratio": 0.0,
                "repeat_ratio": 0.0,
                "road_score": 30.0,
                "violations": 0,
                "peak_hour": int(hotspot.get("peak_hour", 0)),
            })
            continue

        peak_ratio = float(cluster_df["hour"].isin([8, 9, 10, 17, 18, 19]).sum() / count)
        peak_hour = int(cluster_df["hour"].mode().iloc[0])
        rows.append({
            "cluster_id": hotspot["cluster_id"],
            "raw_density": count / radius,
            "peak_ratio": peak_ratio,
            "repeat_ratio": _repeat_ratio(cluster_df),
            "road_score": _road_importance_score(cluster_df),
            "violations": count,
            "peak_hour": peak_hour,
        })

    max_density = max((row["raw_density"] for row in rows), default=1.0) or 1.0
    scores = {}
    for row in rows:
        density_score = min(100.0, row["raw_density"] / max_density * 100.0)
        impact_score = (
            0.40 * density_score
            + 0.30 * row["peak_ratio"] * 100.0
            + 0.20 * row["repeat_ratio"] * 100.0
            + 0.10 * row["road_score"]
        )
        scores[row["cluster_id"]] = {
            "parking_impact_index": round(_clamp(impact_score), 1),
            "violations": row["violations"],
            "density_score": round(density_score, 1),
            "peak_hour_score": round(row["peak_ratio"] * 100.0, 1),
            "repeat_offences_score": round(row["repeat_ratio"] * 100.0, 1),
            "road_importance_score": round(row["road_score"], 1),
            "peak_hour": row["peak_hour"],
        }
    return scores


def _zone_frames(df: pd.DataFrame, hotspots: list[dict[str, Any]]) -> dict[int, pd.DataFrame]:
    frames = {}
    for hotspot in hotspots:
        frames[hotspot["cluster_id"]] = df[_cluster_mask(df, hotspot)].copy()
    return frames


def _safe_pct_change(current: float, previous: float) -> float:
    if previous <= 0 and current <= 0:
        return 0.0
    if previous <= 0:
        return 100.0
    return ((current - previous) / previous) * 100.0


def _build_trends(
    hotspots: list[dict[str, Any]],
    congestion_scores: list[dict[str, Any]],
    current_scores: dict[int, dict[str, Any]],
    previous_scores: dict[int, dict[str, Any]],
    prediction_result: dict[str, Any],
) -> dict[str, Any]:
    congestion_map = {c["cluster_id"]: c for c in congestion_scores}
    prediction_map = {z["zone_id"]: z for z in prediction_result.get("zone_summaries", [])}
    trends = []

    for hotspot in hotspots:
        cid = hotspot["cluster_id"]
        current = current_scores.get(cid, {})
        previous = previous_scores.get(cid, {})
        congestion = congestion_map.get(cid, {})
        prediction = prediction_map.get(cid, {})

        current_index = float(current.get("parking_impact_index", congestion.get("congestion_impact_score", 0.0)))
        previous_index = float(previous.get("parking_impact_index", 0.0))
        change_pct = _safe_pct_change(current_index, previous_index)
        direction = _trend_direction(change_pct)

        trends.append({
            "zone_id": cid,
            "zone_name": hotspot.get("top_junction", f"Zone {cid}"),
            "trend_direction": direction,
            "change_pct": round(change_pct, 1),
            "impact_delta": round(current_index - previous_index, 1),
            "current_impact_score": round(current_index, 1),
            "previous_impact_score": round(previous_index, 1),
            "parking_impact_index": round(congestion.get("congestion_impact_score", current_index), 1),
            "current_violations": int(current.get("violations", 0)),
            "previous_violations": int(previous.get("violations", 0)),
            "severity": hotspot["severity_score"],
            "total_violations": hotspot["total_violations"],
            "predicted_growth": round(prediction.get("growth_pct", 0.0), 1),
            "station": hotspot.get("top_police_station", "N/A"),
            "centroid_lat": hotspot.get("centroid_lat"),
            "centroid_lng": hotspot.get("centroid_lng"),
        })

    trends.sort(key=lambda item: (item["trend_direction"] != "Increasing", -item["change_pct"]))
    summary = {
        "increasing": sum(1 for trend in trends if trend["trend_direction"] == "Increasing"),
        "decreasing": sum(1 for trend in trends if trend["trend_direction"] == "Decreasing"),
        "stable": sum(1 for trend in trends if trend["trend_direction"] == "Stable"),
        "avg_change_pct": round(float(np.mean([trend["change_pct"] for trend in trends])) if trends else 0.0, 1),
    }
    return {"summary": summary, "trends": trends}


def _next_day_prediction_map(prediction_result: dict[str, Any]) -> dict[int, dict[str, Any]]:
    first_day_by_zone = {}
    for prediction in prediction_result.get("predictions", []):
        zone_id = prediction["zone_id"]
        current = first_day_by_zone.get(zone_id)
        if current is None or prediction["date"] < current["date"]:
            first_day_by_zone[zone_id] = prediction
    return first_day_by_zone


def _build_next_day(
    hotspots: list[dict[str, Any]],
    congestion_scores: list[dict[str, Any]],
    prediction_result: dict[str, Any],
    trend_result: dict[str, Any],
) -> list[dict[str, Any]]:
    congestion_map = {c["cluster_id"]: c for c in congestion_scores}
    summary_map = {z["zone_id"]: z for z in prediction_result.get("zone_summaries", [])}
    day_one_map = _next_day_prediction_map(prediction_result)
    trend_map = {t["zone_id"]: t for t in trend_result.get("trends", [])}
    rows = []

    for hotspot in hotspots:
        cid = hotspot["cluster_id"]
        congestion = congestion_map.get(cid, {})
        summary = summary_map.get(cid, {})
        day_one = day_one_map.get(cid, {})
        trend = trend_map.get(cid, {})

        impact_index = float(congestion.get("congestion_impact_score", hotspot.get("severity_score", 0.0)))
        severity = float(hotspot.get("severity_score", 0.0))
        current_avg = max(float(summary.get("current_daily_avg", 0.0)), 0.1)
        predicted = float(day_one.get("predicted_violations", summary.get("predicted_daily_avg", current_avg)))
        prediction_pressure = _clamp((predicted / current_avg) * 50.0)
        trend_pressure = _clamp(50.0 + float(trend.get("change_pct", 0.0)) * 0.5)

        risk_score = _clamp(
            impact_index * 0.45
            + severity * 0.20
            + prediction_pressure * 0.25
            + trend_pressure * 0.10
        )

        tree_confidence = float(day_one.get("confidence", 70.0))
        volume_confidence = _clamp(math.log10(max(hotspot.get("total_violations", 1), 1)) / 3.0 * 100.0)
        trend_confidence = 85.0 if trend.get("previous_violations", 0) > 0 else 60.0
        confidence = _clamp(tree_confidence * 0.60 + volume_confidence * 0.25 + trend_confidence * 0.15, 45.0, 98.0)

        rows.append({
            "zone_id": cid,
            "zone_name": hotspot.get("top_junction", f"Zone {cid}"),
            "risk_level": _risk_level(risk_score),
            "risk_score": round(risk_score, 1),
            "probability_score": round(risk_score, 1),
            "confidence_pct": round(confidence, 1),
            "predicted_violations": round(predicted, 1),
            "current_daily_avg": round(current_avg, 1),
            "growth_pct": round(summary.get("growth_pct", 0.0), 1),
            "parking_impact_index": round(impact_index, 1),
            "severity": round(severity, 1),
            "trend_direction": trend.get("trend_direction", "Stable"),
            "trend_change_pct": trend.get("change_pct", 0.0),
            "station": hotspot.get("top_police_station", "N/A"),
            "centroid_lat": hotspot.get("centroid_lat"),
            "centroid_lng": hotspot.get("centroid_lng"),
        })

    rows.sort(key=lambda item: (item["risk_level"] != "High", -item["risk_score"]))
    return rows


def _build_time_slots(
    df: pd.DataFrame,
    hotspots: list[dict[str, Any]],
    prediction_result: dict[str, Any],
    next_day_rows: list[dict[str, Any]],
) -> dict[str, Any]:
    zone_frame_map = _zone_frames(df, hotspots)
    next_day_map = {row["zone_id"]: row for row in next_day_rows}
    zone_slots = {}

    for hotspot in hotspots:
        cid = hotspot["cluster_id"]
        zone_df = zone_frame_map.get(cid, pd.DataFrame())
        next_day = next_day_map.get(cid, {})
        zone_total = max(len(zone_df), 1)
        predicted_day_total = float(next_day.get("predicted_violations", 0.0))
        impact_index = float(next_day.get("parking_impact_index", hotspot.get("severity_score", 0.0)))
        severity = float(next_day.get("severity", hotspot.get("severity_score", 0.0)))
        confidence = float(next_day.get("confidence_pct", 70.0))
        rows = []

        for slot in TIME_SLOTS:
            slot_df = zone_df[zone_df["hour"].isin(slot["hours"])] if not zone_df.empty else zone_df
            slot_count = len(slot_df)
            slot_share = slot_count / zone_total
            expected = predicted_day_total * slot_share
            time_pressure = _clamp(slot_share * 230.0)
            risk_score = _clamp(time_pressure * 0.55 + impact_index * 0.30 + severity * 0.15)
            peak_hour = int(slot_df["hour"].mode().iloc[0]) if slot_count else slot["hours"][0]

            rows.append({
                "slot_key": slot["key"],
                "time_slot": slot["label"],
                "hours": slot["display"],
                "expected_violations": round(expected, 1),
                "historical_violations": int(slot_count),
                "fraction_pct": round(slot_share * 100.0, 1),
                "risk_score": round(risk_score, 1),
                "risk_level": _risk_level(risk_score),
                "confidence_pct": round(_clamp(confidence * 0.85 + min(slot_count, 100) * 0.15), 1),
                "peak_hour": f"{peak_hour:02d}:00",
            })
        zone_slots[cid] = rows

    all_zone_slots = []
    for slot in TIME_SLOTS:
        matching = []
        for hotspot in hotspots:
            cid = hotspot["cluster_id"]
            zone_row = next(row for row in zone_slots[cid] if row["slot_key"] == slot["key"])
            next_day = next_day_map.get(cid, {})
            matching.append({
                **zone_row,
                "zone_id": cid,
                "zone_name": hotspot.get("top_junction", f"Zone {cid}"),
                "station": hotspot.get("top_police_station", "N/A"),
                "parking_impact_index": next_day.get("parking_impact_index", 0.0),
                "centroid_lat": hotspot.get("centroid_lat"),
                "centroid_lng": hotspot.get("centroid_lng"),
            })

        expected_total = sum(item["expected_violations"] for item in matching)
        historical_total = sum(item["historical_violations"] for item in matching)
        avg_risk = float(np.average(
            [item["risk_score"] for item in matching],
            weights=[max(item["historical_violations"], 1) for item in matching],
        )) if matching else 0.0
        avg_confidence = float(np.mean([item["confidence_pct"] for item in matching])) if matching else 0.0
        top_hotspots = sorted(matching, key=lambda item: item["risk_score"], reverse=True)[:5]

        all_zone_slots.append({
            "slot_key": slot["key"],
            "time_slot": slot["label"],
            "hours": slot["display"],
            "expected_violations": round(expected_total, 1),
            "historical_violations": int(historical_total),
            "risk_score": round(avg_risk, 1),
            "risk_level": _risk_level(avg_risk),
            "confidence_pct": round(avg_confidence, 1),
            "top_hotspots": top_hotspots,
        })

    return {"all_zones": all_zone_slots, "zones": zone_slots}


def _build_alerts(
    trend_result: dict[str, Any],
    next_day_rows: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    next_day_map = {row["zone_id"]: row for row in next_day_rows}
    alerts = []

    for trend in trend_result.get("trends", []):
        next_day = next_day_map.get(trend["zone_id"], {})
        impact_jump = trend.get("impact_delta", 0.0)
        change_pct = trend.get("change_pct", 0.0)
        reasons = []

        if trend["trend_direction"] == "Increasing" and (change_pct >= 20 or impact_jump >= 10):
            reasons.append(
                f"Parking Impact Index increased {change_pct:+.1f}% "
                f"({trend['previous_impact_score']} -> {trend['current_impact_score']})"
            )
        if next_day.get("risk_level") == "High":
            reasons.append(
                f"Next-day hotspot risk is High at {next_day.get('risk_score', 0):.1f}/100 "
                f"with {next_day.get('confidence_pct', 0):.1f}% confidence"
            )
        if trend.get("predicted_growth", 0.0) >= 15:
            reasons.append(f"Forecasted daily violations are up {trend['predicted_growth']:+.1f}%")

        if not reasons:
            continue

        severity = "critical" if change_pct >= 35 or next_day.get("risk_score", 0) >= 78 else "warning"
        alerts.append({
            "zone_id": trend["zone_id"],
            "zone_name": trend["zone_name"],
            "severity": severity,
            "reasons": reasons,
            "impact_change_pct": round(change_pct, 1),
            "impact_delta": round(impact_jump, 1),
            "current_impact_score": trend["current_impact_score"],
            "previous_impact_score": trend["previous_impact_score"],
            "next_day_risk": next_day.get("risk_level", "Low"),
            "confidence_pct": next_day.get("confidence_pct", 0.0),
            "station": trend.get("station", "N/A"),
        })

    order = {"critical": 0, "warning": 1, "info": 2}
    alerts.sort(key=lambda item: (order.get(item["severity"], 3), -item["impact_change_pct"]))
    return alerts[:12]


def compute_predictive_intelligence(
    df: pd.DataFrame,
    hotspots: list[dict[str, Any]],
    congestion_scores: list[dict[str, Any]],
    prediction_result: dict[str, Any],
) -> dict[str, Any]:
    """Precompute all hackathon predictive features for fast API responses."""
    if df.empty or not hotspots:
        return {
            "next_day": [],
            "time_slots": {"all_zones": [], "zones": {}},
            "trends": {"summary": {"increasing": 0, "decreasing": 0, "stable": 0, "avg_change_pct": 0}, "trends": []},
            "alerts": [],
            "meta": {},
        }

    max_date = df["created_datetime"].max()
    current_start = max_date - pd.Timedelta(days=30)
    previous_start = current_start - pd.Timedelta(days=30)

    current_scores = _period_impact_scores(df, hotspots, current_start, max_date + pd.Timedelta(seconds=1))
    previous_scores = _period_impact_scores(df, hotspots, previous_start, current_start)
    trends = _build_trends(hotspots, congestion_scores, current_scores, previous_scores, prediction_result)
    next_day = _build_next_day(hotspots, congestion_scores, prediction_result, trends)
    time_slots = _build_time_slots(df, hotspots, prediction_result, next_day)
    alerts = _build_alerts(trends, next_day)

    print(
        "[Intelligence] Built next-day risk, time-slot forecasts, "
        f"{len(trends['trends'])} trend rows, and {len(alerts)} alerts"
    )
    return {
        "next_day": next_day,
        "time_slots": time_slots,
        "trends": trends,
        "alerts": alerts,
        "meta": {
            "current_period_start": str(current_start.date()),
            "current_period_end": str(max_date.date()),
            "previous_period_start": str(previous_start.date()),
            "previous_period_end": str((current_start - pd.Timedelta(days=1)).date()),
        },
    }


def get_time_slot_forecast(intelligence: dict[str, Any], zone_id: int | None = None) -> dict[str, Any]:
    time_slots = intelligence.get("time_slots", {})
    if zone_id is None:
        return {
            "zone_id": None,
            "zone_name": "All Zones",
            "time_slots": time_slots.get("all_zones", []),
        }

    zones = time_slots.get("zones", {})
    zone_rows = zones.get(zone_id) or zones.get(str(zone_id)) or []
    zone_name = f"Zone {zone_id}"
    for row in intelligence.get("next_day", []):
        if row["zone_id"] == zone_id:
            zone_name = row["zone_name"]
            break

    return {
        "zone_id": zone_id,
        "zone_name": zone_name,
        "time_slots": zone_rows,
    }


def simulate_enforcement_impact(
    hotspots: list[dict[str, Any]],
    congestion_scores: list[dict[str, Any]],
    zone_id: int,
    officers: int,
) -> dict[str, Any]:
    hotspot = next((item for item in hotspots if item["cluster_id"] == zone_id), None)
    congestion = next((item for item in congestion_scores if item["cluster_id"] == zone_id), None)

    if not hotspot:
        return {"error": "Zone not found"}

    current_violations = int(hotspot["total_violations"])
    severity = float(hotspot["severity_score"])
    impact_index = float(congestion.get("congestion_impact_score", 50.0)) if congestion else 50.0

    cumulative_reduction = 0.0
    for index in range(officers):
        cumulative_reduction += max(2.0, 8.0 - index * 1.2)
    cumulative_reduction = min(cumulative_reduction, 55.0)

    after_violations = round(current_violations * (1 - cumulative_reduction / 100.0))
    prevented = current_violations - after_violations
    after_impact = round(max(5.0, impact_index * (1 - cumulative_reduction * 0.6 / 100.0)), 1)
    after_severity = round(max(5.0, severity * (1 - cumulative_reduction * 0.5 / 100.0)), 1)

    return {
        "zone_id": zone_id,
        "zone_name": hotspot.get("top_junction", f"Zone {zone_id}"),
        "officers_deployed": officers,
        "before": {
            "violations": current_violations,
            "severity": round(severity, 1),
            "parking_impact_index": round(impact_index, 1),
            "cis": round(impact_index, 1),
            "risk_level": _risk_level(impact_index),
        },
        "after": {
            "violations": after_violations,
            "severity": after_severity,
            "parking_impact_index": after_impact,
            "cis": after_impact,
            "risk_level": _risk_level(after_impact),
        },
        "impact": {
            "violations_prevented": prevented,
            "reduction_pct": round(cumulative_reduction, 1),
            "impact_score_reduction": round(impact_index - after_impact, 1),
            "cis_reduction": round(impact_index - after_impact, 1),
        },
    }
