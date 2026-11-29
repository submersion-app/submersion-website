import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { renderEmergencyTagPage } from "../passport/emergency-render.js";

const example =
  "f=1&w=2026-11-27&n=Sam+Diver&y=1984&al=Penicillin&me=None&bt=O%2B" +
  "&mn=Asthma+as+a+child&c1=Alex+Diver&r1=Partner&p1=%2B15551234567" +
  "&in=DAN&ip=1234567&il=%2B19196849111";

// Every element the renderer reaches for by id, in the order e.html holds
// them: the fallback note, then the order of the tag's text record.
const PAGE_IDS = [
  "fallback",
  "tag",
  "name",
  "born",
  "newer",
  "allergiesBlock",
  "allergies",
  "contactsBlock",
  "contacts",
  "insuranceBlock",
  "insurance",
  "details",
  "written",
  "trimmed",
  "invalid",
  "info",
];

function fakeDocument() {
  const element = (tag = "div") => ({
    tag,
    hidden: true,
    className: "",
    textContent: "",
    href: "",
    children: [],
    append(...nodes) {
      this.children.push(...nodes);
    },
    replaceChildren(...nodes) {
      this.children = [...nodes];
    },
    set innerHTML(_) {
      throw new Error("innerHTML is never used");
    },
  });
  const byId = Object.fromEntries(PAGE_IDS.map((i) => [i, element()]));
  // As in e.html, the fallback note shows until the page is ready.
  byId.fallback.hidden = false;
  return {
    title: "Emergency info - Submersion",
    byId,
    getElementById: (i) => byId[i],
    createElement: (tag) => element(tag),
  };
}

function render(query, doc = fakeDocument()) {
  renderEmergencyTagPage({ doc, query, locale: "en-US" });
  return doc;
}

const STATES = ["tag", "invalid", "info"];
const shown = (doc) => STATES.filter((id) => !doc.byId[id].hidden);

// Every element under a node, depth first, in page order.
function flatten(node) {
  return [node, ...node.children.flatMap(flatten)];
}

const texts = (node) =>
  flatten(node)
    .slice(1)
    .filter((n) => n.children.length === 0)
    .map((n) => n.textContent);

const rows = (doc) => {
  const cells = doc.byId.details.children.map((c) => c.textContent);
  const pairs = [];
  for (let i = 0; i < cells.length; i += 2) pairs.push([cells[i], cells[i + 1]]);
  return pairs;
};

test("rendering another tag on the same page leaves nothing of the first", () => {
  const doc = render(example);
  render("n=Jo+Second&al=None", doc);
  assert.deepEqual(shown(doc), ["tag"]);
  assert.equal(doc.byId.name.textContent, "Jo Second");
  assert.equal(doc.byId.allergies.textContent, "None");
  assert.equal(doc.byId.born.hidden, true);
  for (const id of ["contacts", "insurance", "details"]) {
    assert.deepEqual(doc.byId[id].children, [], id);
  }
  for (const id of ["contactsBlock", "insuranceBlock", "details"]) {
    assert.equal(doc.byId[id].hidden, true, id);
  }
  assert.equal(doc.byId.written.textContent, "Written by the diver.");
});

test("a tag rendered twice shows its contacts and rows once", () => {
  const doc = render(example);
  render(example, doc);
  assert.deepEqual(texts(doc.byId.contacts), ["Alex Diver (Partner)", "Call +15551234567"]);
  assert.equal(rows(doc).length, 3);
});

test("each state replaces the one before it on the same page", () => {
  const doc = render(example);
  render("x", doc);
  assert.deepEqual(shown(doc), ["invalid"]);
  render("", doc);
  assert.deepEqual(shown(doc), ["info"]);
  render("n=Sam", doc);
  assert.deepEqual(shown(doc), ["tag"]);
  assert.equal(doc.byId.fallback.hidden, true);
});

test("the page renders a fragment change in place, without a reload", () => {
  const js = readFileSync(new URL("../passport/e-page.js", import.meta.url), "utf8");
  assert.match(js, /addEventListener\("hashchange", render\)/);
  assert.doesNotMatch(js, /reload\(/);
});

test("every state hides the fallback note", () => {
  for (const query of ["", "x", "n=Sam", example]) {
    assert.equal(render(query).byId.fallback.hidden, true, query);
  }
});

test("e.html shows the fallback note before any script runs", () => {
  const html = readFileSync(new URL("../e.html", import.meta.url), "utf8");
  const note = html.match(/<p [^>]*id="fallback"[^>]*>/)[0];
  assert.doesNotMatch(note, /\bhidden\b/);
  assert.match(html, /an NFC reader app shows them/);
});

test("no tag shows what an emergency tag is", () => {
  const doc = render("");
  assert.equal(doc.byId.info.hidden, false);
  assert.equal(doc.byId.tag.hidden, true);
  assert.equal(doc.byId.invalid.hidden, true);
});

test("a link without a name says it is no emergency tag", () => {
  for (const query of ["al=Penicillin", "n=", "x"]) {
    const doc = render(query);
    assert.equal(doc.byId.invalid.hidden, false, query);
    assert.equal(doc.byId.tag.hidden, true, query);
  }
});

test("the documented example shows every detail, in the text record's order", () => {
  const doc = render(example);
  assert.equal(doc.byId.tag.hidden, false);
  assert.equal(doc.byId.name.textContent, "Sam Diver");
  assert.equal(doc.byId.born.hidden, false);
  assert.equal(doc.byId.born.textContent, "Born 1984");
  assert.equal(doc.byId.newer.hidden, true);

  assert.equal(doc.byId.allergiesBlock.hidden, false);
  assert.equal(doc.byId.allergies.textContent, "Penicillin");

  assert.equal(doc.byId.contactsBlock.hidden, false);
  assert.deepEqual(texts(doc.byId.contacts), ["Alex Diver (Partner)", "Call +15551234567"]);

  assert.equal(doc.byId.insuranceBlock.hidden, false);
  assert.deepEqual(texts(doc.byId.insurance), [
    "DAN",
    "Policy 1234567",
    "Call the 24-hour line +19196849111",
  ]);

  assert.equal(doc.byId.details.hidden, false);
  assert.deepEqual(rows(doc), [
    ["Medications", "None"],
    ["Blood type", "O+"],
    ["Medical notes", "Asthma as a child"],
  ]);

  assert.equal(doc.byId.written.textContent, "Written on Nov 27, 2026 by the diver.");
  assert.equal(doc.byId.trimmed.hidden, true);
});

test("the page title stays generic, so the name is not the tab's label", () => {
  assert.equal(render(example).title, "Emergency info - Submersion");
});

test("a value written over several lines keeps its lines on the page", () => {
  const doc = render("n=Sam&al=Penicillin%0ALatex&mn=Asthma%0AType+1+diabetes");
  assert.equal(doc.byId.allergies.textContent, "Penicillin\nLatex");
  assert.deepEqual(rows(doc), [["Medical notes", "Asthma\nType 1 diabetes"]]);
  // textContent keeps the line breaks; page.css has the page show them.
  const css = readFileSync(new URL("../passport/page.css", import.meta.url), "utf8");
  assert.match(css, /\.alert \.alert-value,\s*#details dd\s*\{\s*white-space: pre-line;/);
});

test("a long name wraps inside the card", () => {
  const css = readFileSync(new URL("../passport/page.css", import.meta.url), "utf8");
  assert.match(css, /#name\s*\{\s*overflow-wrap: anywhere;/);
});

test("phone numbers are tel: links", () => {
  const doc = render(example + "&c2=Jo&p2=%2B44+20+7946+0000");
  const calls = [doc.byId.contacts, doc.byId.insurance]
    .flatMap(flatten)
    .filter((n) => n.tag === "a");
  assert.deepEqual(
    calls.map((a) => [a.className, a.href]),
    [
      ["call", "tel:+15551234567"],
      ["call", "tel:+442079460000"],
      ["call", "tel:+19196849111"],
    ],
  );
});

test("a number that cannot be dialled shows as text, without a link", () => {
  const doc = render("n=Sam&c1=Alex&p1=ask+the+boat");
  const nodes = flatten(doc.byId.contacts);
  assert.equal(nodes.some((n) => n.tag === "a"), false);
  assert.deepEqual(texts(doc.byId.contacts), ["Alex", "Call ask the boat"]);
});

test("t=1 adds the note that details were left off", () => {
  assert.equal(render("n=Sam&t=1").byId.trimmed.hidden, false);
});

test("a tag with only a name hides every empty section", () => {
  const doc = render("n=Sam");
  assert.equal(doc.byId.tag.hidden, false);
  for (const id of ["born", "allergiesBlock", "contactsBlock", "insuranceBlock", "details", "trimmed"]) {
    assert.equal(doc.byId[id].hidden, true, id);
  }
  assert.equal(doc.byId.written.textContent, "Written by the diver.");
});

test("a newer format shows the note", () => {
  assert.equal(render("f=2&n=Sam").byId.newer.hidden, false);
});

test("markup in a value is shown as text", () => {
  const evil = encodeURIComponent("<script>alert(1)</script>");
  const doc = render(`n=${evil}&al=${evil}&c1=${evil}&in=${evil}&me=${evil}`);
  assert.equal(doc.byId.name.textContent, "<script>alert(1)</script>");
  assert.equal(doc.byId.allergies.textContent, "<script>alert(1)</script>");
  assert.deepEqual(texts(doc.byId.contacts), ["<script>alert(1)</script>"]);
  assert.deepEqual(texts(doc.byId.insurance), ["<script>alert(1)</script>"]);
  assert.deepEqual(rows(doc), [["Medications", "<script>alert(1)</script>"]]);
});

test("e.html declares every element the renderer uses, in the text record's order", () => {
  const html = readFileSync(new URL("../e.html", import.meta.url), "utf8");
  let last = -1;
  for (const i of PAGE_IDS) {
    const at = html.indexOf(`id="${i}"`);
    assert.notEqual(at, -1, i);
    assert.ok(at > last, `${i} is out of order`);
    last = at;
  }
  assert.match(html, /src="\/passport\/e-page\.js"/);
});

test("e.html keeps the details out of the referrer, search and other hosts", () => {
  const html = readFileSync(new URL("../e.html", import.meta.url), "utf8");
  assert.match(html, /<meta name="robots" content="noindex" \/>/);
  assert.match(html, /<meta name="referrer" content="no-referrer" \/>/);
  assert.match(html, /http-equiv="Content-Security-Policy"[^>]*connect-src 'none'/);
  assert.match(html, /<title>Emergency info - Submersion<\/title>/);
});

test("e.html loads nothing from another host, so it never waits on one", () => {
  const html = readFileSync(new URL("../e.html", import.meta.url), "utf8");
  const head = html.slice(0, html.indexOf("</head>"));
  assert.doesNotMatch(head, /<(?:link|script)[^>]*(?:href|src)="https?:/);
  const csp = head.match(/http-equiv="Content-Security-Policy"\s+content="([^"]*)"/)[1];
  assert.doesNotMatch(csp, /https?:/);
  assert.match(csp, /font-src 'none'/);
  for (const tag of html.match(/<script[^>]*>/g)) {
    assert.doesNotMatch(tag, /src="https?:/);
  }
});

test("the readable tag offers no app and no store: the reader is helping the diver", () => {
  const html = readFileSync(new URL("../e.html", import.meta.url), "utf8");
  const tag = html.slice(html.indexOf('id="tag"'), html.indexOf('id="invalid"'));
  assert.doesNotMatch(tag, /submersion:\/\//);
  assert.doesNotMatch(tag, /apps\.apple\.com|play\.google\.com|#download/);
  const info = html.slice(html.indexOf('id="info"'));
  assert.match(info, /href="\/#download">Get Submersion</);
});

// Every module the page loads: e-page.js and everything it imports, followed
// through each relative import, so a module added later is checked too.
function pageModules() {
  const seen = new Set();
  const visit = (url) => {
    if (seen.has(url.href)) return;
    seen.add(url.href);
    const source = readFileSync(url, "utf8");
    for (const [, path] of source.matchAll(/^\s*import\b[^"']*["'](\.{1,2}\/[^"']+)["']/gm)) {
      visit(new URL(path, url));
    }
  };
  visit(new URL("../passport/e-page.js", import.meta.url));
  return [...seen].map((href) => new URL(href));
}

test("the page loads the modules this test checks", () => {
  const names = pageModules().map((url) => url.pathname.split("/").pop());
  for (const name of ["e-page.js", "emergency-render.js", "emergency-tag.js", "display.js", "render.js", "tag.js"]) {
    assert.ok(names.includes(name), name);
  }
});

test("the page's scripts send, store and inject nothing", () => {
  for (const url of pageModules()) {
    const file = url.pathname.split("/").pop();
    const source = readFileSync(url, "utf8");
    for (const word of ["fetch(", "XMLHttpRequest", "sendBeacon", "localStorage", "sessionStorage", "innerHTML", "WebSocket", "indexedDB", "document.cookie"]) {
      assert.equal(source.includes(word), false, `${file} uses ${word}`);
    }
  }
});
