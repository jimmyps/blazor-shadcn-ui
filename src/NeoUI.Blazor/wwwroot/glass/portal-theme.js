// Read inherited values at the declaration site, before any portal writes.
// Do not copy geometry or transient interaction styles from the trigger.
export function portalTokens(anchor) {
    const source = getComputedStyle(anchor);
    const tokens = new Map();
    for (const name of Array.from(source)) {
        if (name.startsWith('--neo-liquid-') || name.startsWith('--neo-light-') ||
            name.startsWith('--neo-shadow-') || /^--(background|foreground|card|popover|muted|accent|primary|secondary|destructive|ring|border|input)(-foreground)?$/.test(name))
            tokens.set(name, source.getPropertyValue(name));
    }
    return tokens;
}

export function applyTokens(style, previous, next) {
    for (const name of previous.keys()) if (!next.has(name)) style.removeProperty(name);
    for (const [name, value] of next) if (previous.get(name) !== value) style.setProperty(name, value);
    return next;
}

export function palette(anchor) {
    return anchor.closest('[data-palette]')?.dataset.palette || (anchor.closest('.dark') ? 'dark' : 'light');
}
