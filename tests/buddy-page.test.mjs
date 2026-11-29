// The /b page shows a buddy card, which describes a person. The card stays
// in the URL fragment, which never reaches a server, and the page reads it
// in the browser. Nothing else may run on the page that could read it too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../b.html", import.meta.url), "utf8");

test("b.html runs only its own page script", () => {
  const scripts = [...html.matchAll(/<script\b[^>]*>/gi)].map((m) => m[0]);
  assert.deepEqual(scripts, ['<script type="module" src="/passport/b-page.js">']);
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
  assert.doesNotMatch(html, /javascript:/i);
  // Ways to load or send from elsewhere without a script tag.
  assert.doesNotMatch(html, /<(?:base|iframe|frame|object|embed|form|portal)\b/i);
  assert.doesNotMatch(html, /rel="(?:modulepreload|prefetch|prerender|preload)"/i);
});

// The policy is what the browser enforces: no fetch, beacon, socket, form or
// script from elsewhere, so a script that slipped past the checks here still
// could not send the card that way. It cannot stop a navigation (location,
// window.open), which SENDS below looks for instead.
test("b.html sets a policy that lets it send nothing", () => {
  const meta = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"/.exec(html);
  assert.ok(meta, "Content-Security-Policy meta");
  // A policy in a meta tag covers only what comes after it.
  assert.ok(meta.index < html.search(/<link\b|<script\b/), "policy before every link and script");
  const policy = new Map(
    meta[1].split(";").map((part) => {
      const [name, ...values] = part.trim().split(/\s+/);
      return [name, values.join(" ")];
    }),
  );
  assert.equal(policy.get("default-src"), "'none'");
  assert.equal(policy.get("script-src"), "'self'");
  assert.equal(policy.get("base-uri"), "'none'");
  assert.equal(policy.get("form-action"), "'none'");
  // No fetch, beacon or socket.
  assert.equal(policy.get("connect-src"), "'none'");
});

test("a long name wraps instead of running off a phone's screen", () => {
  assert.match(html, /<h1 id="title" class="buddy-title">/);
  const css = readFileSync(new URL("../passport/page.css", import.meta.url), "utf8");
  assert.match(css, /\.buddy-title\s*\{[^}]*overflow-wrap:\s*anywhere/);
});

test("the certification list stays a list for VoiceOver", () => {
  // .certs ul sets list-style: none, after which Safari no longer exposes it
  // as a list unless the role says so.
  assert.match(html, /<ul id="certList" role="list">/);
});

test("b.html stays out of search results and sends no referrer", () => {
  assert.match(html, /<meta name="robots" content="noindex" \/>/);
  assert.match(html, /<meta name="referrer" content="no-referrer" \/>/);
});

// The section with this id, up to its closing tag.
const section = (id) => new RegExp(`<section id="${id}"[\\s\\S]*?</section>`).exec(html)?.[0] ?? "";

test("b.html offers the app on both stores, for a card and a damaged link", () => {
  for (const id of ["card", "invalid"]) {
    const part = section(id);
    assert.match(part, /href="https:\/\/apps\.apple\.com\/us\/app\/submersion-dive-log\/id6757456915"/, id);
    assert.match(part, /href="https:\/\/play\.google\.com\/store\/apps\/details\?id=app\.submersion"/, id);
    assert.match(part, /href="\/#download"/, id);
  }
  assert.match(section("info"), /href="\/#download"/);
});

// Every module the page loads: b-page.js and what it imports, all the way
// down, so a send added to a shared module (tag.js, display.js) is caught.
function pageModules(entry) {
  const seen = new Map();
  const visit = (url) => {
    if (seen.has(url.href)) return;
    const js = readFileSync(url, "utf8");
    seen.set(url.href, js);
    // import ... from, export ... from, and a bare import "x".
    const specs = /^\s*(?:import|export)\b[^"';]*?\bfrom\s*["']([^"']+)["']|^\s*import\s*["']([^"']+)["']/gm;
    for (const [, from, bare] of js.matchAll(specs)) visit(new URL(from ?? bare, url));
  };
  visit(new URL(entry, import.meta.url));
  return seen;
}

const SENDS = new RegExp(
  [
    /fetch\s*\(/,
    /XMLHttpRequest/,
    /sendBeacon/,
    /WebSocket/,
    /EventSource/,
    /\bimport\s*\(/,
    /new\s+Image\b/,
    /\.src\s*=/,
    /\bwindow\.open\b/,
    /\blocation\s*=/,
    /\blocation\.(?:href\s*=|assign|replace)/,
    /postMessage/,
    /innerHTML|outerHTML|insertAdjacentHTML|document\.write/,
    /localStorage|sessionStorage|indexedDB|document\.cookie/,
  ]
    .map((r) => r.source)
    .join("|"),
);

test("the page's scripts never send what they read anywhere", () => {
  const modules = pageModules("../passport/b-page.js");
  const names = [...modules.keys()].map((href) => href.split("/").pop()).sort();
  assert.deepEqual(names, ["b-page.js", "buddy-card.js", "buddy-render.js", "display.js", "tag.js"]);
  for (const [href, js] of modules) assert.doesNotMatch(js, SENDS, href);
});

// A link that differs only in its fragment does not load the page again, so
// the page renders the new card in place; a reload would fail for a reader
// who has lost signal since the page loaded.
test("the page reads the card again when the fragment changes, without a reload", () => {
  const js = readFileSync(new URL("../passport/b-page.js", import.meta.url), "utf8");
  assert.match(js, /addEventListener\("hashchange", render\)/);
  assert.doesNotMatch(js, /reload\(/);
});
