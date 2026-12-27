/**
 * Nachladbare Bereiche (Graph, Handbuch, Plan). Nach einem Update fehlen einer
 * offenen Seite die alten Teile: früher stürzte dann alles ab. Jetzt erscheint
 * ein Hinweis, der Chat bleibt stehen.
 * Copyright (c) 2026 Alexander Hubert — All Rights Reserved
 */
import { hardReloadUi } from "../utils/reloadUi.js";
import "../updateNotice.css";

export function UpdateNotice({ onClose }) {
  return (
    <div className="update-notice" role="alertdialog" aria-labelledby="update-notice-title">
      <h2 id="update-notice-title">Bereich nicht geladen</h2>
      <p>
        Glyph wurde vermutlich gerade aktualisiert. Nach dem Neuladen lässt sich dieser
        Bereich wieder öffnen.
      </p>
      <div className="update-notice-actions">
        <button type="button" onClick={() => onClose?.()}>
          Später
        </button>
        <button type="button" className="is-main" onClick={() => hardReloadUi()}>
          Neu laden
        </button>
      </div>
    </div>
  );
}
