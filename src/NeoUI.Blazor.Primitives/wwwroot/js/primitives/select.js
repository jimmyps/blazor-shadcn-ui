// Select primitive utilities for keyboard navigation, scroll and focus management
// Uses JavaScript-based keyboard handling to avoid race conditions with Blazor rendering

/**
 * Storage for active keyboard handlers by content ID
 */
const activeHandlers = new Map();

/**
 * Gets select option items in DOM order within a container.
 * @param {HTMLElement} container - The select content container element
 * @returns {HTMLElement[]} Array of option elements in DOM order
 */
function getOptionsInDomOrder(container) {
    if (!container) return [];
    return Array.from(container.querySelectorAll('[role="option"]'));
}

/**
 * Gets enabled (not disabled) options in DOM order.
 * @param {HTMLElement} container - The select content container element
 * @returns {HTMLElement[]} Array of enabled option elements in DOM order
 */
function getEnabledOptions(container) {
    return getOptionsInDomOrder(container).filter(item =>
        item.getAttribute('data-disabled') !== 'true' &&
        item.getAttribute('aria-disabled') !== 'true'
    );
}

/**
 * Gets the currently focused option index.
 * @param {HTMLElement} container - The select content container
 * @returns {number} Index of focused option, or -1 if none
 */
function getFocusedIndex(container) {
    const items = getEnabledOptions(container);
    return items.findIndex(item => item.getAttribute('data-focused') === 'true');
}

/**
 * Scrolls an element into view within a scrollable container, without scrolling the page.
 * @param {HTMLElement} element - The element to scroll into view
 * @param {HTMLElement} container - The scroll container
 * @param {boolean} center - Whether to center the item in the container
 */
function scrollIntoContainerView(element, container, center = false) {
    if (!element || !container) return;

    // Calculate the element's position relative to the container's scroll position
    const elementTop = element.offsetTop;
    const elementHeight = element.offsetHeight;
    const containerScrollTop = container.scrollTop;
    const containerHeight = container.clientHeight;

    if (center) {
        // Center the element in the container
        const targetScrollTop = elementTop - (containerHeight / 2) + (elementHeight / 2);
        container.scrollTop = Math.max(0, targetScrollTop);
    } else {
        // Scroll only if element is outside visible area
        if (elementTop < containerScrollTop) {
            // Element is above visible area
            container.scrollTop = elementTop;
        } else if (elementTop + elementHeight > containerScrollTop + containerHeight) {
            // Element is below visible area
            container.scrollTop = elementTop + elementHeight - containerHeight;
        }
    }
}

/**
 * Sets focus visual indicator on an option.
 * @param {HTMLElement} container - The select content container
 * @param {number} index - Index of the option to focus
 * @param {boolean} center - Whether to center the item in the container (for initial selection)
 */
function setFocusedOption(container, index, center = false) {
    const items = getEnabledOptions(container);

    // Leave unchanged rows alone, including the active row on reopen.
    for (const item of items) {
        const value = item === items[index] ? 'true' : 'false';
        if (item.getAttribute('data-focused') !== value) item.setAttribute('data-focused', value);
    }

    // Set focus on target item
    if (index >= 0 && index < items.length) {
        if (items[index].id) container.setAttribute('aria-activedescendant', items[index].id);
        // Use container-aware scrolling to avoid scrolling the page
        scrollIntoContainerView(items[index], container, center);
    }
}

/**
 * Navigates to the next option.
 * @param {HTMLElement} container - The select content container
 * @param {boolean} loop - Whether to loop from last to first
 */
function navigateNext(container, loop = true) {
    const items = getEnabledOptions(container);
    if (items.length === 0) return;

    const currentIndex = getFocusedIndex(container);
    let nextIndex;

    if (currentIndex === -1) {
        nextIndex = 0;
    } else if (currentIndex === items.length - 1) {
        nextIndex = loop ? 0 : currentIndex;
    } else {
        nextIndex = currentIndex + 1;
    }

    setFocusedOption(container, nextIndex);
}

/**
 * Navigates to the previous option.
 * @param {HTMLElement} container - The select content container
 * @param {boolean} loop - Whether to loop from first to last
 */
function navigatePrevious(container, loop = true) {
    const items = getEnabledOptions(container);
    if (items.length === 0) return;

    const currentIndex = getFocusedIndex(container);
    let prevIndex;

    if (currentIndex === -1) {
        prevIndex = items.length - 1;
    } else if (currentIndex === 0) {
        prevIndex = loop ? items.length - 1 : 0;
    } else {
        prevIndex = currentIndex - 1;
    }

    setFocusedOption(container, prevIndex);
}

/**
 * Navigates to the first option.
 * @param {HTMLElement} container - The select content container
 */
function navigateFirst(container) {
    setFocusedOption(container, 0);
}

/**
 * Navigates to the last option.
 * @param {HTMLElement} container - The select content container
 */
function navigateLast(container) {
    const items = getEnabledOptions(container);
    setFocusedOption(container, items.length - 1);
}

/**
 * Selects the currently focused option by triggering its click handler.
 * @param {HTMLElement} container - The select content container
 */
function selectFocusedOption(container) {
    const items = getEnabledOptions(container);
    const focusedIndex = getFocusedIndex(container);

    if (focusedIndex >= 0 && focusedIndex < items.length) {
        items[focusedIndex].click();
    }
}

/**
 * Sets up keyboard navigation for a select content element.
 * This is called from Blazor when the select opens.
 * @param {string} contentId - The ID of the select content element
 * @param {object} dotNetRef - Reference to the Blazor component for callbacks
 * @returns {object} Cleanup object with dispose method
 */
export function setupKeyboardNavigation(contentId, dotNetRef, autofocus = true) {
    const container = document.getElementById(contentId);
    if (!container) {
        return { dispose: () => {} };
    }

    // Clean up any existing handler for this content
    if (activeHandlers.has(contentId)) {
        activeHandlers.get(contentId).dispose();
    }

    const handleKeyDown = async (e) => {
        switch (e.key) {
            case 'ArrowDown':
                e.preventDefault();
                navigateNext(container, true);
                break;

            case 'ArrowUp':
                e.preventDefault();
                navigatePrevious(container, true);
                break;

            case 'Home':
                e.preventDefault();
                navigateFirst(container);
                break;

            case 'End':
                e.preventDefault();
                navigateLast(container);
                break;

            case 'Enter':
            case ' ':
                e.preventDefault();
                selectFocusedOption(container);
                break;

            case 'Escape':
                e.preventDefault();
                if (dotNetRef) {
                    await dotNetRef.invokeMethodAsync('HandleEscapeKey');
                }
                break;

            case 'Tab':
                if (dotNetRef) {
                    await dotNetRef.invokeMethodAsync('HandleTabKey');
                }
                break;
        }
    };

    // Attach the handler to the container
    container.addEventListener('keydown', handleKeyDown);

    // Focus the container so it receives keyboard events
    // Use requestAnimationFrame to ensure focus happens after Blazor's event handling completes
    const focusContainer = () => {
        container.focus({ preventScroll: true });

        // If focus didn't take, try again with a small delay
        if (document.activeElement !== container) {
            setTimeout(() => {
                container.focus({ preventScroll: true });
            }, 10);
        }
    };

    // Use double rAF to ensure we're past any pending Blazor updates
    if (autofocus) requestAnimationFrame(() => {
        requestAnimationFrame(focusContainer);
    });

    const cleanup = {
        dispose: () => {
            container.removeEventListener('keydown', handleKeyDown);
            activeHandlers.delete(contentId);
        }
    };

    activeHandlers.set(contentId, cleanup);
    return cleanup;
}

/**
 * Cleans up keyboard navigation for a select content element.
 * @param {string} contentId - The ID of the select content element
 */
export function cleanupKeyboardNavigation(contentId) {
    if (activeHandlers.has(contentId)) {
        activeHandlers.get(contentId).dispose();
    }
}

/**
 * Focuses the select content element.
 * @param {string} contentId - The ID of the select content element
 */
export function focusContent(contentId) {
    const contentElement = document.getElementById(contentId);
  if (contentElement) {
      // Delay to ensure Blazor render cycle completes and DOM is fully updated
      // before attempting to focus, preventing focus race conditions
      setTimeout(() => {
        contentElement.focus({ preventScroll: true });
      }, 10);
    }
}

/**
 * Scrolls an item into view within its scroll container (not the page).
 * @param {string} itemId - The ID of the item element
 * @param {boolean} instant - Whether to scroll instantly (no animation) - unused, kept for API compatibility
 * @param {boolean} center - Whether to center the item in the container
 */
export function scrollItemIntoView(itemId, instant = false, center = true) {
    const itemElement = document.getElementById(itemId);
    if (!itemElement) return;

    // Find the scroll container (the listbox or its scrollable parent)
    const container = itemElement.closest('[role="listbox"]') || itemElement.parentElement;
    if (container) {
        scrollIntoContainerView(itemElement, container, center);
    }
}

/**
 * Focuses an element with preventScroll option.
 * @param {HTMLElement} element - The element to focus
 */
export function focusElementWithPreventScroll(element) {
    if (element) {
        setTimeout(() => {
            element.focus({ preventScroll: true });
        }, 10);
    }
}

/**
 * Focuses the initially selected or first option.
 * @param {string} contentId - The ID of the select content element
 * @param {string} selectedValue - The currently selected value (optional)
 */
export function focusInitialOption(contentId, selectedValue) {
    const container = document.getElementById(contentId);
    if (!container) return;

    const items = getEnabledOptions(container);
    if (items.length === 0) return;

    // Try to find and focus the selected item by aria-selected attribute
    let targetIndex = 0;
    const selectedIndex = items.findIndex(item =>
        item.getAttribute('aria-selected') === 'true'
    );
    if (selectedIndex >= 0) {
        targetIndex = selectedIndex;
    }

    // Use center=true to show context around the selected item
    setFocusedOption(container, targetIndex, true);
}

// For a mounted Blazor listbox only the presentation follows the rendered
// open command locally. Item clicks, dismissal and values still go to Blazor.
export async function watchSelect(wrapper, bridge) {
    const [positioning, outside] = await Promise.all([import('./positioning.js'), import('./click-outside.js')]);
    const list = wrapper.querySelector('[role=listbox]');
    if (!list || !wrapper.isConnected) return { dispose() {} };
    let generation = 0, placement, clicks, keys, visible = false;
    const paint = show => {
        visible = show;
        wrapper.inert = !show;
        wrapper.style.visibility = show ? 'visible' : 'hidden';
        wrapper.style.opacity = show ? '1' : '0';
        wrapper.style.pointerEvents = show ? 'auto' : 'none';
        list.dataset.state = show ? 'open' : 'closed';
        list.setAttribute('aria-hidden', String(!show));
        wrapper.dispatchEvent(new CustomEvent(show ? 'neoui:visible' : 'neoui:hidden', { bubbles: true }));
    };
    const reset = () => {
        generation++;
        placement?.apply();
        clicks?.dispose();
        keys?.dispose();
        placement = clicks = keys = null;
    };
    const sync = async () => {
        reset();
        const ticket = generation;
        const { options, position } = JSON.parse(wrapper.dataset.neoBrowserConfig);
        const anchor = document.getElementById(options.triggerId);
        if (!options.open || !anchor) {
            if (visible && list.contains(document.activeElement)) anchor?.focus({preventScroll:true});
            list.removeAttribute('aria-activedescendant');
            paint(false);
            return;
        }
        const stale = () => generation !== ticket || !wrapper.isConnected || !anchor.isConnected;
        try {
            const result = await positioning.computePosition(anchor, wrapper, position);
            if (stale()) return;
            positioning.applyPosition(wrapper, result, false);
            const handle = await positioning.autoUpdate(anchor, wrapper, position, { positioned: true });
            if (stale()) { handle.apply(); return; }
            placement = handle;
            clicks = outside.onClickOutsideByIds(list.id, bridge, 'HandleClickOutside', anchor.id);
            keys = setupKeyboardNavigation(list.id, bridge, false);
            if (!visible) {
                paint(true);
                focusInitialOption(list.id);
                list.focus({ preventScroll: true });
            }
        } catch (error) {
            if (stale()) return;
            reset();
            paint(false);
            console.error('Select positioning failed', error);
            await bridge.invokeMethodAsync('HandleClickOutside');
        }
    };
    // Use the same active descendant as keyboard navigation. Hover must not
    // scroll the list, invoke a value callback or rerender the portal.
    const hover = event => {
        if (!visible || event.pointerType === 'touch') return;
        const item = event.target.closest('[role="option"]');
        if (!item || item.closest('[role="listbox"]') !== list || item.contains(event.relatedTarget) ||
            item.matches('[aria-disabled="true"],[data-disabled="true"]') ||
            list.getAttribute('aria-activedescendant') === item.id) return;
        for (const previous of list.querySelectorAll('[role="option"][data-focused="true"]'))
            previous.dataset.focused = 'false';
        item.dataset.focused = 'true';
        list.setAttribute('aria-activedescendant', item.id);
    };
    list.addEventListener('pointerover', hover);
    const observer = new MutationObserver(sync);
    observer.observe(wrapper, { attributeFilter: ['data-neo-browser-config'] });
    await sync();
    return { dispose() {
        list.removeEventListener('pointerover', hover);
        observer.disconnect();
        reset();
    } };
}
