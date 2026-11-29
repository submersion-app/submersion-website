// The /e page: reads the emergency tag in the browser. The tag keeps its
// details in the URL fragment, which a browser never sends to the server,
// and this page only reads it: no request, no storage, no other URL.
import { renderEmergencyTagPage } from "./emergency-render.js";

function render() {
  renderEmergencyTagPage({
    doc: document,
    query: window.location.hash.slice(1),
    locale: navigator.language || "en",
  });
}

// Another tag's link opened in this tab differs only in its fragment, which
// a browser follows without loading the page again. Render it in place: the
// renderer clears the previous diver first, and a reader who has lost signal
// since the page loaded still sees the new tag, which a reload would not show.
window.addEventListener("hashchange", render);

render();
