import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { cachedTone } from "./theme/tones";
import { queryClient } from "./queryClient";
import { warmUp } from "./utils/warmUp";

// Pinta el último tono usado antes de que respondan los datos del hotel.
document.documentElement.dataset.tone = cachedTone();

// Empieza a bajar la página y los datos del hotel sin esperar a que React monte.
warmUp(queryClient);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
