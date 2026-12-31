// Let the native scroller drive the same glass updates as a wheel or swipe.
// The Blazor call completes once, when the user pauses or the roll ends.
const sessions = new WeakMap();

export function stop(view, rewind = false) {
    sessions.get(view)?.();
    if (rewind) { searches.delete(view); view.scrollTop = 0; }
}

export function play(view) {
    stop(view);
    if (view.scrollTop >= view.scrollHeight - view.clientHeight - 1) view.scrollTop = 0;
    return new Promise(resolve => {
        let position = view.scrollTop, previous = performance.now(), frame;
        const events = new AbortController();
        const options = { passive:true, signal:events.signal };
        function pause() {
            cancelAnimationFrame(frame);
            events.abort();
            sessions.delete(view);
            resolve();
        }
        function advance(now) {
            if (!view.isConnected || document.hidden) return pause();
            // Accumulate fractional pixels even where scrollTop is rounded.
            position += Math.min(50, now - previous) * .06;
            previous = now;
            view.scrollTop = position;
            if (position >= view.scrollHeight - view.clientHeight) return pause();
            frame = requestAnimationFrame(advance);
        }
        sessions.set(view, pause);
        view.addEventListener('wheel', pause, options);
        view.addEventListener('pointerdown', event => {
            if (!event.target.closest('button, [role=navigation]')) pause();
        }, options);
        view.addEventListener('keydown', event => {
            if (event.target === view || event.key === 'Escape') pause();
        }, options);
        document.addEventListener('visibilitychange', pause, options);
        frame = requestAnimationFrame(advance);
    });
}

// Sticky controls can be scrolled into view by focus, especially while the
// close button is moving. Keep the original section and offset on dismissal.
const searches = new WeakMap();
export function search(view, open) {
    stop(view);
    if (open) {
        if (!searches.has(view)) searches.set(view, view.scrollTop);
        return;
    }
    if (searches.has(view)) view.scrollTop = searches.get(view);
    searches.delete(view);
}

// The marker lives exactly as long as the enabled Lab preview, including
// client-side page changes where a Blazor element reference is already gone.
if (!customElements.get('studio-store-capture')) {
    customElements.define('studio-store-capture',class extends HTMLElement {
        async connectedCallback() {
            const ticket = this.ticket = {};
            try {
                const {attachStoreRegion} = await import('../glass/regional.js');
                if (this.isConnected && ticket===this.ticket)
                    this.capture = attachStoreRegion(this.parentElement);
            } catch (error) {
                console.warn('Regional capture unavailable. Using the normal backdrop.',error);
            }
        }
        disconnectedCallback() {
            this.ticket = null;
            this.capture?.dispose();
            this.capture = null;
        }
    });
}
