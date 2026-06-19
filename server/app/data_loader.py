"""
ParkVision AI - Data Loader
Loads and preprocesses the parking violation CSV dataset.
"""
import pandas as pd
import numpy as np
import json
import re
from app.config import CSV_PATH


def _parse_violation_types(raw: str) -> list[str]:
    """Parse the JSON-like violation_type field."""
    if pd.isna(raw) or raw == "NULL":
        return []
    try:
        return json.loads(raw)
    except (json.JSONDecodeError, TypeError):
        # Fallback: extract quoted strings
        return re.findall(r'"([^"]+)"', str(raw))


def load_dataset() -> pd.DataFrame:
    """
    Load the parking violation CSV and return a cleaned DataFrame.
    
    Derived columns added:
      - violation_list: parsed list of violation types
      - primary_violation: first violation type
      - hour, day_of_week, month, is_weekend: temporal features
    """
    print(f"[DataLoader] Loading dataset from {CSV_PATH} ...")

    df = pd.read_csv(
        CSV_PATH,
        usecols=[
            "id", "latitude", "longitude", "vehicle_type",
            "violation_type", "police_station", "junction_name",
            "created_datetime", "location", "vehicle_number"
        ],
        dtype={
            "id": str,
            "vehicle_type": str,
            "violation_type": str,
            "police_station": str,
            "junction_name": str,
            "location": str,
            "vehicle_number": str,
        },
        parse_dates=["created_datetime"],
    )

    print(f"[DataLoader] Raw rows: {len(df)}")

    # Drop rows with missing coordinates
    df = df.dropna(subset=["latitude", "longitude"])
    # Remove extreme outliers (outside Bengaluru bounding box roughly)
    df = df[
        (df["latitude"].between(12.7, 13.2)) &
        (df["longitude"].between(77.3, 77.9))
    ].copy()

    # Parse violation types
    df["violation_list"] = df["violation_type"].apply(_parse_violation_types)
    df["primary_violation"] = df["violation_list"].apply(
        lambda x: x[0] if x else "UNKNOWN"
    )

    # Fill missing text fields
    df["vehicle_type"] = df["vehicle_type"].fillna("UNKNOWN")
    df["police_station"] = df["police_station"].fillna("UNKNOWN")
    df["junction_name"] = df["junction_name"].fillna("No Junction")
    df["location"] = df["location"].fillna("UNKNOWN")
    df["vehicle_number"] = df["vehicle_number"].fillna("UNKNOWN")

    # Temporal features
    df["created_datetime"] = pd.to_datetime(df["created_datetime"], utc=True, errors="coerce")
    df = df.dropna(subset=["created_datetime"])
    df["hour"] = df["created_datetime"].dt.hour
    df["day_of_week"] = df["created_datetime"].dt.dayofweek  # 0=Mon
    df["month"] = df["created_datetime"].dt.month
    df["is_weekend"] = df["day_of_week"].isin([5, 6]).astype(int)
    df["date"] = df["created_datetime"].dt.date

    print(f"[DataLoader] Clean rows: {len(df)}")
    return df.reset_index(drop=True)
