import { portalTokens, applyTokens, palette } from './portal-theme.js';

// The marker belongs to the declaring provider, even when a menu has
// already dismissed or DialogHost opened a confirmation without a trigger.
export function bindDialog(face) {
    const chrome = face.parentElement;
    const dialog = chrome.parentElement;
    const scope = document.querySelector('[data-neo-dialog-scope="' + CSS.escape(face.dataset.dialog) + '"]');
    const portal = dialog.closest('[data-portal-id]');
    if (!scope || !portal) return;
    face.neoAnchor = scope;
    const alert = dialog.getAttribute('role') === 'alertdialog';
    let inherited = new Map(), surface = new Map(), controls = new Map();

    function update() {
        const tokens = portalTokens(scope);
        const nextSurface = new Map(), nextControls = new Map();
        // AlertDialog inherits the dialog profile unless overridden.
        if (alert) for (const [name, value] of tokens) {
            if (name.startsWith('--neo-liquid-alert-'))
                tokens.set(name.replace('--neo-liquid-alert-', '--neo-liquid-dialog-'), value);
        }
        for (const [name, value] of tokens) {
            if (name.startsWith('--neo-liquid-dialog-control-'))
                nextControls.set(name.replace('--neo-liquid-dialog-control-', '--neo-liquid-'), value);
            else if (name.startsWith('--neo-liquid-dialog-'))
                nextSurface.set(name.replace('--neo-liquid-dialog-', '--neo-liquid-card-'), value);
        }
        inherited = applyTokens(portal.style, inherited, tokens);
        surface = applyTokens(chrome.style, surface, nextSurface);
        controls = applyTokens(dialog.style, controls, nextControls);
        portal.dataset.palette = palette(scope);
    }
    const theme = new MutationObserver(update);
    for (let el = scope.parentElement; el; el = el.parentElement)
        theme.observe(el, {attributeFilter:['style','class','data-palette']});
    update();
    // The entry scale changes screen bounds without firing ResizeObserver.
    // Refit once at rest instead of updating the filter every frame.
    const settled = event => {
        if (event.target === dialog && event.animationName === 'neo-dialog-enter') face.binding?.refresh();
    };
    dialog.addEventListener('animationend', settled);
    return () => {
        dialog.removeEventListener('animationend', settled);
        theme.disconnect();
        delete face.neoAnchor;
        delete portal.dataset.palette;
        applyTokens(portal.style, inherited, new Map());
        applyTokens(chrome.style, surface, new Map());
        applyTokens(dialog.style, controls, new Map());
    };
}
