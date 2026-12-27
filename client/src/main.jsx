/**
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: LicenseRef-Proprietary
 */

import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { stripReloadParam } from "./utils/reloadUi.js";
import "./fonts.css";
import "./literata.css";
import "./styles.css";
import "./webPolish.css";
import "./graphView.css";

stripReloadParam();

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
