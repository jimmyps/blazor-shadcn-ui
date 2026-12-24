// Own one primary contact. Only horizontal drags capture the pointer.
// Buttons keep native click targeting and range inputs keep their own capture.
export function bindInteraction(host, signal, {
    begin, move, end, cancel, horizontal, deferVertical = false, retainDrag = false, clickHost = host
}) {
    let active, suppressClick = false;

    function reset() {
        if (!active) return;
        const {id, dragged, listeners} = active;
        active = null;
        // A preset change can cancel a drag before pointerup. The browser
        // may still emit its click, even after we've released capture.
        suppressClick = dragged;
        listeners.abort();
        if (dragged && host.hasPointerCapture(id)) host.releasePointerCapture(id);
    }
    function interrupt() {
        if (!active) return;
        reset();
        cancel();
    }
    function horizontalIntent(point) {
        const dx = Math.abs(point.clientX - active.x);
        const dy = Math.abs(point.clientY - active.y);
        return horizontal(dx) && (dy <= 6 || dx >= dy);
    }
    function recognizeDrag(event, releasing) {
        if (horizontal && !active.dragged) {
            if (!horizontalIntent(event)) {
                // A pan-y surface can wait for pointercancel from native scrolling.
                if (!releasing && !deferVertical && Math.abs(event.clientY - active.y) > 6) interrupt();
                return false;
            }
            if (!releasing) host.setPointerCapture(active.id);
            active.dragged = true;
        }
        return true;
    }
    function track(event) {
        if (event.pointerId !== active?.id) return;
        // Chromium can send lostpointercapture → move with buttons=0 → up.
        // Ignore that move without aborting the pending release or committing early.
        if (active.uncaptured && event.pointerType === 'mouse' && !(event.buttons & 1)) return;
        if (recognizeDrag(event, false)) move(event);
    }
    function up(event) {
        if (event.pointerId !== active?.id) return;
        // A quick flick can cross the threshold on pointerup alone. Use its
        // coordinates immediately, without trying to capture a released pointer.
        if (horizontal && !active.dragged && recognizeDrag(event, true)) move(event);
        const dragged = active.dragged;
        reset();
        end(event, dragged);
    }
    function cancelled(event) {
        if (event.pointerId === active?.id) interrupt();
    }
    function guardDrag(event) {
        // Pointer capture alone cannot prevent a pan-y takeover. Keep initial
        // vertical swipes and pinch zoom native, even on a lifted selection.
        if (active?.type !== 'touch' || event.touches.length !== 1 || !event.cancelable) return;
        // The first touchmove can precede the matching pointermove.
        if (active.dragged || horizontalIntent(event.touches[0])) event.preventDefault();
    }
    function preventSelection(event) {
        event.preventDefault();
    }
    function hidden() {
        if (document.hidden) interrupt();
    }
    // Register on the bar before contact so the browser can route the
    // first cancelable touchmove here. Never block scrolling page-wide.
    if (retainDrag && horizontal) {
        host.addEventListener('touchmove', guardDrag, {signal, capture:true, passive:false});
    }
    host.addEventListener('pointerdown', event => {
        if (active || !event.isPrimary || event.button !== 0) return;
        suppressClick = false;
        if (host.matches(':disabled,[aria-disabled=true]') || begin(event) === false) return;
        // Only active controls subscribe to pointer events outside the host.
        const listeners = new AbortController();
        active = {id:event.pointerId, type:event.pointerType, x:event.clientX, y:event.clientY, dragged:false, listeners};
        const options = {signal:listeners.signal};
        // A pull can cross selectable labels outside the original hit area.
        // Block only selection initiation, keeping native focus, click and scrolling.
        document.addEventListener('selectstart', preventSelection, {...options, capture:true});
        if (move) window.addEventListener('pointermove', track, {...options, capture:retainDrag, passive:true});
        window.addEventListener('pointerup', up, {...options, capture:true});
        window.addEventListener('pointercancel', cancelled, {...options, capture:true});
        window.addEventListener('blur', interrupt, options);
        document.addEventListener('visibilitychange', hidden, options);
    }, {signal});
    host.addEventListener('lostpointercapture', event => {
        // Implicit touch capture can transfer from a nested tab to the bar.
        if (event.target !== host || event.pointerId !== active?.id) return;
        // A capture transfer isn't a cancellation. Window listeners keep
        // tracking the same pointer outside the bar until up or cancel.
        if (retainDrag && active.dragged) {
            if (active.uncaptured) return;
            active.uncaptured = true;
            // A release outside the window may never arrive. A new primary
            // touch can have a different ID, unlike a subsequent mouse press.
            window.addEventListener('pointerdown', next => {
                if (next.isPrimary && next.pointerType === event.pointerType) interrupt();
            }, {capture:true, signal:active.listeners.signal});
            return;
        }
        interrupt();
    }, {signal});
    if (horizontal) {
        clickHost.addEventListener('click', event => {
            if (!suppressClick || !event.isTrusted || !event.detail) return;
            if (clickHost === window && !host.contains(event.target)) return;
            suppressClick = false;
            event.preventDefault();
            event.stopImmediatePropagation();
        }, {signal, capture:true});
    }
    signal.addEventListener('abort', reset, {once:true});
    return {reset, interrupt, get active() { return !!active; }};
}
