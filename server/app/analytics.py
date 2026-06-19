"""
ParkVision AI - Analytics Engine
Pre-computes summary statistics and temporal/vehicle/violation distributions.
"""
import pandas as pd


def compute_analytics(df: pd.DataFrame) -> dict:
    """
    Returns comprehensive analytics dict used by multiple API endpoints.
    """
    total = len(df)

    # --- Temporal distributions ---
    hourly = (
        df.groupby("hour")["id"]
        .count()
        .reindex(range(24), fill_value=0)
        .reset_index()
    )
    hourly.columns = ["hour", "violations"]
    hourly["hour_label"] = hourly["hour"].apply(lambda h: f"{h:02d}:00")
    hourly_list = hourly.to_dict(orient="records")

    daily = (
        df.groupby("day_of_week")["id"]
        .count()
        .reindex(range(7), fill_value=0)
        .reset_index()
    )
    daily.columns = ["day_of_week", "violations"]
    day_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    daily["day_name"] = daily["day_of_week"].map(lambda d: day_names[d])
    daily_list = daily.to_dict(orient="records")

    monthly = (
        df.groupby("month")["id"]
        .count()
        .reset_index()
    )
    monthly.columns = ["month", "violations"]
    month_names = {1: "Jan", 2: "Feb", 3: "Mar", 4: "Apr", 5: "May",
                   6: "Jun", 7: "Jul", 8: "Aug", 9: "Sep", 10: "Oct",
                   11: "Nov", 12: "Dec"}
    monthly["month_name"] = monthly["month"].map(month_names)
    monthly_list = monthly.to_dict(orient="records")

    # --- Vehicle type distribution ---
    vehicle = (
        df["vehicle_type"]
        .value_counts()
        .head(10)
        .reset_index()
    )
    vehicle.columns = ["vehicle_type", "count"]
    vehicle["percentage"] = (vehicle["count"] / total * 100).round(1)
    vehicle_list = vehicle.to_dict(orient="records")

    # --- Violation type distribution ---
    violation = (
        df["primary_violation"]
        .value_counts()
        .head(10)
        .reset_index()
    )
    violation.columns = ["violation_type", "count"]
    violation["percentage"] = (violation["count"] / total * 100).round(1)
    violation_list = violation.to_dict(orient="records")

    # --- Police station breakdown ---
    station = (
        df["police_station"]
        .value_counts()
        .head(15)
        .reset_index()
    )
    station.columns = ["station_name", "violations"]
    station_list = station.to_dict(orient="records")

    # --- Peak analysis ---
    peak_hour = int(hourly.loc[hourly["violations"].idxmax(), "hour"])
    peak_day = daily.loc[daily["violations"].idxmax(), "day_name"]

    # --- Summary stats ---
    summary = {
        "total_violations": total,
        "date_range": {
            "start": str(df["created_datetime"].min().date()),
            "end": str(df["created_datetime"].max().date()),
        },
        "total_days": (df["date"].max() - df["date"].min()).days,
        "avg_daily_violations": round(total / max(1, (df["date"].max() - df["date"].min()).days), 1),
        "peak_hour": f"{peak_hour:02d}:00 - {(peak_hour+1) % 24:02d}:00",
        "peak_day": peak_day,
        "unique_junctions": int(df["junction_name"].nunique()),
        "unique_stations": int(df["police_station"].nunique()),
        "unique_vehicle_types": int(df["vehicle_type"].nunique()),
        "top_violation_type": df["primary_violation"].mode().iloc[0] if not df.empty else "N/A",
        "top_vehicle_type": df["vehicle_type"].mode().iloc[0] if not df.empty else "N/A",
    }

    # --- Heatmap data (lat, lng, weight) ---
    heatmap = df[["latitude", "longitude"]].copy()
    heatmap["weight"] = 1.0
    # Sample if too large for frontend performance
    if len(heatmap) > 10000:
        heatmap = heatmap.sample(10000, random_state=42)
    heatmap_list = heatmap.round(6).to_dict(orient="records")

    return {
        "summary": summary,
        "hourly": hourly_list,
        "daily": daily_list,
        "monthly": monthly_list,
        "vehicle_distribution": vehicle_list,
        "violation_distribution": violation_list,
        "station_breakdown": station_list,
        "heatmap_data": heatmap_list,
    }
