# 🚦 ParkVision AI
**ParkVision AI** is an AI-powered spatial analytics and predictive intelligence platform designed to analyze parking violations, detect high-impact hotspots, calculate traffic congestion scores, and optimize enforcement patrol routes. 
By leveraging machine learning pipelines (DBSCAN clustering + Random Forest regression), it transforms raw traffic violation logs into actionable insights to reduce parking-induced congestion.
---
## 🌟 Key Features

*   **⚡ Automated ML Pipeline**: Runs on startup to process raw violation datasets, cluster spatial hotspots, and train predictive forecasting models.
*   **📍 Spatial Hotspot Detection**: Utilizes the **DBSCAN algorithm** to identify high-density violation coordinates and determine cluster centroids.
*   **📊 Congestion Impact Scoring**: Computes composite severity indexes for each zone based on violation density, peak traffic times, and vehicle types.
*   **🔮 Predictive Forecasting**: Implements a **Random Forest regression model** to predict future violation probabilities over a 7-day window.
*   **👮 Enforcement Simulator**: Allows users to simulate the deployment of traffic officers to specific zones and dynamically estimate the reduction in congestion.
*   **🗺️ Interactive GIS Maps**: Built with React-Leaflet to visualize violations using Heatmaps and marker clusters.

---

## 🛠️ Architecture

```mermaid
graph TD
    Data[Raw Violation CSV] -->|Load & Clean| Loader[Data Loader]
    Loader -->|DBSCAN Clustering| Hotspots[Hotspot Detector]
    Hotspots -->|Density & Peak Analysis| Scorer[Congestion Scorer]
    Loader & Hotspots -->|Time & Space Features| ML[Random Forest Predictor]
    Scorer & ML -->|Rule Engine| Recs[Enforcement Recommendations]
    Recs -->|FastAPI Endpoints| API[REST API Layer]
    API -->|Fetch API| UI[React / Vite Frontend]
    UI -->|Render| Map[Leaflet Maps & Recharts Dashboard]
```

---

## 📂 Project Structure

```text
├── client/                 # React & Vite Frontend
│   ├── src/
│   │   ├── components/     # Reusable UI Cards, Sidebar, Map layers
│   │   ├── pages/          # Dashboard, Analytics, Enforcement, Predictions
│   │   ├── services/       # API integration
│   │   └── data/           # Mock data fallback
│   ├── package.json
│   └── vite.config.js
│
├── server/                 # FastAPI & Python Backend
│   ├── app/
│   │   ├── analytics.py    # Time-series distributions & stats
│   │   ├── config.py       # CORS & Port configs
│   │   ├── data_loader.py  # Pandas CSV parsing & cleaning
│   │   ├── hotspot_detector.py # DBSCAN clustering
│   │   ├── main.py         # FastAPI App & routing
│   │   ├── predictor.py    # Random Forest regression model
│   │   └── recommender.py  # Priority enforcement logic
│   ├── run.py              # Server Entrypoint
│   └── requirements.txt    # Python dependencies
```

---

## 🚀 Getting Started

### 1. Prerequisites
Ensure you have the following installed on your machine:
*   [Node.js](https://nodejs.org/) (v18+)
*   [Python](https://www.python.org/) (v3.9 - v3.13)
*   [Git](https://git-scm.com/)

---

### 2. Backend Setup
1. Open your terminal and navigate to the `server` directory:
   ```bash
   cd server
   ```
2. Create and activate a virtual environment:
   ```bash
   # On Windows (PowerShell)
   python -m venv venv
   .\venv\Scripts\activate

   # On Unix / macOS
   python3 -m venv venv
   source venv/bin/activate
   ```
3. Install the required Python packages:
   ```bash
   pip install -r requirements.txt
   ```
4. Start the server:
   ```bash
   python run.py
   ```
   *The server will run on `http://127.0.0.1:8000` by default.*

---

### 3. Frontend Setup
1. In a new terminal window, navigate to the `client` directory:
   ```bash
   cd client
   ```
2. Install the Node packages:
   ```bash
   npm install
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```
   *The React app will be accessible at `http://localhost:5173`.*

---

## 📡 API Reference Overview

The backend automatically documents itself using Swagger UI. Once the server is running, visit `http://127.0.0.1:8000/docs` to interact with the endpoints:

*   `GET /api/health` - Check backend pipeline status.
*   `GET /api/dashboard/summary` - Aggregate metrics for analytics counters.
*   `GET /api/hotspots` - List spatial coordinate clusters from DBSCAN.
*   `GET /api/predictions` - 7-day machine learning forecasting.
*   `GET /api/enforcement` - Recommended officer deployment strategies.
*   `GET /api/enforcement/simulate` - Live simulator for police patrol impact.
```
