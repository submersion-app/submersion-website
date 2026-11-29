// The /e page: reads the emergency tag in the browser. The tag keeps its
// details in the URL fragment, which a browser never sends to the server,
// and this page only reads it: no request, no storage, no other URL.
import { renderEmergencyTagPage } from "./emergency-render.js";

// Another tag's link opened in this tab differs only in its fragment, which
// a browser follows without loading the page again. Reload, so the page never
// shows one diver's details under another diver's link.
window.addEventListener("hashchange", () => window.location.reload());

renderEmergencyTagPage({
  doc: document,
  query: window.location.hash.slice(1),
  locale: navigator.language || "en",
});
