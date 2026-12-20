/** Ersteller-Zeile (Anmeldeseite, Buch) — klein, damit klar ist, wem glyph-ui gehört. */
export const APP_CREDIT = "© 2026 glyph-ui";

/** Kontaktadresse (Cloudflare Email Routing leitet weiter). */
export const CONTACT_EMAIL = "kontakt@glyph-ui.com";

/** Rechtliche Seiten (vom Server ohne Anmeldung ausgeliefert). */
export const LEGAL_LINKS = [
  { href: "/impressum", label: "Impressum" },
  { href: "/datenschutz", label: "Datenschutz" },
  { href: "/nutzungsbedingungen", label: "Nutzungsbedingungen" },
];

/** Fassung der Nutzungsbedingungen — muss TERMS_VERSION in server/legalPages.mjs entsprechen. */
export const TERMS_VERSION = "2026-12";

const TERMS_KEY = "gbt-terms";

/** Hat dieser Browser der aktuellen Fassung schon einmal zugestimmt? */
export function termsRemembered(storage = globalThis.localStorage) {
  try {
    return storage?.getItem(TERMS_KEY) === TERMS_VERSION;
  } catch {
    return false;
  }
}

/** Zustimmung für diesen Browser merken (nur lokal, geht an niemanden). */
export function rememberTerms(storage = globalThis.localStorage) {
  try {
    storage?.setItem(TERMS_KEY, TERMS_VERSION);
  } catch {
    /* privates Fenster o. ä.: dann eben beim nächsten Mal erneut */
  }
}
