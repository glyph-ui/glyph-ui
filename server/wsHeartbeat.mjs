/**
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: LicenseRef-Proprietary
 */

/**
 * Herzschlag für die Live-Verbindung.
 *
 * Über den Tunnel trennt der Proxy Verbindungen, auf denen eine Weile nichts
 * läuft. Ein Ping-Frame alle 30 s hält die Leitung offen. Antwortet ein Client
 * bis zum nächsten Schlag nicht (Tab eingeschlafen, Netz weg), wird die tote
 * Verbindung geschlossen, statt als Leiche in den Seats zu hängen.
 *
 * @param {{ on: Function, clients: Iterable<any> }} wss
 * @param {{ intervalMs?: number, setInterval?: Function, clearInterval?: Function }} [opts]
 * @returns {() => void} stop
 */
export function startWsHeartbeat(wss, opts = {}) {
  const intervalMs = opts.intervalMs ?? 30_000;
  const setIv = opts.setInterval ?? setInterval;
  const clearIv = opts.clearInterval ?? clearInterval;
  const alive = new WeakMap();

  wss.on("connection", (ws) => {
    alive.set(ws, true);
    ws.on("pong", () => alive.set(ws, true));
  });

  const beat = () => {
    for (const ws of wss.clients) {
      if (alive.get(ws) === false) {
        try {
          ws.terminate();
        } catch {
          /* schon weg */
        }
        continue;
      }
      alive.set(ws, false);
      try {
        ws.ping();
      } catch {
        /* Socket schließt gerade — nächster Schlag räumt auf */
      }
    }
  };

  const timer = setIv(beat, intervalMs);
  timer?.unref?.();
  const stop = () => clearIv(timer);
  wss.on("close", stop);
  return stop;
}
