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
export function initializeKeyboardHandler(elementId, closeOnEscape, dotNetRef) {
    const element = document.getElementById(elementId);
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
    dialogKeyHandlers.set(elementId, { keydownHandler, element, scrim });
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
    // Skip triggers inside closing dialogs. A child-only dismissal still
    // restores its own trigger in the open parent.
    let target = openers.get(element);
    while (target.parent?.element.inert) target = target.parent;
    const opener = target.opener;
    if ((element.dataset.neoDialog || element.classList.contains('neo-dialog-motion')) && opener?.isConnected &&
        (document.activeElement === document.body || element.contains(document.activeElement))) {
        opener.focus({preventScroll:true});
    }
}
