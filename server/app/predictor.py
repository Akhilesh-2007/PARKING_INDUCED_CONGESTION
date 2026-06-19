"""
ParkVision AI - Future Hotspot Predictor
Uses Random Forest to predict violation counts per zone for the next 7 days.
"""
import pandas as pd
import numpy as np
from sklearn.ensemble import RandomForestRegressor
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_absolute_error, r2_score
from app.config import RF_N_ESTIMATORS, RF_RANDOM_STATE


def _build_zone_features(df: pd.DataFrame, hotspots: list[dict]) -> pd.DataFrame:
    """
    Build zone-level daily aggregated features for training.
    Each row = (zone_id, date) with features + target (violation_count).
    """
    records = []

    for hs in hotspots:
        clat, clng = hs["centroid_lat"], hs["centroid_lng"]
        radius_deg = (hs.get("radius_meters", 300) / 111_000) * 1.2

        mask = (
            (df["latitude"].between(clat - radius_deg, clat + radius_deg)) &
            (df["longitude"].between(clng - radius_deg, clng + radius_deg))
        )
        zone_df = df[mask].copy()
        if zone_df.empty:
            continue

        # Daily aggregation
        daily = zone_df.groupby("date").agg(
            violation_count=("id", "count"),
            avg_hour=("hour", "mean"),
            unique_vehicles=("vehicle_type", "nunique"),
            unique_violations=("primary_violation", "nunique"),
            peak_violations=("hour", lambda x: ((x >= 8) & (x <= 10) | (x >= 17) & (x <= 19)).sum()),
        ).reset_index()

        daily["zone_id"] = hs["cluster_id"]
        daily["zone_severity"] = hs["severity_score"]
        daily["date"] = pd.to_datetime(daily["date"])
        daily["day_of_week"] = daily["date"].dt.dayofweek
        daily["month"] = daily["date"].dt.month
        daily["is_weekend"] = daily["day_of_week"].isin([5, 6]).astype(int)
        daily["day_of_month"] = daily["date"].dt.day

        # Rolling features
        daily = daily.sort_values("date")
        daily["rolling_7d_avg"] = daily["violation_count"].rolling(7, min_periods=1).mean()
        daily["rolling_14d_avg"] = daily["violation_count"].rolling(14, min_periods=1).mean()
        daily["lag_1d"] = daily["violation_count"].shift(1).fillna(0)
        daily["lag_7d"] = daily["violation_count"].shift(7).fillna(0)

        records.append(daily)

    if not records:
        return pd.DataFrame()

    return pd.concat(records, ignore_index=True)


def train_and_predict(df: pd.DataFrame, hotspots: list[dict]) -> dict:
    """
    Train a Random Forest model on historical data and predict next 7 days.

    Returns:
      {
        "model_metrics": { "mae", "r2", "train_samples", "test_samples" },
        "predictions": [
          { "zone_id", "zone_name", "day", "predicted_violations",
            "confidence", "risk_level" }
        ],
        "zone_summaries": [
          { "zone_id", "zone_name", "current_avg", "predicted_avg",
            "growth_pct", "risk_level" }
        ]
      }
    """
    features_df = _build_zone_features(df, hotspots)
    if features_df.empty:
        return {"model_metrics": {}, "predictions": [], "zone_summaries": []}

    feature_cols = [
        "day_of_week", "month", "is_weekend", "day_of_month",
        "zone_severity", "unique_vehicles", "unique_violations",
        "peak_violations", "rolling_7d_avg", "rolling_14d_avg",
        "lag_1d", "lag_7d",
    ]

    X = features_df[feature_cols].fillna(0)
    y = features_df["violation_count"]

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=RF_RANDOM_STATE
    )

    model = RandomForestRegressor(
        n_estimators=RF_N_ESTIMATORS,
        random_state=RF_RANDOM_STATE,
        max_depth=12,
        min_samples_leaf=5,
        n_jobs=-1,
    )
    model.fit(X_train, y_train)

    y_pred = model.predict(X_test)
    mae = mean_absolute_error(y_test, y_pred)
    r2 = r2_score(y_test, y_pred)

    metrics = {
        "mae": round(mae, 2),
        "r2": round(r2, 4),
        "train_samples": len(X_train),
        "test_samples": len(X_test),
    }
    print(f"[Predictor] RF trained - MAE: {mae:.2f}, R2: {r2:.4f}")

    # Generate 7-day predictions per zone
    zone_map = {h["cluster_id"]: h for h in hotspots}
    last_date = features_df["date"].max()
    predictions = []
    zone_summaries = []

    for zone_id, zone_data in features_df.groupby("zone_id"):
        hs = zone_map.get(zone_id, {})
        zone_data = zone_data.sort_values("date")
        last_row = zone_data.iloc[-1]

        current_avg = zone_data["violation_count"].tail(7).mean()
        zone_preds = []

        for day_offset in range(1, 8):
            future_date = last_date + pd.Timedelta(days=day_offset)
            dow = future_date.dayofweek
            mon = future_date.month
            is_we = 1 if dow in [5, 6] else 0
            dom = future_date.day

            row_features = {
                "day_of_week": dow,
                "month": mon,
                "is_weekend": is_we,
                "day_of_month": dom,
                "zone_severity": hs.get("severity_score", 50),
                "unique_vehicles": last_row.get("unique_vehicles", 3),
                "unique_violations": last_row.get("unique_violations", 2),
                "peak_violations": last_row.get("peak_violations", 10),
                "rolling_7d_avg": current_avg,
                "rolling_14d_avg": zone_data["violation_count"].tail(14).mean(),
                "lag_1d": zone_preds[-1]["predicted_violations"] if zone_preds else last_row.get("violation_count", 0),
                "lag_7d": last_row.get("violation_count", 0),
            }

            X_future = pd.DataFrame([row_features])[feature_cols]
            pred_val = max(0, float(model.predict(X_future)[0]))

            # Confidence from tree variance
            tree_input = X_future.to_numpy()
            tree_preds = np.array([t.predict(tree_input)[0] for t in model.estimators_])
            std = tree_preds.std()
            confidence = max(0, min(100, 100 - (std / (pred_val + 1)) * 100))

            risk = (
                "Critical" if pred_val > current_avg * 1.3
                else "High" if pred_val > current_avg * 1.1
                else "Medium" if pred_val > current_avg * 0.8
                else "Low"
            )

            pred_entry = {
                "zone_id": int(zone_id),
                "zone_name": hs.get("top_junction", f"Zone {zone_id}"),
                "date": future_date.strftime("%Y-%m-%d"),
                "day_label": f"Day {day_offset}",
                "predicted_violations": round(pred_val, 1),
                "upper_bound": round(pred_val + 1.96 * std, 1),
                "lower_bound": round(max(0, pred_val - 1.96 * std), 1),
                "confidence": round(confidence, 1),
                "risk_level": risk,
            }
            zone_preds.append(pred_entry)
            predictions.append(pred_entry)

        # Zone summary
        pred_avg = np.mean([p["predicted_violations"] for p in zone_preds])
        growth = ((pred_avg - current_avg) / current_avg * 100) if current_avg > 0 else 0

        zone_summaries.append({
            "zone_id": int(zone_id),
            "zone_name": hs.get("top_junction", f"Zone {zone_id}"),
            "current_daily_avg": round(current_avg, 1),
            "predicted_daily_avg": round(pred_avg, 1),
            "growth_pct": round(growth, 1),
            "risk_level": (
                "Critical" if growth > 20
                else "High" if growth > 10
                else "Medium" if growth > -5
                else "Low"
            ),
            "centroid_lat": hs.get("centroid_lat"),
            "centroid_lng": hs.get("centroid_lng"),
        })

    zone_summaries.sort(key=lambda z: z["predicted_daily_avg"], reverse=True)

    return {
        "model_metrics": metrics,
        "predictions": predictions,
        "zone_summaries": zone_summaries,
    }
