// A surface binding owns its renderer handle. Blazor or a portal may already
// have supplied the decorative node. Only remove nodes created here.
export function createGlassSurface(host, renderer) {
    let owned, handle, disposed = false;
    if (!host.querySelector('.neo-glass-surface')) {
        owned = document.createElement('span');
        owned.className = 'neo-glass-surface';
        owned.setAttribute('aria-hidden', 'true');
        owned.inert = true;
        host.append(owned);
    }

    // The face can outlive a renderer, e.g. when a moving selection changes
    // from native backdrop sampling to filtering the painted bar.
    function release() {
        if (handle == null) return;
        renderer.cleanup(handle);
        handle = null;
    }
    return {
        update(options) {
            if (disposed) return;
            if (handle == null) handle = renderer.mount(host, options);
            else renderer.update(handle, options);
        },
        refresh() {
            if (handle != null) renderer.refresh(handle);
        },
        release,
        destroy() {
            disposed = true;
            release();
            owned?.remove();
        }
    };
}
