import { createFocusTrap } from './focus-trap.js';
import { lockBodyScroll } from './portal.js';

// Dialog keyboard event handling
// Handles Escape key without C# roundtrip for performance

const dialogKeyHandlers = new Map();

// Keep the opener chain through the exit even after keyboard cleanup.
// Portals are siblings in the DOM, so containment alone cannot identify it.
const openers = new WeakMap();

// Only wait for panels and their scrims. Content animations (including
// spinners) must never hold a portal open.
export async function waitForExit(panel) {
    if (panel?.dataset.state !== 'closed') return;
    const elements = [];
    function include(el) {
        elements.push(el);
        const overlay = el.previousElementSibling;
        if (overlay?.matches('[data-slot="overlay"]')) elements.push(overlay);
    }
    include(panel);
    // A shorter parent exit must not dispose a still-animating child.
    for (const child of document.querySelectorAll('[aria-modal=true][data-state=closed]')) {
        for (let owner = openers.get(child)?.parent; owner; owner = owner.parent) {
            if (owner.element === panel) {
                include(child);
                break;
            }
        }
    }
    const exits = elements.flatMap(el => el.getAnimations()).filter(a => a.animationName === 'exit');
    await Promise.allSettled(exits.map(a => a.finished));
}

// An alert can ignore outside clicks. Keep its keyboard focus in place so
// the next Escape or Tab is still handled by the active dialog.
function retainFocus(event) {
    event.preventDefault();
}

/**
 * Initialize keyboard event handling for a dialog
 * @param {string} elementId - The dialog content element ID
 * @param {boolean} closeOnEscape - Whether Escape should close the dialog
 * @param {object} dotNetRef - DotNetObjectReference for callbacks
 * @returns {string} Handler ID for cleanup
 */
export function initializeKeyboardHandler(elementId, closeOnEscape, dotNetRef, trapFocus = false, lockScroll = false) {
    const element = document.getElementById(elementId);
    if (element?.inert) return null;
    if (!element) {
        console.warn(`Dialog element with id '${elementId}' not found`);
        return null;
    }

    // Clean up any existing handler
    disposeKeyboardHandler(elementId);

    const keydownHandler = (e) => {
        // Only handle Escape key - all other keys pass through without C# roundtrip
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();

            // Call back to C# only when Escape is pressed
            if (dotNetRef) {
                dotNetRef.invokeMethodAsync('HandleEscapeKey');
            }
        }
        // All other keys: do nothing, avoid C# interop overhead
    };

    // Attach with capture: true to intercept before bubbling
    element.addEventListener('keydown', keydownHandler, { capture: true });

    // Capture the opener before FocusManager moves focus. A service alert
    // can originate in a menu that disappears in this same render.
    const menu = document.activeElement?.closest('[role=menu]');
    const opener = document.querySelector('[aria-controls="' + CSS.escape(elementId) + '"]') ||
        (menu && document.getElementById(menu.getAttribute('aria-labelledby'))) ||
        document.activeElement;
    const scrim = element.previousElementSibling?.matches('[data-neo-scrim]') ? element.previousElementSibling : null;
    scrim?.addEventListener('mousedown', retainFocus);
    const parent = opener?.closest('[aria-modal=true]');
    openers.set(element, {element, opener, parent: parent === element ? null : openers.get(parent)});
    const lock = lockScroll ? lockBodyScroll() : null;
    const trap = trapFocus ? createFocusTrap(element) : null;
    if (trap && !element.contains(document.activeElement)) element.focus({preventScroll:true});
    dialogKeyHandlers.set(elementId, { keydownHandler, element, scrim, trap, lock });
    return elementId;
}

/**
 * Dispose keyboard event handling for a dialog
 * @param {string} elementId - The dialog content element ID
 */
export function disposeKeyboardHandler(elementId) {
    const state = dialogKeyHandlers.get(elementId);
    if (!state) return;

    const { element, keydownHandler, scrim } = state;
    scrim?.removeEventListener('mousedown', retainFocus);
    element.removeEventListener('keydown', keydownHandler, { capture: true });
    dialogKeyHandlers.delete(elementId);
    state.trap?.apply();
    state.lock?.apply();
    restoreOpener(element);
}

function restoreOpener(element) {
    // Skip triggers inside closing dialogs. A child-only dismissal still
    // restores its own trigger in the open parent.
    let target = openers.get(element);
    while (target.parent?.element.inert) target = target.parent;
    const opener = target.opener;
    if ((element.dataset.neoDialogConfig || element.dataset.neoDialog || element.classList.contains('neo-dialog-motion')) && opener?.isConnected &&
        (document.activeElement === document.body || element.contains(document.activeElement))) {
        opener.focus({preventScroll:true});
    }
}

// Browser dialogs keep the Blazor portal and its child components mounted.
// Local presentation changes are independent of (possibly delayed) application
// callbacks. A new version is an authoritative Open command from the parent.
const browserDialogs = new Map();
let removalObserver;

export function mountDialog(panel, bridge) {
    if (!panel?.isConnected) return { dispose() {} };
    const doc = panel.ownerDocument;
    const overlay = panel.previousElementSibling?.matches('[data-slot="overlay"], [data-neo-dismiss]')
        ? panel.previousElementSibling : null;
    const elements = overlay ? [overlay, panel] : [panel];
    const read = () => JSON.parse(panel.dataset.neoDialogConfig);
    let config = read(), open = false, disposed = false, generation = 0;
    let notifications = Promise.resolve(), trap, lock;
    const triggers = () => doc.querySelectorAll('[aria-controls="' + CSS.escape(panel.id) + '"]');
    const report = (value, escape) => {
        if (!config.notify && !(escape && config.notifyEscape)) return;
        const version = config.version;
        notifications = notifications.then(() => {
            if (!disposed && config.version === version)
                return bridge.invokeMethodAsync('ReportDialogAsync', value, escape, version);
        }).catch(error => {
            if (!disposed) panel.dispatchEvent(new CustomEvent('neoui:error', {
                bubbles: true, detail: { operation: 'dialog', message: String(error) }
            }));
        });
    };
    const release = () => {
        trap?.apply();
        lock?.apply();
        trap = lock = null;
    };
    const paint = (next, notify = false, escape = false, opener = null) => {
        if (disposed || next === open) return;
        open = next;
        const ticket = ++generation;
        for (const trigger of triggers()) trigger.setAttribute('aria-expanded', String(open));
        for (const el of elements) {
            el.hidden = false;
            el.inert = !open;
            el.dataset.state = open ? 'open' : 'closed';
        }
        if (open) {
            opener ??= triggers()[0] ?? doc.activeElement;
            const parent = doc.getElementById(config.parent) ?? opener?.closest('[aria-modal=true]');
            openers.set(panel, { element: panel, opener, parent: openers.get(parent) });
            if (config.lockScroll) lock = lockBodyScroll();
            if (config.trap) trap = createFocusTrap(panel);
            if (!panel.contains(doc.activeElement)) panel.focus({ preventScroll: true });
        } else {
            // Portalled children are siblings. Close the whole branch before
            // collecting the exit animations, in the same browser turn.
            for (const child of browserDialogs.values())
                if (child.parent === panel.id) child.close();
            release();
            restoreOpener(panel);
            void waitForExit(panel).then(() => {
                if (!disposed && ticket === generation)
                    for (const el of elements) el.hidden = true;
            });
        }
        if (notify) report(open, escape);
    };
    const click = event => {
        const target = event.target.closest('button, [aria-controls], [data-neo-dialog-close]');
        if (target?.matches(':disabled,[aria-disabled="true"]')) return;
        if (target?.getAttribute('aria-controls') === panel.id)
            paint(!open, true, false, target);
        else if (open && (target?.dataset.neoDialogClose === panel.id ||
            (event.target === overlay && overlay?.dataset.neoDismiss === 'true')))
            paint(false, true);
    };
    const keydown = event => {
        if (event.key !== 'Escape' || event.defaultPrevented || !open) return;
        event.preventDefault();
        event.stopPropagation();
        if (config.escape) paint(false, true, true);
        else if (config.notifyEscape) report(true, true);
    };
    const observer = new MutationObserver(() => {
        const previous = config;
        config = read();
        if (config.version !== previous.version) paint(config.open);
    });
    const controller = {
        panel, get parent() { return config.parent; },
        close() { paint(false, true); },
        dispose() {
            if (disposed) return;
            disposed = true;
            observer.disconnect();
            doc.removeEventListener('click', click, true);
            panel.removeEventListener('keydown', keydown);
            overlay?.removeEventListener('mousedown', retainFocus);
            release();
            if (open) restoreOpener(panel);
            browserDialogs.delete(panel.id);
            if (!browserDialogs.size) { removalObserver?.disconnect(); removalObserver = null; }
        }
    };
    browserDialogs.get(panel.id)?.dispose();
    browserDialogs.set(panel.id, controller);
    if (!removalObserver) {
        removalObserver = new MutationObserver(() => {
            for (const entry of browserDialogs.values()) if (!entry.panel.isConnected) entry.dispose();
        });
        removalObserver.observe(doc.body, { childList: true, subtree: true });
    }
    observer.observe(panel, { attributeFilter: ['data-neo-dialog-config'] });
    doc.addEventListener('click', click, true);
    panel.addEventListener('keydown', keydown);
    overlay?.addEventListener('mousedown', retainFocus);
    for (const trigger of triggers()) trigger.setAttribute('aria-expanded', 'false');
    panel.dataset.neoDialogReady = '';
    paint(config.open);
    return controller;
}
