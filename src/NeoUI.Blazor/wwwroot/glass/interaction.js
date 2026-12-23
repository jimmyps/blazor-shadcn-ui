// Own one primary contact. Only horizontal drags capture the pointer.
// Buttons keep native click targeting and range inputs keep their own capture.
export function bindInteraction(host, signal, {
    begin, move, end, cancel, horizontal, deferVertical = false, retainMouseDrag = false, clickHost = host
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
    function recognizeDrag(event, releasing) {
        if (horizontal && !active.dragged) {
            const dx = Math.abs(event.clientX - active.x);
            const dy = Math.abs(event.clientY - active.y);
            if (dy > 6 && dy > dx) {
                // A pan-y surface can wait for pointercancel from native scrolling.
                // Leave the pointer uncaptured until horizontal intent is clear.
                if (!releasing && !deferVertical) interrupt();
                return false;
            }
            if (!horizontal(dx)) return false;
            if (!releasing) host.setPointerCapture(active.id);
            active.dragged = true;
        }
        return true;
    }
    function track(event) {
        if (event.pointerId !== active?.id) return;
        // Chromium can send lostpointercapture → move with buttons=0 → up.
        // Ignore that move without aborting the pending release or committing early.
        if (active.uncaptured && !(event.buttons & 1)) return;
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
    function preventSelection(event) {
        event.preventDefault();
    }
    function hidden() {
        if (document.hidden) interrupt();
    }
    host.addEventListener('pointerdown', event => {
        if (active || !event.isPrimary || event.button !== 0) return;
        suppressClick = false;
        if (host.matches(':disabled,[aria-disabled=true]') || begin(event) === false) return;
        // Only active controls subscribe to pointer events outside the host.
        const listeners = new AbortController();
        active = {id:event.pointerId, x:event.clientX, y:event.clientY, dragged:false, listeners};
        const options = {signal:listeners.signal};
        // A pull can cross selectable labels outside the original hit area.
        // Block only selection initiation, keeping native focus, click and scrolling.
        document.addEventListener('selectstart', preventSelection, {...options, capture:true});
        if (move) window.addEventListener('pointermove', track, {...options, passive:true});
        window.addEventListener('pointerup', up, {...options, capture:true});
        window.addEventListener('pointercancel', cancelled, {...options, capture:true});
        window.addEventListener('blur', interrupt, options);
        document.addEventListener('visibilitychange', hidden, options);
    }, {signal});
    host.addEventListener('lostpointercapture', event => {
        // Implicit touch capture can transfer from a nested tab to the bar.
        if (event.target !== host || event.pointerId !== active?.id) return;
        // Capture controls routing. Losing it while dragging with the mouse
        // needn't cancel selection. The window still receives up/cancel.
        if (retainMouseDrag && active.dragged && event.pointerType === 'mouse') {
            active.uncaptured = true;
            // If the release occurred outside the window, discard the old
            // contact before the next press, even on another control.
            window.addEventListener('pointerdown', cancelled, {capture:true, signal:active.listeners.signal});
            return;
        }
        interrupt();
    }, {signal});
    if (horizontal) {
        clickHost.addEventListener('click', event => {
            if (!suppressClick || !event.isTrusted || !event.detail) return;
            suppressClick = false;
            event.preventDefault();
            event.stopImmediatePropagation();
        }, {signal, capture:true});
    }
    signal.addEventListener('abort', reset, {once:true});
    return {reset, interrupt, get active() { return !!active; }};
}
