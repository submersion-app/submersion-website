// The /b page: reads the buddy card in the browser. The card is in the URL
// fragment, which a browser never sends to the server, and nothing here
// sends it anywhere.
import { renderBuddyCardPage } from "./buddy-render.js";

renderBuddyCardPage({
  doc: document,
  fragment: window.location.hash.slice(1),
  locale: navigator.language || "en",
  now: new Date(),
});

// A link that differs only in its fragment (pasted into the address bar, or
// reached with Back) does not load the page again, so without this the page
// would go on showing the previous diver's card under the new link.
window.addEventListener("hashchange", () => window.location.reload());
