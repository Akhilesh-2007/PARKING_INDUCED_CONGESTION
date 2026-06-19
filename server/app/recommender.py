"""
ParkVision AI - Enforcement Recommender
Generates prioritized enforcement actions based on hotspot severity,
congestion impact, and prediction trends.
"""


def generate_recommendations(
    hotspots: list[dict],
    congestion_scores: list[dict],
    prediction_result: dict,
) -> list[dict]:
    """
    Combine hotspot severity, congestion impact, and predicted growth
    to generate prioritized enforcement recommendations.

    Priority Formula:
      priority_score = 0.35*severity + 0.30*congestion_impact + 0.20*predicted_growth + 0.15*recency

    Returns list of enforcement recommendation dicts.
    """
    # Build lookup maps
    congestion_map = {c["cluster_id"]: c for c in congestion_scores}
    zone_summary_map = {}
    for zs in prediction_result.get("zone_summaries", []):
        zone_summary_map[zs["zone_id"]] = zs

    # Action templates based on dominant violation
    action_templates = {
        "NO PARKING": {
            "action": "Deploy dedicated towing unit and install digital No-Parking signage",
            "equipment": ["Tow trucks", "LED signage", "Challan devices"],
        },
        "WRONG PARKING": {
            "action": "Install physical barriers and paint clear parking demarcation lines",
            "equipment": ["Bollards", "Road paint", "Warning signs"],
        },
        "PARKING IN A MAIN ROAD": {
            "action": "Deploy traffic marshals during peak hours and enforce strict towing",
            "equipment": ["Traffic cones", "Tow trucks", "Body cameras"],
        },
        "PARKING NEAR ROAD CROSSING": {
            "action": "Install CCTV-based automated challan system at the crossing",
            "equipment": ["ANPR cameras", "Network infrastructure", "Warning boards"],
        },
        "PARKING NEAR BUS STOP": {
            "action": "Physical rail barriers around bus stops and targeted patrol sweeps",
            "equipment": ["Steel barriers", "Bus stop redesign", "Challan devices"],
        },
        "PARKING ON FOOTPATH": {
            "action": "Install retractable bollards on footpath edges and fine repeat offenders",
            "equipment": ["Retractable bollards", "CCTV cameras", "Penalty notices"],
        },
    }

    default_action = {
        "action": "Increase patrol frequency and issue warnings before escalating to fines",
        "equipment": ["Patrol vehicles", "Challan books", "Warning notices"],
    }

    recommendations = []

    for hs in hotspots:
        cid = hs["cluster_id"]
        cong = congestion_map.get(cid, {})
        pred = zone_summary_map.get(cid, {})

        severity = hs["severity_score"]
        congestion_impact = cong.get("congestion_impact_score", 50)
        predicted_growth = max(0, pred.get("growth_pct", 0))  # only penalize growth
        recency = hs.get("recency_score", 0.5) * 100

        # Composite priority score (0-100)
        priority_score = (
            0.35 * severity +
            0.30 * congestion_impact +
            0.20 * min(predicted_growth, 100) +
            0.15 * recency
        )
        priority_score = min(round(priority_score, 2), 100)

        # Priority label
        if priority_score >= 75:
            priority = "CRITICAL"
        elif priority_score >= 55:
            priority = "HIGH"
        elif priority_score >= 35:
            priority = "MEDIUM"
        else:
            priority = "LOW"

        # Get action template
        template = action_templates.get(hs["dominant_violation"], default_action)

        # Officers needed (scale by violation count)
        officers = max(2, min(12, hs["total_violations"] // 300 + 2))

        # Patrol schedule based on peak hour
        ph = hs["peak_hour"]
        if 7 <= ph <= 10:
            schedule = "06:00 - 12:00 (Morning Peak)"
        elif 11 <= ph <= 14:
            schedule = "10:00 - 16:00 (Midday)"
        elif 15 <= ph <= 19:
            schedule = "15:00 - 21:00 (Evening Peak)"
        else:
            schedule = "07:00 - 19:00 (Full Day)"

        # Estimated impact
        est_reduction = round(min(40, priority_score * 0.4), 1)

        reason_parts = []
        reason_parts.append(
            f"{hs['total_violations']} violations recorded "
            f"({hs['monthly_trend_pct']:+.1f}% monthly trend)."
        )
        reason_parts.append(
            f"Dominant violation: {hs['dominant_violation']}. "
            f"Primary offender: {hs['dominant_vehicle']}."
        )
        if congestion_impact > 60:
            reason_parts.append(
                f"High congestion impact score ({congestion_impact:.1f}/100)."
            )
        if predicted_growth > 10:
            reason_parts.append(
                f"Predicted {predicted_growth:.1f}% increase in violations next week."
            )

        recommendations.append({
            "rank": 0,  # set below
            "zone_name": hs.get("top_junction", f"Cluster {cid}"),
            "cluster_id": cid,
            "priority": priority,
            "priority_score": priority_score,
            "recommended_action": template["action"],
            "equipment_needed": template["equipment"],
            "reason": " ".join(reason_parts),
            "estimated_impact": f"{est_reduction}% reduction in violations",
            "patrol_schedule": schedule,
            "assigned_station": hs.get("top_police_station", "Unassigned"),
            "officers_needed": officers,
            "centroid_lat": hs["centroid_lat"],
            "centroid_lng": hs["centroid_lng"],
            "severity_score": severity,
            "congestion_impact_score": round(congestion_impact, 2),
            "predicted_growth_pct": round(predicted_growth, 1),
        })

    # Sort by priority score
    recommendations.sort(key=lambda r: r["priority_score"], reverse=True)
    for i, r in enumerate(recommendations):
        r["rank"] = i + 1

    print(f"[Recommender] Generated {len(recommendations)} enforcement recommendations")
    return recommendations
