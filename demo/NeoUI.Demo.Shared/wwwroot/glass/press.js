// Growth, directional stretch and spring response adapted from Glisse press.ts.
// MIT © 2026 Kelvin Zhang. Full notice in GLISSE-LICENSE.txt.
import { createSpring } from './spring.js';

// Popup positioning uses the stationary control. Only the decorative sheet
// needs the pose of its glass at the instant the portal is ready.
const popupPresses = new WeakMap();
export function takePopupPress(trigger, anchor) {
    return popupPresses.get(trigger)?.(anchor) ?? anchor;
}

const rest = [1, 1, 0, 0];
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));

// Read inherited settings once per gesture. No layout reads while dragging.
function response(button, pointerType) {
    const style = getComputedStyle(button);
    const read = (key, fallback, min = 0, max = 1) => {
        const n = parseFloat(style.getPropertyValue('--press-' + key));
        return Number.isFinite(n) ? clamp(n, min, max) : fallback;
    };
    const preview = style.getPropertyValue('--press-profile').trim();
    const touch = preview ? preview === 'Touch' : pointerType === 'touch' || pointerType === 'pen';
    const profile = touch ? 'touch-' : 'mouse-';
    const slow = read('slow', 1, 1, 4);
    // Stretch time without changing the spring's damping ratio.
    const spring = (k, d, stiffness, damping) => [
        read(profile + k, stiffness, 100, 900) / (slow * slow),
        read(profile + d, damping, 8, 60) / slow
    ];
    return {
        grow: read(profile + 'grow', touch ? 15 : 6, 0, 24),
        press: spring('k', 'd', touch ? 515 : 418, touch ? 27 : 29),
        release: spring('return', 'settle', touch ? 250 : 230, touch ? 12 : 24),
        elasticity: read('stretch', 1) * read('elasticity', 100, 0, 200) / 100,
        extension: read('extension', 6, 0, 14),
        travel: read('travel', 8, 0, 16),
        track: read('track', 1)
    };
}

export function mountButtonPress(button, face) {
    const events = new AbortController();
    const options = { signal: events.signal };
    const quiet = matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
    const popup = button.hasAttribute('aria-haspopup');
    const disabled = () => button.matches(':disabled,[aria-disabled="true"]');
    let held = null, releaseTimer = 0;
    const values = [...rest];
    // Both the glass and the foreground inherit this pose. Keep the button
    // itself stationary for hit testing, focus and popup positioning.
    function paint() {
        const [sx, sy, x, y] = values;
        if (sx === 1 && sy === 1 && !x && !y) button.style.removeProperty('--press-transform');
        else button.style.setProperty('--press-transform', `translate(${x}px,${y}px) scale(${sx},${sy})`);
    }
    const springs = rest.map((v, i) => createSpring(v, 418, 29, n => values[i] = n, paint));
    function target(next, tuning, instant = false) {
        springs.forEach((spring, index) => {
            spring.tune(...tuning);
            spring.set(next[index], instant);
        });
    }

    function illuminate(point, rect, track) {
        const x = point && track ? clamp(point.clientX - rect.left, 0, rect.width) + 'px' : '50%';
        const y = point && track ? clamp(point.clientY - rect.top, 0, rect.height) + 'px' : '50%';
        face.style.setProperty('--glass-contact-x', x);
        face.style.setProperty('--glass-contact-y', y);
    }

    function move(point) {
        if (held?.id !== point.pointerId) return;
        const { rect, feel, x, y, base } = held;
        illuminate(point, rect, feel.track);
        if (quiet.matches || !feel.elasticity) return;
        const dx = point.clientX - x, dy = point.clientY - y;
        const distance = Math.hypot(dx, dy);
        const nx = dx / (distance || 1), ny = dy / (distance || 1);
        // Travel saturates, even outside the hit area. Reciprocal scaling
        // preserves area and passes smoothly through a diagonal pull.
        const pull = distance * feel.elasticity;
        const amount = pull / (pull + Math.min(rect.width, rect.height));
        const stretch = 1 + amount * Math.min(.22, feel.extension / Math.min(rect.width, rect.height))
            * Math.abs(Math.abs(nx) - Math.abs(ny));
        const scale = Math.abs(nx) > Math.abs(ny) ? stretch : 1 / stretch;
        const shift = amount * feel.travel;
        target([base * scale, base / scale, nx * shift, ny * shift], feel.press);
    }

    function begin(id, point) {
        if (releaseTimer) release();
        if (held || disabled() || (popup && button.getAttribute('aria-expanded') === 'true')) return;
        const rect = button.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const feel = response(button, point?.pointerType);
        const base = 1 + Math.min(.20, feel.grow / Math.max(rect.width, rect.height));
        held = { id, rect, feel, base, start: performance.now(), x: point?.clientX, y: point?.clientY };
        illuminate(point, rect, feel.track);
        face.toggleAttribute('data-pressed', true);
        if (!quiet.matches) target([base, base, 0, 0], feel.press);
        // Leave native click targeting, pointer capture and page scrolling alone.
        if (point) window.addEventListener('pointermove', move, { ...options, passive: true });
    }

    // A tap can finish before the first frame. Hold only the paint, never
    // the click or focus change. Cancellation bypasses this short tail.
    function finish() {
        window.removeEventListener('pointermove', move);
        const delay = (typeof held.id === 'string' ? 120 : 80) - (performance.now() - held.start);
        if (delay > 0 && !quiet.matches) releaseTimer = setTimeout(release, delay);
        else release();
    }

    function endContact() {
        clearTimeout(releaseTimer);
        releaseTimer = 0;
        if (!held) return;
        held = null;
        window.removeEventListener('pointermove', move);
        face.removeAttribute('data-pressed');
    }

    function release() {
        if (!held) return;
        const { feel } = held;
        endContact();
        target(rest, feel.release, quiet.matches);
    }

    function handoff(anchor) {
        endContact();
        if (quiet.matches || values.every((v,i) => v === rest[i])) {
            // A tap can open the menu before the first spring frame.
            target(rest, [418, 29], true);
            return anchor;
        }
        const [sx, sy, dx, dy] = values;
        const width = anchor.width * sx, height = anchor.height * sy;
        const left = anchor.left + dx + (anchor.width - width) / 2;
        const top = anchor.top + dy + (anchor.height - height) / 2;
        // Stop momentum from carrying the trigger past its resting size.
        // The popup takes over the expansion on this same frame.
        springs.forEach((spring, i) => {
            spring.tune(1600, 80);
            spring.set(rest[i], false, 0);
        });
        return { left, top, width, height, right:left+width, bottom:top+height };
    }

    if (popup) popupPresses.set(button, handoff);
    button.addEventListener('pointermove', event => {
        if (!held && !event.buttons && event.pointerType === 'mouse' && !disabled()) {
            const track = getComputedStyle(button).getPropertyValue('--press-track').trim() !== '0';
            illuminate(event, button.getBoundingClientRect(), track);
        }
    }, options);
    button.addEventListener('pointerdown', event => {
        if (event.isPrimary && event.button === 0) begin(event.pointerId, event);
    }, options);
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        window.addEventListener(name, event => {
            if (held?.id !== event.pointerId) return;
            if (name === 'pointerup') finish();
            else if (!releaseTimer) release();
        }, { ...options, capture: true });
    }
    button.addEventListener('keydown', event => {
        if (event.key === 'Escape') release();
        if (!event.repeat && (event.key === ' ' || event.key === 'Enter')) begin(event.key);
    }, options);
    window.addEventListener('keyup', event => {
        if (held?.id === event.key) finish();
    }, { ...options, capture: true });
    button.addEventListener('blur', release, options);
    window.addEventListener('blur', release, options);
    document.addEventListener('visibilitychange', () => { if (document.hidden) release(); }, options);
    quiet.addEventListener('change', () => {
        if (quiet.matches) target(rest, [418, 29], true);
    }, options);
    const observer = new MutationObserver(() => { if (disabled()) release(); });
    observer.observe(button, { attributes: true, attributeFilter: ['disabled', 'aria-disabled'] });

    return () => {
        clearTimeout(releaseTimer);
        if (popup) popupPresses.delete(button);
        events.abort();
        observer.disconnect();
        springs.forEach(s => s.stop());
        face.removeAttribute('data-pressed');
        button.style.removeProperty('--press-transform');
        face.style.removeProperty('--glass-contact-x');
        face.style.removeProperty('--glass-contact-y');
    };
}
