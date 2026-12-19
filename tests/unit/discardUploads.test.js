import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, mkdir, access, symlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { discardUploads } from "../../server/discardUploads.mjs";

const exists = (p) => access(p).then(() => true, () => false);

test("löscht nur Dateien direkt im Upload-Ordner", async () => {
  const base = await mkdtemp(path.join(os.tmpdir(), "glyph-discard-"));
  const up = path.join(base, "uploads");
  await mkdir(path.join(up, "sub"), { recursive: true });
  const img = path.join(up, "a.png");
  const nested = path.join(up, "sub", "b.png");
  const outside = path.join(base, "fremd.png");
  for (const p of [img, nested, outside]) await writeFile(p, "x");
  await symlink(outside, path.join(up, "link.png"));

  const n = await discardUploads(up, [
    { path: img },
    { path: nested },
    { path: outside },
    { path: path.join(up, "link.png") },
    { path: path.join(up, "..", "fremd.png") },
    { path: path.join(up, "fehlt.png") },
    {},
  ]);

  assert.equal(n, 1);
  assert.equal(await exists(img), false);
  assert.equal(await exists(nested), true);
  assert.equal(await exists(outside), true);
});

test("leere oder fehlende Liste ist harmlos", async () => {
  assert.equal(await discardUploads(os.tmpdir(), undefined), 0);
  assert.equal(await discardUploads(os.tmpdir(), []), 0);
});
