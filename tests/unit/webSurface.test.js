/**
 * Public web surface: host, origin, seat lock, gate exempt.
 * Copyright (c) 2026 Alexander Hubert — All Rights Reserved
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  agentAllowedOnSeat,
  clearWebCookieHeader,
  createWebGateBrake,
  defaultAgentIdForSeat,
  extraWebHosts,
  grantWebAccess,
  isWebAdminApi,
  isWebGateExempt,
  isWebHostname,
  isWebOrigin,
  isWebRequest,
  webClientKey,
  normalizeHostname,
  normalizeRequestPath,
  parseCookie,
  publicWebAccess,
  securityHeaders,
  sessionTtlS,
  WEB_SESSION_TTL_S,
  validateNewWebPassword,
  parseStoredWebSessions,
  serializeWebSessions,
  WEB_SESSIONS_MAX,
  publicCwdForSeat,
  webSafeSkills,
  webSafeAgent,
  webSafeTrace,
} from "../../server/webSurface.mjs";
import {
  isWebSurfaceHost,
  surfaceHeaderControls,
  webLogout,
} from "../../client/src/utils/webSurface.js";

describe("grantWebAccess", () => {
  it("opens the door from the password and does not credit a pack", () => {
    const got = grantWebAccess({ source: "password", packTokens: 512000 });
    assert.equal(got.ok, true);
    assert.deepEqual(got.access, {
      source: "password",
      role: "owner",
      opened: true,
      packTokens: 0,
      consumed: 0,
    });
  });

  it("gives a guest the guest role, not owner", () => {
    const got = grantWebAccess({ source: "password", role: "guest" });
    assert.equal(got.ok, true);
    assert.equal(got.access.role, "guest");
    // Ein Gast öffnet die Tür genauso — die Rolle entscheidet über Rechte.
    assert.equal(got.access.opened, true);
    assert.equal(publicWebAccess(got.access).role, "guest");
  });

  it("gives guests a 30-minute session, owners 30 days", () => {
    const now = 1_800_000_000_000;
    const ttlGuest = sessionTtlS({ role: "guest" });
    const ttlOwner = sessionTtlS({ role: "owner" });
    assert.equal(ttlGuest, 1800);
    assert.equal(ttlOwner, WEB_SESSION_TTL_S);

    const rows = {
      tokens: [
        { token: "gast31", iat: now - 31 * 60 * 1000, access: { source: "password", role: "guest" } },
        { token: "gast29", iat: now - 29 * 60 * 1000, access: { source: "password", role: "guest" } },
        { token: "chef", iat: now - 29 * 60 * 1000, access: { source: "password", role: "owner" } },
        { token: "alt", iat: now - 40 * 24 * 3600 * 1000, access: { source: "password", role: "owner" } },
      ],
    };
    const kept = parseStoredWebSessions(rows, now).map((r) => r.token);
    assert.deepEqual(kept.sort(), ["chef", "gast29"]);
  });

  it("defaults to owner when no role is given", () => {
    assert.equal(grantWebAccess({ source: "password" }).access.role, "owner");
    assert.equal(grantWebAccess({ source: "aufladen" }).access.role, "owner");
  });

  it("opens the door from a top-up and credits the pack", () => {
    const got = grantWebAccess({ source: "aufladen" });
    assert.equal(got.ok, true);
    assert.equal(got.access.opened, true);
    assert.equal(got.access.source, "aufladen");
    assert.equal(got.access.packTokens, 512000);
    assert.equal(got.access.consumed, 0);
  });

  it("keeps an explicit paid pack size", () => {
    const got = grantWebAccess({ source: "aufladen", packTokens: 256000 });
    assert.equal(got.access.packTokens, 256000);
  });

  it("rejects an unknown source", () => {
    const got = grantWebAccess({ source: "coupon" });
    assert.equal(got.ok, false);
    assert.equal(got.access, undefined);
  });
});

describe("isWebHostname", () => {
  it("allows the public domain exactly", () => {
    assert.equal(isWebHostname("glyph-ui.com"), true);
    assert.equal(isWebHostname("www.glyph-ui.com"), true);
    assert.equal(isWebHostname("GLYPH-UI.COM:443"), true);
  });

  it("rejects substring lookalikes", () => {
    assert.equal(isWebHostname("glyph-ui.com.evil.example"), false);
    assert.equal(isWebHostname("not-glyph-ui.com"), false);
    assert.equal(isWebHostname("trycloudflare.com"), false);
    assert.equal(isWebHostname("127.0.0.1"), false);
  });

  it("accepts extra hosts from env list", () => {
    assert.equal(isWebHostname("chat.example.test", "chat.example.test"), true);
    assert.deepEqual(extraWebHosts(" a.test , b.test "), ["a.test", "b.test"]);
  });
});

describe("isWebOrigin", () => {
  it("requires https and default port", () => {
    assert.equal(isWebOrigin("https://glyph-ui.com"), true);
    assert.equal(isWebOrigin("https://glyph-ui.com/"), true);
    assert.equal(isWebOrigin("http://glyph-ui.com"), false);
    assert.equal(isWebOrigin("https://glyph-ui.com:8443"), false);
    assert.equal(isWebOrigin("https://evil.example/?x=glyph-ui.com"), false);
  });
});

describe("seat agent lock", () => {
  it("web defaults to °_Agent", () => {
    assert.equal(defaultAgentIdForSeat("web", "grok"), "glyph-agent");
    assert.equal(defaultAgentIdForSeat("desk", "grok"), "grok");
  });

  it("web rejects Grok and Code", () => {
    assert.equal(agentAllowedOnSeat("web", "glyph-agent"), true);
    assert.equal(agentAllowedOnSeat("web", "grok"), false);
    assert.equal(agentAllowedOnSeat("web", "_code"), false);
    assert.equal(agentAllowedOnSeat("desk", "grok"), true);
  });
});

describe("gate helpers", () => {
  it("parses cookies", () => {
    assert.equal(parseCookie("glyph_web=abc; other=1", "glyph_web"), "abc");
    assert.equal(parseCookie("", "glyph_web"), "");
  });

  it("blocks admin APIs on the web surface", () => {
    assert.equal(isWebAdminApi("/api/bindings"), true);
    assert.equal(isWebAdminApi("/api/sessions"), true);
    assert.equal(isWebAdminApi("/api/sessions/abc"), true);
    assert.equal(isWebAdminApi("/api/sessions/abc/open"), true);
    assert.equal(isWebAdminApi("/api/scout"), true);
    assert.equal(isWebAdminApi("/api/scout/refresh"), true);
    assert.equal(isWebAdminApi("/api/scout/factors"), true);
    assert.equal(isWebAdminApi("/api/sessions/abc/history"), false);
    assert.equal(isWebAdminApi("/api/health"), false);
    assert.equal(isWebAdminApi("/api/vault/find"), false);
    assert.equal(isWebAdminApi("/api/web-gate/password"), false);
  });

  it("ist unabhängig von Groß-/Kleinschreibung, Slashes und Kodierung", () => {
    // Express routet case-insensitiv ohne Strict-Slashes — die Sperre muss
    // dieselbe Sicht haben, sonst ist /API/sessions ein Bypass.
    assert.equal(isWebAdminApi("/API/sessions"), true);
    assert.equal(isWebAdminApi("/Api/Bindings/"), true);
    assert.equal(isWebAdminApi("/%61pi/sessions"), true);
    assert.equal(isWebAdminApi("//api//sessions//"), true);
    assert.equal(normalizeRequestPath("/API/Sessions/"), "/api/sessions");
  });

  it("exempts only the gate endpoint among APIs", () => {
    assert.equal(isWebGateExempt({ method: "GET", path: "/api/web-gate" }), true);
    assert.equal(isWebGateExempt({ method: "POST", path: "/api/web-gate" }), true);
    assert.equal(isWebGateExempt({ method: "GET", path: "/api/health" }), false);
    assert.equal(isWebGateExempt({ method: "GET", path: "/api/ws-token" }), false);
    assert.equal(isWebGateExempt({ method: "GET", path: "/docs/adr/0001.md" }), false);
    assert.equal(isWebGateExempt({ method: "GET", path: "/" }), true);
    assert.equal(isWebGateExempt({ method: "GET", path: "/assets/x.js" }), true);
    // Kein Schlupfloch über Schreibweise/Slashes/Encoding.
    assert.equal(isWebGateExempt({ method: "GET", path: "/API/health" }), false);
    assert.equal(isWebGateExempt({ method: "GET", path: "/api//health/" }), false);
    assert.equal(isWebGateExempt({ method: "GET", path: "/%61pi/health" }), false);
    // Express trifft auch /API/web-gate → das Login-Ziel bleibt exempt.
    assert.equal(isWebGateExempt({ method: "POST", path: "/API/web-gate" }), true);
  });
});

describe("client host helper", () => {
  it("matches the server default hosts", () => {
    assert.equal(isWebSurfaceHost("glyph-ui.com"), true);
    assert.equal(isWebSurfaceHost("www.glyph-ui.com"), true);
    assert.equal(isWebSurfaceHost("evil.glyph-ui.com"), false);
    assert.equal(isWebSurfaceHost("glyph-ui.com.evil.example"), false);
  });
});

describe("surfaceHeaderControls", () => {
  it("puts Neu Laden on the web header, not Beenden", () => {
    assert.deepEqual(surfaceHeaderControls("web"), { reload: true, quit: false, logout: true });
    assert.deepEqual(surfaceHeaderControls("desk"), { reload: false, quit: true, logout: false });
    assert.deepEqual(surfaceHeaderControls("phone"), { reload: false, quit: true, logout: false });
  });
});

describe("validateNewWebPassword", () => {
  it("requires 4–200 chars, not equal to current", () => {
    // Mindestlänge 4: absichtlich niedrig, keine Zeichenklassen-Regeln.
    assert.equal(validateNewWebPassword("abc").ok, false);
    assert.equal(validateNewWebPassword("abcd").ok, true);
    assert.equal(validateNewWebPassword("sameword", "sameword").ok, false);
    assert.equal(validateNewWebPassword("  padded1").ok, false);
    const ok = validateNewWebPassword("new-secret", "old-secret");
    assert.equal(ok.ok, true);
    assert.equal(ok.password, "new-secret");
  });

  it("accepts any mix of letters, digits and symbols", () => {
    for (const pw of ["1234", "abcd", "!!!!", "a1!b", "ßßßß"]) {
      assert.equal(validateNewWebPassword(pw).ok, true, pw);
    }
  });
});

describe("normalizeHostname", () => {
  it("strips port and forwarded list", () => {
    assert.equal(normalizeHostname("glyph-ui.com:443"), "glyph-ui.com");
    assert.equal(normalizeHostname("glyph-ui.com, other"), "glyph-ui.com");
  });
});

describe("web session persistence", () => {
  it("keeps a fresh token and drops an expired one", () => {
    const now = 1_800_000_000_000;
    const fresh = { token: "aaa", iat: now - 60_000 };
    const old = { token: "bbb", iat: now - 31 * 24 * 60 * 60 * 1000 };
    const got = parseStoredWebSessions({ tokens: [fresh, old] }, now);
    assert.deepEqual(got, [fresh]);
  });

  it("accepts a bare token list and de-dupes", () => {
    const now = 1_800_000_000_000;
    const got = parseStoredWebSessions(["same", "same"], now);
    assert.equal(got.length, 1);
    assert.equal(got[0].token, "same");
    assert.equal(got[0].iat, now);
  });

  it("caps the stored set", () => {
    const now = 1_800_000_000_000;
    const tokens = [];
    for (let i = 0; i < WEB_SESSIONS_MAX + 5; i += 1) {
      tokens.push({ token: `t${i}`, iat: now - i });
    }
    const got = parseStoredWebSessions({ tokens }, now);
    assert.equal(got.length, WEB_SESSIONS_MAX);
    assert.equal(got[0].token, "t0");
  });

  it("round-trips JSON", () => {
    const entries = [{ token: "abc", iat: 42 }];
    const parsed = JSON.parse(serializeWebSessions(entries));
    assert.deepEqual(parsed.tokens, entries);
  });

  it("keeps a payment grant and leaves an old password row unchanged", () => {
    const now = 1_800_000_000_000;
    const paid = grantWebAccess({ source: "aufladen", packTokens: 512000 }).access;
    const got = parseStoredWebSessions(
      {
        tokens: [
          { token: "paid", iat: now - 1000, access: { ...paid, consumed: 12 } },
          { token: "old", iat: now - 2000 },
        ],
      },
      now,
    );
    assert.deepEqual(got[0], {
      token: "paid",
      iat: now - 1000,
      access: { ...paid, consumed: 12 },
    });
    assert.deepEqual(got[1], { token: "old", iat: now - 2000 });
  });
});

describe("isWebRequest", () => {
  const req = (headers) => ({ headers });

  it("treats glyph-ui.com as web", () => {
    assert.equal(isWebRequest(req({ host: "glyph-ui.com" })), true);
  });

  it("keeps the Mac (loopback) as admin", () => {
    assert.equal(isWebRequest(req({ host: "127.0.0.1:5174" })), false);
    assert.equal(isWebRequest(req({ host: "localhost:5173" })), false);
  });

  it("X-Forwarded-Host cannot downgrade glyph-ui.com to admin", () => {
    assert.equal(
      isWebRequest(req({ host: "glyph-ui.com", "x-forwarded-host": "localhost" })),
      true,
    );
  });

  it("everything through the Cloudflare tunnel is web", () => {
    assert.equal(
      isWebRequest(req({ host: "localhost", "cf-connecting-ip": "203.0.113.7" })),
      true,
    );
  });
});

describe("web gate brake", () => {
  const t0 = 1_800_000_000_000;

  it("blocks a visitor after 5 failures and lets them in after the window", () => {
    const b = createWebGateBrake();
    for (let i = 0; i < 5; i++) {
      assert.equal(b.check("a", t0 + i).blocked, false);
      b.fail("a", t0 + i);
    }
    const now = b.check("a", t0 + 10);
    assert.equal(now.blocked, true);
    assert.ok(now.waitMs > 9 * 60 * 1000);
    assert.equal(b.check("b", t0 + 10).blocked, false, "andere Besucher unberührt");
    assert.equal(b.check("a", t0 + 10 * 60 * 1000 + 1).blocked, false);
  });

  it("a correct password clears that visitor", () => {
    const b = createWebGateBrake();
    for (let i = 0; i < 4; i++) b.fail("a", t0);
    b.reset("a");
    for (let i = 0; i < 4; i++) b.fail("a", t0);
    assert.equal(b.check("a", t0).blocked, false);
  });

  it("caps failures across all visitors", () => {
    const b = createWebGateBrake({ maxAll: 3 });
    b.fail("a", t0);
    b.fail("b", t0);
    b.fail("c", t0);
    assert.equal(b.check("d", t0).blocked, true);
  });

  it("keys visitors by the tunnel IP, else the socket", () => {
    assert.equal(
      webClientKey({ headers: { "cf-connecting-ip": "203.0.113.7" }, socket: { remoteAddress: "127.0.0.1" } }),
      "203.0.113.7",
    );
    assert.equal(webClientKey({ headers: {}, socket: { remoteAddress: "127.0.0.1" } }), "127.0.0.1");
  });
});

describe("securityHeaders", () => {
  it("sets nosniff and frame protection everywhere", () => {
    for (const web of [true, false]) {
      const h = securityHeaders(web);
      assert.equal(h["X-Content-Type-Options"], "nosniff");
      assert.equal(h["X-Frame-Options"], "SAMEORIGIN");
    }
  });

  it("sends HSTS only on the web surface", () => {
    assert.ok(securityHeaders(true)["Strict-Transport-Security"]);
    assert.equal(securityHeaders(false)["Strict-Transport-Security"], undefined);
  });
});

describe("web logout", () => {
  it("clears the session cookie with the same attributes", () => {
    const c = clearWebCookieHeader();
    assert.match(c, /^glyph_web=;/);
    assert.match(c, /Max-Age=0/);
    assert.match(c, /Path=\//);
    assert.match(c, /HttpOnly/);
  });

  it("posts to the logout route and survives a network error", async () => {
    const calls = [];
    await webLogout(async (url, opts) => {
      calls.push([url, opts.method]);
      return { ok: true };
    });
    assert.deepEqual(calls, [["/api/web-gate/logout", "POST"]]);
    await webLogout(async () => {
      throw new Error("offline");
    });
  });
});

describe("webSurface: keine lokalen Pfade auf der Web-Fläche", () => {
  it("Statusmeldung: Web-Sitze bekommen keinen Arbeitsordner", () => {
    const cwd = "/Users/beispiel/glyph-ui";
    assert.equal(publicCwdForSeat("web", cwd), "");
    assert.equal(publicCwdForSeat("web:abc123def456", cwd), "");
    assert.equal(publicCwdForSeat("WEB:Abc", cwd), "");
    assert.equal(publicCwdForSeat("desk", cwd), cwd);
    assert.equal(publicCwdForSeat("phone", cwd), cwd);
    assert.equal(publicCwdForSeat("desk", undefined), "");
  });

  it("Skills: ohne Wurzelordner und Pfade, auch für den Hauptzugang", () => {
    const result = {
      roots: ["/Users/beispiel/.glyph/skills"],
      skills: [
        { name: "stop-slop", path: "/Users/beispiel/.glyph/skills/stop-slop/SKILL.md", customer: true },
        { name: "intern", path: "/Users/beispiel/.glyph/skills/intern/SKILL.md" },
      ],
      hint: "x",
    };
    const owner = webSafeSkills(result);
    assert.deepEqual(owner.roots, []);
    assert.deepEqual(owner.skills.map((s) => s.name), ["stop-slop", "intern"]);
    assert.ok(!JSON.stringify(owner).includes("/Users/"));
    assert.equal(owner.hint, "x");
  });

  it("Skills: Gäste sehen nur freigegebene", () => {
    const guest = webSafeSkills(
      { skills: [{ name: "a", customer: true, path: "/p/a" }, { name: "b", path: "/p/b" }] },
      { guest: true },
    );
    assert.deepEqual(guest.skills, [{ name: "a", customer: true }]);
  });

  it("Skills: schreibende Skills nie auf der Web-Fläche", () => {
    const skills = [
      { name: "merken", customer: true },
      { name: "/vault-ingest", customer: true },
      { name: "grill-with-docs", customer: true },
      { name: "5-whys", customer: true },
    ];
    for (const guest of [false, true]) {
      assert.deepEqual(
        webSafeSkills({ skills }, { guest }).skills.map((s) => s.name),
        ["5-whys"],
      );
    }
  });

  it("Skills: übersteht kaputte Eingaben", () => {
    assert.deepEqual(webSafeSkills(null).skills, []);
    assert.deepEqual(webSafeSkills({ skills: [null] }).skills, [{}]);
  });
});

describe("webSurface: Agent-Profil ohne Startbefehl", () => {
  it("entfernt command, behält id, label, capabilities", () => {
    const pub = {
      id: "glyph-agent",
      label: "°_Agent",
      command: "/usr/local/bin/node /Users/beispiel/glyph-ui/server/glyph-agent-acp.mjs",
      via: "bin",
      hint: "B+",
      capabilities: { swarm: true },
    };
    const safe = webSafeAgent(pub);
    assert.equal(safe.command, undefined);
    assert.equal(safe.id, "glyph-agent");
    assert.deepEqual(safe.capabilities, { swarm: true });
    assert.ok(!JSON.stringify(safe).includes("/Users/"));
    assert.ok(pub.command, "Original bleibt unverändert");
  });

  it("übersteht leere Eingaben", () => {
    assert.equal(webSafeAgent(null), null);
    assert.equal(webSafeAgent(undefined), null);
  });
});

describe("webSurface: Antwort-Spur ohne Technik", () => {
  it("entfernt Anbieter, Modell, Werkzeuge und Schritte, behält Quellen", () => {
    const trace = {
      provider: "direct",
      model: "meta/muse-ember-1.1:free",
      fallback_used: false,
      request_id: "local",
      tool_calls: [{ tool: "WebSearch", status: "success" }],
      steps: [{ step: "WebSearch", status: "start", detail: "Web (Exa/TinyFish)" }],
      sources: { web: { count: 2, status: "ok", items: [{ url: "https://example.org" }] } },
      retrieval: { selected: 0 },
    };
    const safe = webSafeTrace(trace);
    const text = JSON.stringify(safe);
    for (const word of ["direct", "meta/", "muse-ember", ":free", "Exa", "TinyFish", "WebSearch", "fallback", "request_id"]) {
      assert.ok(!text.includes(word), word);
    }
    assert.deepEqual(safe.sources, trace.sources);
    assert.deepEqual(safe.retrieval, trace.retrieval);
    assert.equal(safe.model, undefined);
    assert.equal(safe.model_name, undefined);
    assert.equal(webSafeTrace({ ...trace, model_reason: "gutes Deutsch · normal" }).model_reason, undefined);
  });

  it("macht Modell-IDs lesbar", async () => {
    const { webModelName } = await import("../../server/webSurface.mjs");
    assert.equal(webModelName("mistralai/mistral-5-nano"), "Mistral 5 Nano");
    assert.equal(webModelName("deepseek/deepseek-v4.1-flash-1214"), "DeepSeek V4.1 Flash 1214");
    assert.equal(webModelName(""), "");
    assert.equal(webModelName("local"), "");
  });


  it("lässt leere Spuren durch", () => {
    assert.equal(webSafeTrace(null), null);
    assert.equal(webSafeTrace(undefined), null);
  });
});

describe("webSurface: Schritt-Zeilen ohne Anbieter und Modell", () => {
  it("entfernt Suchdienste und Modellnamen", async () => {
    const { webSafeStepText } = await import("../../server/webSurface.mjs");
    const cases = [
      ["⏺STEP⏺Search · Web · suche im Internet (Exa, grob)", "⏺STEP⏺Search · Web · suche im Internet"],
      ["⏹STEP⏹Search · Web — 5 Treffer (Exa+TinyFish)", "⏹STEP⏹Search · Web — 5 Treffer"],
      ["⏺STEP⏺Think · Cloud-Denker denkt (muse-ember-1.1)", "⏺STEP⏺Think · Cloud-Denker denkt (Muse Ember 1.1)"],
      ["⏺STEP⏺Think · Cloud-Denker denkt (mistral-5-nano)", "⏺STEP⏺Think · Cloud-Denker denkt (Mistral 5 Nano)"],
      [
        "⏺STEP⏺Think · Cloud-Denker denkt (deepseek-v4.1-flash-1214)",
        "⏺STEP⏺Think · Cloud-Denker denkt (DeepSeek V4.1 Flash 1214)",
      ],
      ["⏺STEP⏺Think · Cloud-Denker denkt (OpenRouter v4 flash)", "⏺STEP⏺Think · Cloud-Denker denkt (DeepSeek V4 Flash)"],
      ["⏺STEP⏺Think · direct/meta/muse-ember-1.1:free", "⏺STEP⏺Think"],
    ];
    for (const [input, want] of cases) assert.equal(webSafeStepText(input), want);
  });

  it("lässt fachliche Klammern stehen", async () => {
    const { webSafeStepText } = await import("../../server/webSurface.mjs");
    const line = "⏹STEP⏹Read · ReadPdf — 12 Seiten (Normen/ASR A1.3.pdf)";
    assert.equal(webSafeStepText(line), line);
  });
});
