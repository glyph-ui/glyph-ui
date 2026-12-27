/**
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: LicenseRef-Proprietary
 */

/**
 * Hinweis bei Verbindungsabriss — erst wenn er länger dauert.
 *
 * Kurze Abrisse heilt der Client selbst (Neuverbindung nach 1,5 s); das
 * Eingabefeld zeigt dann schon „Offline“. Ein roter Kasten bei jedem Abriss
 * war Lärm. Der Hinweis kommt erst nach `delayMs` und geht von selbst wieder.
 */

export const OFFLINE_NOTICE = "Verbindung unterbrochen – verbinde neu …";
export const OFFLINE_NOTICE_DELAY_MS = 10_000;

/**
 * @param {{
 *   show: (text: string) => void,
 *   hide: (text: string) => void,
 *   delayMs?: number,
 *   setTimer?: Function,
 *   clearTimer?: Function,
 * }} opts
 */
export function createOfflineNotice(opts) {
  const delayMs = opts.delayMs ?? OFFLINE_NOTICE_DELAY_MS;
  const setTimer = opts.setTimer ?? setTimeout;
  const clearTimer = opts.clearTimer ?? clearTimeout;
  let timer = null;
  let shown = false;

  return {
    /** Verbindung weg: Hinweis vormerken (mehrfacher Aufruf zählt einmal). */
    lost() {
      if (timer !== null || shown) return;
      timer = setTimer(() => {
        timer = null;
        shown = true;
        opts.show(OFFLINE_NOTICE);
      }, delayMs);
    },
    /** Verbindung wieder da: vorgemerkten Hinweis verwerfen bzw. ausblenden. */
    restored() {
      if (timer !== null) {
        clearTimer(timer);
        timer = null;
      }
      if (shown) {
        shown = false;
        opts.hide(OFFLINE_NOTICE);
      }
    },
    dispose() {
      if (timer !== null) clearTimer(timer);
      timer = null;
    },
  };
}
