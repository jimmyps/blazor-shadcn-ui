// Use NeoUI’s preloaded Floating UI hook to keep the playground independent of a CDN.
import * as floating from "./vendor/floating-dom.js";
let users = 0;
export function acquirePositioning() {
    users++;
    window.FloatingUIDOM ??= floating;
}
export function releasePositioning() {
    if (--users === 0 && window.FloatingUIDOM === floating) delete window.FloatingUIDOM;
}
