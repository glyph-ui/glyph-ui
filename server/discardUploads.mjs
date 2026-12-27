/**
 * Copyright (c) 2026 Alexander Hubert
 * SPDX-License-Identifier: LicenseRef-Proprietary
 */
import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Löscht Anhänge, sobald ein °_Agent-Turn fertig ist.
 *
 * Bilder und Textdateien stecken dann schon im Prompt; Folgefragen schicken
 * nur den Textverlauf mit. Die Datei auf der Platte wird nicht mehr gebraucht.
 * Nur reguläre Dateien direkt im Upload-Ordner — nie etwas anderes.
 *
 * @param {string} uploadDir
 * @param {Array<{ path?: string }>} attachments
 * @returns {Promise<number>} Anzahl gelöschter Dateien
 */
export async function discardUploads(uploadDir, attachments = []) {
  const root = path.resolve(uploadDir);
  let removed = 0;
  for (const att of Array.isArray(attachments) ? attachments : []) {
    const p = path.resolve(String(att?.path || ""));
    if (!att?.path || path.dirname(p) !== root) continue;
    try {
      const st = await fs.lstat(p);
      if (!st.isFile()) continue;
      await fs.unlink(p);
      removed += 1;
    } catch {
      /* schon weg — egal */
    }
  }
  return removed;
}
