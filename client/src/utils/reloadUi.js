/**
 * Cache-bust in-place UI reload. Keeps the login session.
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: LicenseRef-Proprietary
 */

export function hardReloadUi(loc = globalThis.location) {
  const url = new URL(String(loc.href));
  url.searchParams.set("_r", String(Date.now()));
  loc.replace(url.toString());
}

/**
 * Nach dem Laden: `_r` aus der Adresszeile nehmen. Er wird nur für den einen
 * frischen Ladevorgang gebraucht; danach wirkt er wie Technik in der URL.
 * Ändert nur die Anzeige (replaceState), lädt nichts neu.
 */
export function stripReloadParam(loc = globalThis.location, hist = globalThis.history) {
  try {
    const url = new URL(String(loc.href));
    if (!url.searchParams.has("_r")) return false;
    url.searchParams.delete("_r");
    hist.replaceState(hist.state, "", `${url.pathname}${url.search}${url.hash}`);
    return true;
  } catch {
    return false;
  }
}
