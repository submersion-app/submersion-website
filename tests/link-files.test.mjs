// The files that let iOS and Android open submersion.app links in the app.
// A typo here fails silently on phones, so their shape is pinned.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));

// The CI release keystore, which signs the APK attached to GitHub Releases
// (its SHA-1 is the one the app repo registers in
// scripts/checks/check_apk_signing_cert.py).
const CI_RELEASE =
  "6F:DE:06:CB:1A:8C:20:91:00:7A:D4:4E:8C:65:F4:01:67:15:A1:06:B1:44:35:02:90:96:8B:66:4B:9E:AC:BD";

// Play's app-signing key: Play re-signs every copy it delivers with it
// (Play Console, Test and release, App integrity, App signing).
const PLAY_APP_SIGNING =
  "C1:3F:06:30:B1:24:D3:71:21:7A:57:FA:0A:D4:6D:BB:D0:1E:C7:71:DD:FF:0C:C7:F9:C6:AB:DF:0D:55:1D:66";

test("iOS: the app handles /c, /g, /f and /b links", () => {
  const [detail] = read(".well-known/apple-app-site-association").applinks.details;
  assert.deepEqual(detail.appIDs, ["8U3RSKF42Q.app.submersion"]);
  assert.deepEqual(
    detail.components.map((c) => c["/"]),
    ["/c", "/c/*", "/g", "/g/*", "/f", "/f/*", "/b"],
  );
});

test("iOS: the app never takes /e links", () => {
  // An emergency tag's /e link is read by whoever helps the diver, usually a
  // stranger. It must always open this site's page in the browser, never
  // Submersion, even on a phone that has the app.
  // iOS takes a link when the first component whose path pattern matches it
  // is not an exclusion; in a pattern * is any run of characters and ? is any
  // one, and a component with no "/" matches every path.
  const claims = (component, path) => {
    const pattern = component["/"] ?? "*";
    const source = [...pattern]
      .map((ch) => (ch === "*" ? ".*" : ch === "?" ? "." : ch.replace(/[.+^${}()|[\]\\]/g, "\\$&")))
      .join("");
    return new RegExp(`^${source}$`).test(path);
  };
  const { details } = read(".well-known/apple-app-site-association").applinks;
  for (const detail of details) {
    assert.equal(detail.paths, undefined, "the older paths list is not used");
    for (const path of ["/e", "/e/"]) {
      const first = detail.components.find((c) => claims(c, path));
      assert.ok(first === undefined || first.exclude === true, `${path} is claimed by ${JSON.stringify(first)}`);
    }
  }
  // The matcher itself: these patterns would all take /e.
  for (const pattern of ["/e", "/e*", "/?", "/?*", "/*", "*"]) {
    assert.ok(claims({ "/": pattern }, "/e"), pattern);
  }
  assert.ok(claims({}, "/e"), "a component with no path");
  assert.equal(claims({ "/": "/c/*" }, "/e"), false);
});

test("iOS: only a /b link that carries a card opens the app", () => {
  // The app ignores a /b link without a card, so a bare /b stays on the
  // page, which explains buddy cards.
  const [detail] = read(".well-known/apple-app-site-association").applinks.details;
  const buddy = detail.components.find((c) => c["/"] === "/b");
  assert.equal(buddy["#"], "?*");
});

test("Android: only release signing keys are trusted", () => {
  // A debug key would let anyone holding that debug keystore (whose password
  // is the public default) ship an app Android verifies for these links.
  const [statement] = read(".well-known/assetlinks.json");
  assert.deepEqual(statement.relation, ["delegate_permission/common.handle_all_urls"]);
  assert.equal(statement.target.namespace, "android_app");
  assert.equal(statement.target.package_name, "app.submersion");
  assert.deepEqual(statement.target.sha256_cert_fingerprints, [PLAY_APP_SIGNING, CI_RELEASE]);
});
