import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import App from "./App";
import Comparison from "./Comparison";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/comparison-with-friends" element={<Comparison />} />
        <Route path="/new" element={<Navigate to="/comparison-with-friends" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
