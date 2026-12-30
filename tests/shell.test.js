import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";

const sw = readFileSync(new URL("../docs/sw.js", import.meta.url), "utf8");
const shell = [...sw.match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const root = new URL("../docs/", import.meta.url);

test("service worker cache lists every app module (offline start needs all of them)", () => {
  const files = [...readdirSync(new URL("js/", root)).filter((f) => f.endsWith(".js")).map((f) => `./js/${f}`), ...readdirSync(new URL("js/views/", root)).map((f) => `./js/views/${f}`), "./css/app.css", "./index.html", "./manifest.webmanifest"];
  for (const f of files) assert.ok(shell.includes(f), `${f} is missing from SHELL in sw.js`);
});

test("every cached file exists", () => {
  for (const f of shell) if (f !== "./") assert.ok(existsSync(new URL(f.slice(2), root)), `${f} does not exist`);
});

test("manifest icons exist and html links resolve", () => {
  const m = JSON.parse(readFileSync(new URL("manifest.webmanifest", root), "utf8"));
  for (const i of m.icons) assert.ok(existsSync(new URL(i.src, root)), i.src);
  const html = readFileSync(new URL("index.html", root), "utf8");
  for (const [, href] of html.matchAll(/(?:href|src)="([^"#]+)"/g)) if (!href.startsWith("http")) assert.ok(existsSync(new URL(href, root)), href);
});
