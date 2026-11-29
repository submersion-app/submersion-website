// Fills b.html for one buddy card. Takes the document and the clock as
// arguments so the page's behaviour is testable without a browser. Every
// value from the card is set as text, never as markup.
import { parseBuddyCard } from "./buddy-card.js";
import { formatDate } from "./display.js";

// One phone number as people write it: an optional leading +, then digits
// grouped with spaces, dashes, dots or brackets, then an optional extension
// (ext, ext., extension or x). Two numbers in one field, words or a vanity
// number like 1-800-FLOWERS are not one number a dialler can take. Nor is
// anything with * or #: those make
// dialler control codes (**21*<number># forwards every call), which a card
// from a stranger must not turn into a Call link, and the iPhone refuses a
// tel: link with them anyway.
const PHONE = /^(\+?[0-9(][0-9() .-]*?)(?:\s*(?:extension|ext\.?|x)\s*([0-9]+))?$/i;

// A country code with the trunk (0) written after it: "+44 (0)7700 900123".
const TRUNK_ZERO = /^(\+\s*[0-9]{1,3})[\s.-]*\(\s*0\s*\)/;

// No phone number has more than 15 digits (E.164), not counting an
// international access code such as 00, 011 or 0011 before it.
const MAX_DIGITS = 15;
const ACCESS_CODE = /^(?:0011|011|00)/;

// A tel: link for a phone number; null when the text is not one number, so
// it stays plain text rather than dialling digits run together. The (0) in
// "+44 (0)7700 900123" is the trunk prefix, dialled only from inside the
// country, so it goes when it directly follows the country code; a (0)
// further in is part of the number and is dialled. More than 15 digits is
// two numbers written with only spaces or dashes between them. An extension
// follows a pause (","), which diallers wait out before sending it.
export function phoneHref(phone) {
  const m = PHONE.exec(phone.trim());
  if (!m) return null;
  const dial = m[1].replace(TRUNK_ZERO, "$1").replace(/[^0-9+]/g, "");
  const number = dial.startsWith("+") ? dial.slice(1) : dial.replace(ACCESS_CODE, "");
  if (!/[0-9]/.test(number) || number.length > MAX_DIGITS) return null;
  const extension = m[2] ? `,${m[2]}` : "";
  return `tel:${dial}${extension}`;
}

// Characters that would turn a mailto: link into more than an address
// (headers, a second recipient, a fragment) or that no address holds.
const EMAIL = /^[^\s@?&#<>"]+@[^\s@?&#<>"]+\.[^\s@?&#<>"]+$/;

// A mailto: link for an email address; null when the text is not shaped
// like one. A lone surrogate (JSON can carry "\ud800") passes the shape
// check but makes encodeURIComponent throw, which would stop the page before
// it shows the card, so that address stays text too.
export function emailHref(email) {
  if (!EMAIL.test(email)) return null;
  const [local, domain] = email.split("@");
  try {
    return `mailto:${encodeURIComponent(local)}@${encodeURIComponent(domain)}`;
  } catch {
    return null;
  }
}

// [label, value, href] rows for the fields the card carries, href null for
// plain text. Labels match the app's buddy card preview (buddyCard_field_*
// strings).
export function buddyRows(card, locale) {
  const rows = [];
  if (card.phone) rows.push(["Phone", card.phone, phoneHref(card.phone)]);
  if (card.email) rows.push(["Email", card.email, emailHref(card.email)]);
  if (card.social) rows.push(["Social handle", card.social]);
  if (card.dives !== null) rows.push(["Dives", card.dives.toLocaleString(locale)]);
  if (card.since !== null) rows.push(["Diving since", String(card.since)]);
  if (card.lastDive) rows.push(["Last dive", formatDate(card.lastDive, locale)]);
  return rows.map(([label, value, href = null]) => [label, value, href]);
}

// Appends the rows to a definition list, a value with an href as a link.
function appendBuddyRows(doc, list, rows) {
  for (const [label, value, href] of rows) {
    const dt = doc.createElement("dt");
    dt.textContent = label;
    const dd = doc.createElement("dd");
    if (href === null) {
      dd.textContent = value;
    } else {
      const a = doc.createElement("a");
      a.href = href;
      a.textContent = value;
      dd.append(a);
    }
    list.append(dt, dd);
  }
}

// One certification as a heading line and, when the card shares any, a line
// of details. The level joins the details only when it says something the
// name does not.
export function certLines(cert, locale) {
  const details = [];
  if (cert.level && cert.level !== cert.name) details.push(cert.level);
  if (cert.cardNumber) details.push(`Card ${cert.cardNumber}`);
  if (cert.issueDate) details.push(`Issued ${formatDate(cert.issueDate, locale)}`);
  return [`${cert.agency} ${cert.name}`, ...(details.length ? [details.join(" · ")] : [])];
}

// b.html's own title, which the page goes back to when it shows no card.
export const BUDDY_PAGE_TITLE = "Buddy card - Submersion";

export function renderBuddyCardPage({ doc, fragment, locale, now }) {
  const show = (id) => {
    doc.getElementById(id).hidden = false;
  };

  // The page may already show a card: another card's link opened in this tab
  // changes only the fragment, and the page renders it in place. Clear every
  // state, list and the title first, so nothing of the previous diver remains.
  for (const id of ["card", "invalid", "info"]) doc.getElementById(id).hidden = true;
  for (const id of ["spec", "certList"]) doc.getElementById(id).replaceChildren();
  doc.title = BUDDY_PAGE_TITLE;

  if (fragment === "") {
    show("info");
    return;
  }
  const card = parseBuddyCard(fragment, now);
  if (!card.ok) {
    show("invalid");
    return;
  }

  doc.getElementById("title").textContent = card.name;
  doc.title = `${card.name} - Submersion`;
  doc.getElementById("newer").hidden = !card.newerFormat;
  doc.getElementById("trimmed").hidden = !card.trimmed;

  const spec = doc.getElementById("spec");
  const rows = buddyRows(card, locale);
  appendBuddyRows(doc, spec, rows);
  spec.hidden = rows.length === 0;

  const list = doc.getElementById("certList");
  for (const cert of card.certs) {
    const item = doc.createElement("li");
    certLines(cert, locale).forEach((line, index) => {
      const p = doc.createElement("p");
      p.className = index === 0 ? "cert-name" : "cert-detail";
      p.textContent = line;
      item.append(p);
    });
    list.append(item);
  }
  doc.getElementById("certs").hidden = card.certs.length === 0;

  show("card");
}
