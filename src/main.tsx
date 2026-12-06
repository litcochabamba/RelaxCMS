import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { cachedTone } from "./theme/tones";

// Pinta el último tono usado antes de que respondan los datos del hotel.
document.documentElement.dataset.tone = cachedTone();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
