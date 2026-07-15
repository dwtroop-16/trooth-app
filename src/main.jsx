import React from "react";
import { createRoot } from "react-dom/client";

// Install the window.storage shim BEFORE the app loads so persistence works.
import "./storage-shim.js";
import "./styles.css";

import App from "./App.jsx";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
