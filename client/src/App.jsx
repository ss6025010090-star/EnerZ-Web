
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

import Dashboard from "./pages/Dashboard";
import FirstFloor from "./pages/FirstFloor";
import SecondFloor from "./pages/SecondFloor";
import AIForecasting from "./pages/AIForecasting";
import Login from "./pages/Login";
import ActionPlans from "./pages/ActionPlans";

import ProtectedRoute from "./components/ProtectedRoute";
import DashboardLayout from "./layouts/DashboardLayout";

function App() {
  return (
    <BrowserRouter>
      <Routes>

        <Route path="/login" element={<Login />} />

        <Route
          element={
            <ProtectedRoute>
              <DashboardLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/" element={<Dashboard />} />
          <Route path="/first-floor" element={<FirstFloor />} />
          <Route path="/second-floor" element={<SecondFloor />} />
          <Route path="/ai-forecasting" element={<AIForecasting />} />
          <Route path="/action-plans" element={<ActionPlans />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />

      </Routes>
    </BrowserRouter>
  );
}

export default App;
