/**
 * Kontextbalken auf glyph-ui.com: Gesprächslänge und tatsächliche Kosten
 * in Klartext, ohne „LVL“ und ohne Kürzel.
 *
 * Kosten kommen von OpenRouter (`usage.cost`, US-Dollar, je Aufruf der
 * abgerechnete Betrag) und werden mit festem Kurs in Euro angezeigt.
 * Bei Centbeträgen ist die Kursabweichung vernachlässigbar.
 *
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: LicenseRef-Proprietary
 */
import { formatTokenCount } from "./contextMeter.js";

/** Fester Umrechnungskurs US-Dollar → Euro (Stand Dez. 2026, grob). */
export const USD_TO_EUR = 0.86;

/**
 * @param {number} usd
 * @returns {string} z. B. „0,4 ct“, „12 ct“, „1,23 €“
 */
export function formatEuroCost(usd) {
  const raw = Number(usd);
  const eur = Number.isFinite(raw) && raw > 0 ? raw * USD_TO_EUR : 0;
  const cents = eur * 100;
  const de = (n, digits) =>
    n.toLocaleString("de-DE", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  if (cents >= 100) return `${de(eur, 2)} €`;
  if (cents >= 10) return `${de(Math.round(cents), 0)} ct`;
  if (cents > 0 && cents < 0.1) return "< 0,1 ct";
  return `${de(cents, 1)} ct`;
}

/**
 * @param {{ used: number, window: number, costUsd?: number, estimated?: boolean }} o
 */
export function webMeterLabel(o) {
  const win = Number(o?.window);
  const used = Number(o?.used);
  const u = Number.isFinite(used) && used > 0 ? used : 0;
  const approx = o?.estimated && u > 0 ? "~" : "";
  const size =
    Number.isFinite(win) && win > 0
      ? `${approx}${formatTokenCount(u)} / ${formatTokenCount(win)} Tokens`
      : `${approx}${formatTokenCount(u)} Tokens`;
  return `${size} · ${formatEuroCost(o?.costUsd)}`;
}

/**
 * @param {{ used: number, window: number, costUsd?: number, softCapPercent?: number }} o
 */
export function webMeterHint(o) {
  const win = Number(o?.window);
  const used = Number(o?.used) > 0 ? Number(o.used) : 0;
  const cap = Number(o?.softCapPercent) || 80;
  const pct = win > 0 ? Math.round((used / win) * 100) : 0;
  return (
    `Gesprächslänge: ${formatTokenCount(used)} von ${formatTokenCount(win)} Tokens (${pct} %). ` +
    `Kosten dieses Gesprächs bisher: ${formatEuroCost(o?.costUsd)}. ` +
    `Ab ${cap} % lieber neu beginnen: lange Gespräche werden langsamer und teurer.`
  );
}
