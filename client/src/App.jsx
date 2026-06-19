import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Sidebar from './components/layout/Sidebar';
import Dashboard from './pages/Dashboard';
import Hotspots from './pages/Hotspots';
import Analytics from './pages/Analytics';
import Predictions from './pages/Predictions';
import Enforcement from './pages/Enforcement';

export default function App() {
  return (
    <BrowserRouter>
      <div className="flex min-h-screen">
        <Sidebar />
        <main className="flex-1 ml-64 p-6">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/hotspots" element={<Hotspots />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/predictions" element={<Predictions />} />
            <Route path="/enforcement" element={<Enforcement />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
