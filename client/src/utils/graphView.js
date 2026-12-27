/**
 * graphView — Zoom und Verschieben des Graph-Felds (reine Funktionen, testbar).
 *
 * Ansicht = { z, x, y }: Zoomfaktor und Verschiebung in Bildschirm-Pixeln.
 * Bildpunkt = Ursprung + (x, y) + z · Inhaltspunkt; Ursprung ist der
 * transform-origin des Inhalts (hier: linke obere Ecke).
 *
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: LicenseRef-Proprietary
 */

export const GRAPH_ZOOM_MIN = 0.5;
export const GRAPH_ZOOM_MAX = 3;
/** Ein Klick auf − / + ändert den Zoom um diesen Faktor. */
export const GRAPH_ZOOM_STEP = 1.25;

export const GRAPH_VIEW_FIT = Object.freeze({ z: 1, x: 0, y: 0 });

/** @param {number} z */
export function clampZoom(z) {
  const n = Number(z);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.min(GRAPH_ZOOM_MAX, Math.max(GRAPH_ZOOM_MIN, n));
}

/**
 * Zoomen, ohne dass der Punkt unter dem Mauszeiger (oder die Mitte) wandert.
 *
 * @param {{z:number,x:number,y:number}} view
 * @param {number} factor  > 1 vergrößert, < 1 verkleinert
 * @param {{dx:number, dy:number}} [at] Punkt relativ zum Ursprung (Bildschirm-px); fehlt = Ursprung
 */
export function zoomAt(view, factor, at = { dx: 0, dy: 0 }) {
  const z = clampZoom(view.z * factor);
  if (z === view.z) return view;
  const k = z / view.z;
  const dx = Number(at?.dx) || 0;
  const dy = Number(at?.dy) || 0;
  return {
    z,
    x: dx - k * (dx - view.x),
    y: dy - k * (dy - view.y),
  };
}

/** Verschieben um (dx, dy) Bildschirm-Pixel. */
export function panBy(view, dx, dy) {
  return { z: view.z, x: view.x + (Number(dx) || 0), y: view.y + (Number(dy) || 0) };
}

/**
 * Mausrad / Trackpad → Zoomfaktor. Trackpad-Pinch liefert kleine deltaY mit
 * ctrlKey; ein Mausrad große Sprünge. Beides wird auf sanfte Faktoren begrenzt.
 * @param {number} deltaY
 * @param {number} [deltaMode] 0 = Pixel, 1 = Zeilen, 2 = Seiten
 */
export function wheelFactor(deltaY, deltaMode = 0) {
  const px = Number(deltaY) * (deltaMode === 1 ? 16 : deltaMode === 2 ? 400 : 1);
  if (!Number.isFinite(px) || px === 0) return 1;
  const capped = Math.max(-120, Math.min(120, px));
  return Math.exp(-capped * 0.0025);
}

/** Anzeige „100 %“ für den Zoomknopf. */
export function zoomPercent(z) {
  return `${Math.round(clampZoom(z) * 100)} %`;
}
