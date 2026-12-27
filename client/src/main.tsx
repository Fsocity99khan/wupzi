import { StrictMode, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import "./index.css";
import Customer from "./pages/Customer";

// Customers load only the upload page; dashboards are fetched on demand.
const Auth = lazy(() => import("./pages/Auth"));
const Owner = lazy(() => import("./pages/Owner"));
const Admin = lazy(() => import("./pages/Admin"));

// The home page arrives already rendered, so load its code first to avoid flashing "Loading…" over it.
const loadLanding = () => import("./pages/Landing");
const Landing = location.pathname === "/" ? (await loadLanding()).default : lazy(loadLanding);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Suspense fallback={<p className="p-8 text-center">Loading…</p>}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/s/:slug" element={<Customer />} />
          <Route path="/login" element={<Auth mode="login" />} />
          <Route path="/register" element={<Auth mode="register" />} />
          <Route path="/forgot-password" element={<Auth mode="forgot" />} />
          <Route path="/reset-password" element={<Auth mode="reset" />} />
          <Route path="/admin/*" element={<Admin />} />
          <Route path="/app/*" element={<Owner />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  </StrictMode>,
);
