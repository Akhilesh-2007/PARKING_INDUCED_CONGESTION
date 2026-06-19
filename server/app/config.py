"""
ParkVision AI - Configuration
"""
import os
from pathlib import Path

# Paths
BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR.parent  # GRIDLOCK root
CSV_PATH = DATA_DIR / "jan to may police violation_anonymized791b166.csv"

# DBSCAN Parameters
DBSCAN_EPS_KM = 0.3           # 300 meters
DBSCAN_MIN_SAMPLES = 15       # Minimum violations to form a cluster

# Feature Engineering
EARTH_RADIUS_KM = 6371.0

# Random Forest
RF_N_ESTIMATORS = 100
RF_RANDOM_STATE = 42

# Server
HOST = os.getenv("HOST", "0.0.0.0")
PORT = int(os.getenv("PORT", 8000))
CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5174",
]
