// The /b page: reads the buddy card in the browser. The card is in the URL
// fragment, which a browser never sends to the server, and nothing here
// sends it anywhere.
import { renderBuddyCardPage } from "./buddy-render.js";

function render() {
  renderBuddyCardPage({
    doc: document,
    fragment: window.location.hash.slice(1),
    locale: navigator.language || "en",
    now: new Date(),
  });
}

render();

// A link that differs only in its fragment (pasted into the address bar, or
// reached with Back) does not load the page again. Render the new card in
// place: the renderer clears the previous diver's card first, and a reader
// who has lost signal since the page loaded still sees it, which a reload
// would not show.
window.addEventListener("hashchange", render);
