/**
 * Vault-PDF als Seiten, nicht als iframe. +/− ändert die Seitengröße.
 */
import { useEffect, useRef, useState } from "react";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import workerSrc from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { pageDrawScale } from "../utils/pdfView.js";

GlobalWorkerOptions.workerSrc = workerSrc;

/**
 * PDF-Dokument sicher freigeben.
 *
 * pdf.js 6.x: `PDFDocumentProxy` hat `cleanup()`, nicht `destroy()`.
 * `destroy()` liegt auf `PDFDocumentLoadingTask`. Ohne diese Prüfung warf
 * `doc.destroy()` beim Schließen des Quellen-Fensters "is not a function"
 * und die ganze UI wurde weiß (Fehler 2026-10-30).
 */
function safeDestroyDoc(entry) {
  if (!entry) return;
  const { task, doc } = entry;
  try {
    if (task && typeof task.destroy === "function") {
      const r = task.destroy();
      if (r && typeof r.catch === "function") r.catch(() => {});
      return;
    }
    if (doc && typeof doc.destroy === "function") {
      const r = doc.destroy();
      if (r && typeof r.catch === "function") r.catch(() => {});
      return;
    }
    if (doc && typeof doc.cleanup === "function") {
      const r = doc.cleanup();
      if (r && typeof r.catch === "function") r.catch(() => {});
    }
  } catch {
    /* bereits freigegeben */
  }
}

/**
 * Seitentext eines Web-PDFs für die Suche. Vault-PDFs liest der Server
 * (utils/pdfText.js); fremde Dateien bleiben im Browser.
 * @returns {Promise<Array<{ page: number, text: string }>>}
 */
export async function readPdfPages(url) {
  const task = getDocument({ url });
  try {
    const doc = await task.promise;
    const pages = [];
    for (let n = 1; n <= doc.numPages; n += 1) {
      const page = await doc.getPage(n);
      const { items } = await page.getTextContent();
      const text = items
        .map((it) => `${it.str || ""}${it.hasEOL ? "\n" : ""}`)
        .join("")
        .trim();
      pages.push({ page: n, text });
    }
    return pages;
  } finally {
    safeDestroyDoc({ task });
  }
}

function PdfSheet({ url, zoom, focusPage }) {
  const scrollRef = useRef(null);
  const pagesRef = useRef(null);
  const [status, setStatus] = useState("");
  const [fail, setFail] = useState("");
  const [drawn, setDrawn] = useState(0);
  const [boxW, setBoxW] = useState(0);

  /** Geladenes PDF + URL im Cache: Zoom darf das Dokument nicht neu laden. */
  const docRef = useRef(null);
  /** Sichtbare Seite + Offset vor dem Neuzeichnen (Zoom darf nicht nach oben springen). */
  const anchorRef = useRef(null);

  // Trenner verschoben: Seiten in der neuen Breite neu zeichnen, gebündelt.
  // offsetWidth statt clientWidth — ein Rollbalken darf nichts auslösen.
  useEffect(() => {
    const scroll = scrollRef.current;
    if (!scroll || typeof ResizeObserver === "undefined") return undefined;
    let timer = null;
    let known = scroll.offsetWidth;
    const ro = new ResizeObserver(() => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const w = scroll.offsetWidth;
        if (!w || Math.abs(w - known) < 8) return;
        known = w;
        setBoxW(w);
      }, 200);
    });
    ro.observe(scroll);
    return () => {
      ro.disconnect();
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const scroll = scrollRef.current;
    const host = pagesRef.current;
    if (!url || !scroll || !host) return undefined;

    // Anker vor dem Leeren merken: erste Seite, die den oberen Rand berührt.
    let anchor = null;
    for (const el of host.querySelectorAll("[data-pdf-page]")) {
      const rel = el.offsetTop - scroll.scrollTop;
      if (rel <= 24) {
        anchor = {
          page: el.dataset.pdfPage,
          offset: scroll.scrollTop - el.offsetTop,
        };
      } else {
        break;
      }
    }
    anchorRef.current = anchor;

    let cancelled = false;
    const tasks = [];
    let timer = null;

    const run = async () => {
      try {
        if (!docRef.current || docRef.current.url !== url) {
          safeDestroyDoc(docRef.current);
          const task = getDocument({ url });
          const doc = await task.promise;
          if (cancelled) {
            safeDestroyDoc({ task, doc });
            return;
          }
          docRef.current = { url, task, doc };
        }
        const doc = docRef.current.doc;
        const box = Math.max(120, scroll.clientWidth - 16);
        let okPages = 0;
        host.replaceChildren();
        setStatus("lädt …");
        setFail("");
        for (let n = 1; n <= doc.numPages; n += 1) {
          if (cancelled) break;
          try {
            const page = await doc.getPage(n);
            const base = page.getViewport({ scale: 1 });
            const scale = pageDrawScale(box, base.width, zoom);
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const view = page.getViewport({ scale });
            const pixel = page.getViewport({ scale: scale * dpr });
            const wrap = document.createElement("div");
            wrap.className = "source-pdf-page";
            wrap.dataset.pdfPage = String(n);
            wrap.style.width = `${view.width}px`;
            wrap.style.height = `${view.height}px`;
            const canvas = document.createElement("canvas");
            canvas.width = Math.floor(pixel.width);
            canvas.height = Math.floor(pixel.height);
            canvas.style.width = `${view.width}px`;
            canvas.style.height = `${view.height}px`;
            wrap.appendChild(canvas);
            host.appendChild(wrap);
            const task = page.render({
              canvasContext: canvas.getContext("2d"),
              viewport: pixel,
            });
            tasks.push(task);
            await task.promise;
            okPages += 1;
          } catch (e) {
            if (cancelled) break;
            if (String(e?.name || "") === "RenderingCancelledException") break;
            const wrap = document.createElement("div");
            wrap.className = "source-pdf-page source-pdf-page--err";
            wrap.dataset.pdfPage = String(n);
            wrap.style.minHeight = "120px";
            wrap.textContent = `Seite ${n} nicht darstellbar`;
            host.appendChild(wrap);
          }
        }
        if (cancelled) return;
        setStatus("");
        if (!okPages) setFail("PDF nicht darstellbar");
        setDrawn((n) => n + 1);
        // Nach dem Neuzeichnen zurück an die vorher sichtbare Stelle.
        const target = anchorRef.current;
        if (target?.page) {
          const el = host.querySelector(
            `[data-pdf-page="${target.page}"]`,
          );
          if (el) {
            scroll.scrollTop = Math.max(0, el.offsetTop + target.offset);
          }
        }
        anchorRef.current = null;
      } catch (e) {
        if (cancelled) return;
        const name = String(e?.name || "");
        if (name === "RenderingCancelledException") return;
        setStatus("");
        setFail("PDF nicht darstellbar");
      }
    };

    // Zoom-Schritte bündeln: schnelles +/− löst nicht für jeden Klick einen
    // kompletten Neuaufbau aus.
    timer = window.setTimeout(() => {
      void run();
    }, 120);

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
      for (const task of tasks) {
        try {
          task.cancel();
        } catch {
          /* schon fertig */
        }
      }
    };
  }, [url, zoom, boxW]);

  // Dokument erst freigeben, wenn die Datei wechselt oder das Sheet verschwindet.
  useEffect(() => () => {
    safeDestroyDoc(docRef.current);
    docRef.current = null;
  }, [url]);

  useEffect(() => {
    if (!focusPage || !pagesRef.current) return;
    pagesRef.current
      .querySelector(`[data-pdf-page="${focusPage}"]`)
      ?.scrollIntoView({ block: "start" });
  }, [focusPage, drawn]);

  return (
    <div className="source-pdf-scroll" ref={scrollRef}>
      {status ? <p className="source-pdf-status">{status}</p> : null}
      {fail ? <p className="source-pdf-err">{fail}</p> : null}
      <div className="source-pdf-pages" ref={pagesRef} />
    </div>
  );
}

export { PdfSheet };
