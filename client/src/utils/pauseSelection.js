/**
 * Textauswahl ruht, solange der Zeiger gedrückt ist. Safari markiert beim
 * Ziehen sonst den Text, über den der Zeiger fährt (CSS: sourcePane.css).
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: LicenseRef-Proprietary
 */
export function pauseSelection(...classes) {
  const root = document.documentElement;
  const names = ["is-dragging", ...classes];
  root.classList.add(...names);
  const end = () => {
    root.classList.remove(...names);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
  };
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}
