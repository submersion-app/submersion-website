// Reads a buddy card payload, the fragment after https://submersion.app/b#.
// Mirrors BuddyCardCodec.decodeLink in the app repo
// (lib/features/buddies/domain/services/buddy_card_codec.dart), so this page
// and the app agree on what a card says: base64url of UTF-8 JSON with short
// keys. Dates share the passport tag's rules from tag.js.

import { parseDate } from "./tag.js";

// BuddyCardCodec.currentVersion in the app.
export const BUDDY_CARD_FORMAT = 1;

const MAX_ID = 128;
const MAX_NAME = 200;
const MAX_TEXT = 500;
const MAX_DIVES = 100000;
const MAX_CERTS = 50;

// Both base64 alphabets, padded the way decodeLink pads them: Dart's
// base64Url.decode reads "+" and "/" as well as "-" and "_", and takes "="
// padding (one or two, or each written %3D) only at the end of the last
// group of four.
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const PADDED = /^(?:[A-Za-z0-9_+/-]{4})*(?:[A-Za-z0-9_+/-]{2}==|[A-Za-z0-9_+/-]{3}=)?$/;

// Index of a base64 character in either alphabet.
const sextet = (ch) => (ch === "-" || ch === "+" ? 62 : ch === "_" || ch === "/" ? 63 : ALPHABET.indexOf(ch));

// Whether the last character before the padding leaves its unused low bits
// at zero, as Dart requires ("ab" is refused, "aQ" read) and atob does not.
function cleanTail(padded) {
  const data = padded.replace(/=+$/, "");
  const spare = { 2: 0xf, 3: 0x3 }[data.length % 4];
  return spare === undefined || (sextet(data.at(-1)) & spare) === 0;
}

// A JSON number written with a fraction or an exponent (118.0, 2e3), or an
// integer too big for Dart's 64-bit int. Dart's jsonDecode reads those as
// doubles, which the app never takes for an int field, while JSON.parse
// makes them integers; the reviver marks them so the int checks below refuse
// them as the app does. A browser that does not hand the reviver the source
// text leaves them as plain numbers.
class JsonDouble {
  constructor(value) {
    this.value = value;
  }
}

const INT64_MIN = -(2n ** 63n);
const INT64_MAX = 2n ** 63n - 1n;

function markDoubles(key, value, context) {
  const source = context?.source;
  if (typeof value !== "number" || source === undefined) return value;
  if (/[.eE]/.test(source)) return new JsonDouble(value);
  const integer = BigInt(source);
  return integer < INT64_MIN || integer > INT64_MAX ? new JsonDouble(value) : value;
}

// The JSON a payload carries, or null when decodeLink would not read it: not
// base64 once padded, not UTF-8, or not JSON.
function decodePayload(payload) {
  // Padded by the raw length, as decodeLink pads it, then %3D read as "=".
  const padded = payload.padEnd(Math.ceil(payload.length / 4) * 4, "=").replace(/%3D/gi, "=");
  if (!PADDED.test(padded) || !cleanTail(padded)) return null;
  try {
    const binary = atob(padded.replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes), markDoubles);
  } catch {
    return null;
  }
}

const isString = (value) => typeof value === "string";

// String.trim as Dart has it: JavaScript's, plus U+0085 (NEXT LINE), the one
// character Dart trims and JavaScript does not. Walked from each end rather
// than matched with /\s+$/, which retries every position of a long inner run
// of spaces and would let a crafted link hang the page.
const isDartSpace = (ch) => ch === "\u0085" || /\s/.test(ch);

function dartTrim(value) {
  let start = 0;
  let end = value.length;
  while (start < end && isDartSpace(value[start])) start++;
  while (end > start && isDartSpace(value[end - 1])) end--;
  return value.slice(start, end);
}

// Text as the app keeps it: trimmed, and absent when empty or overlong.
function text(value) {
  if (!isString(value)) return null;
  const t = dartTrim(value);
  return t === "" || t.length > MAX_TEXT ? null : t;
}

// A number as Dart's == sees it: a marked double compares by its value.
const numeric = (value) => (value instanceof JsonDouble ? value.value : value);

// An integer in range, or null. Adding 0 turns -0, which JSON.parse keeps
// and Dart reads as 0, into 0, so it never shows as "-0".
function integerIn(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max ? value + 0 : null;
}

function certs(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (const entry of value.slice(0, MAX_CERTS)) {
    if (!Array.isArray(entry) || entry.length < 2) continue;
    const agency = text(entry[0]);
    const name = text(entry[1]);
    if (agency === null || name === null) continue;
    out.push({
      agency,
      name,
      level: text(entry[2]),
      cardNumber: text(entry[3]),
      issueDate: isString(entry[4]) ? parseDate(entry[4]) : null,
    });
  }
  return out;
}

// The card's fields, with ok false when the payload is no card: unreadable,
// not a JSON object, or without a usable id and name. Every other field that
// does not parse is dropped rather than trusted. now sets the latest
// diving-since year a card may claim: next year, for a sender's clock a day
// ahead.
export function parseBuddyCard(payload, now = new Date()) {
  const json = decodePayload(payload ?? "");
  if (json === null || typeof json !== "object" || Array.isArray(json)) return { ok: false };
  const { i: id, n: name } = json;
  if ((id != null && !isString(id)) || (name != null && !isString(name))) return { ok: false };
  if (id == null || dartTrim(id) === "" || id.length > MAX_ID) return { ok: false };
  if (name == null || dartTrim(name) === "") return { ok: false };

  const format = Number.isInteger(json.v) ? json.v : BUDDY_CARD_FORMAT;
  return {
    ok: true,
    format,
    newerFormat: format > BUDDY_CARD_FORMAT,
    // Dart's json['t'] == 1 is true for 1.0 too.
    trimmed: numeric(json.t) === 1,
    name: dartTrim(name).slice(0, MAX_NAME),
    phone: text(json.p),
    email: text(json.e),
    social: text(json.s),
    certs: certs(json.c),
    dives: integerIn(json.d, 0, MAX_DIVES),
    since: integerIn(json.f, 1900, now.getFullYear() + 1),
    lastDive: isString(json.l) ? parseDate(json.l) : null,
  };
}
