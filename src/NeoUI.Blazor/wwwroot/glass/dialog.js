import { portalTokens, applyTokens, palette } from './portal-theme.js';

// The marker belongs to the declaring provider, even when a menu has
// already dismissed or DialogHost opened a confirmation without a trigger.
export function bindDialog(face) {
    const chrome = face.parentElement;
    const dialog = chrome.parentElement;
    const scope = document.querySelector('[data-neo-dialog-scope="' + CSS.escape(face.dataset.dialog) + '"]');
    const portal = dialog.closest('[data-portal-id]');
    if (!scope || !portal) return;
    const edge = dialog.dataset.neoModal;
    const id = CSS.escape(face.dataset.dialog);
    const trigger = edge === 'drawer' ? document.querySelector(`[data-neo-drawer-trigger="${id}"]`) : null;
    // A drawer can be declared beside its launch Card. Include that Card in
    // WebGL's backdrop stack while keeping tokens at the declaration site.
    face.neoAnchor = trigger && scope.parentElement.contains(trigger) ? trigger : scope;
    const profile = edge || (dialog.getAttribute('role') === 'alertdialog' ? 'alert' : null);
    const prefix = profile && `--neo-liquid-${profile}-`;
    const interior = edge ? dialog.querySelector(':scope > [data-neo-panel-body]') : dialog;
    let inherited = new Map(), surface = new Map(), controls = new Map();

    function update() {
        const tokens = portalTokens(scope);
        const nextSurface = new Map(), nextControls = new Map();
        // Modal variants override only the tokens they specify.
        if (prefix) for (const [name, value] of tokens) {
            if (name.startsWith(prefix))
                tokens.set(name.replace(prefix, '--neo-liquid-dialog-'), value);
        }
        for (const [name, value] of tokens) {
            if (name.startsWith('--neo-liquid-dialog-control-'))
                nextControls.set(name.replace('--neo-liquid-dialog-control-', '--neo-liquid-'), value);
            else if (name.startsWith('--neo-liquid-dialog-'))
                nextSurface.set(name.replace('--neo-liquid-dialog-', '--neo-liquid-card-'), value);
        }
        inherited = applyTokens(portal.style, inherited, tokens);
        surface = applyTokens(chrome.style, surface, nextSurface);
        controls = applyTokens(interior.style, controls, nextControls);
        portal.dataset.palette = palette(scope);
    }
    const theme = new MutationObserver(update);
    for (let el = scope.parentElement; el; el = el.parentElement)
        theme.observe(el, {attributeFilter:['style','class','data-palette']});
    update();
    const releaseEdge = edge && bindEdge(dialog, portal,
        trigger?.querySelector('button') ?? document.querySelector(`[aria-controls="${id}"]`));
    // While opacity is animated only the panel can see the page. At rest
    // restore the inner filter so embedded controls can sample the glass.
    if (!edge && dialog.classList.contains('neo-dialog-motion') &&
        dialog.getAnimations().some(a => a.animationName === 'enter' && a.playState !== 'finished'))
        dialog.toggleAttribute('data-neo-entering', true);
    // Entry transforms change screen bounds without firing ResizeObserver.
    // Also settle the final crop when a slide is interrupted.
    const settled = event => {
        if (event.target !== dialog) return;
        if (event.animationName === 'enter') dialog.removeAttribute('data-neo-entering');
        if (event.animationName === 'neo-edge-enter') face.binding?.refresh();
    };
    dialog.addEventListener('animationend', settled);
    dialog.addEventListener('animationcancel', settled);
    return () => {
        dialog.removeEventListener('animationend', settled);
        dialog.removeEventListener('animationcancel', settled);
        dialog.removeAttribute('data-neo-entering');
        releaseEdge?.();
        theme.disconnect();
        delete face.neoAnchor;
        delete portal.dataset.palette;
        applyTokens(portal.style, inherited, new Map());
        applyTokens(chrome.style, surface, new Map());
        applyTokens(interior.style, controls, new Map());
    };
}

// Keep both ends of a fixed panel inside the keyboard-reduced viewport.
// Updating the portal leaves the drawer's own snap height under drag control.
function bindEdge(dialog, portal, opener) {
    const viewport = window.visualViewport;
    function fit() {
        if (!viewport || viewport.scale !== 1) return;
        portal.style.setProperty('--neo-view-height', viewport.height + 'px');
        portal.style.setProperty('--neo-view-top', viewport.offsetTop + 'px');
        portal.style.setProperty('--neo-view-bottom', Math.max(0, innerHeight - viewport.height - viewport.offsetTop) + 'px');
        const field = document.activeElement;
        if (dialog.contains(field) && field.matches('input,textarea,[contenteditable=true]'))
            field.scrollIntoView({block:'nearest', inline:'nearest'});
    }
    fit();
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    return () => {
        viewport?.removeEventListener('resize', fit);
        viewport?.removeEventListener('scroll', fit);
        if (opener?.isConnected && (document.activeElement === document.body || dialog.contains(document.activeElement)))
            opener.focus({preventScroll:true});
    };
}
