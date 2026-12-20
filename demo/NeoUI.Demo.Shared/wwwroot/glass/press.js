// Spring tuning and press growth from Glisse press.ts, MIT © 2026 Kelvin Zhang.
// The complete upstream notice ships alongside this module in GLISSE-LICENSE.txt.
import { createSpring } from './spring.js';

export function mountButtonPress(button, face) {
    const events = new AbortController();
    const options = { signal: events.signal };
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    let held = null;
    let touch = false;
    const spring = createSpring(1, 418, 29, scale => {
        face.style.setProperty('--glass-press-scale', String(scale));
    });

    function begin(input, isTouch, point) {
        if (held !== null || button.matches(':disabled,[aria-disabled="true"]')) return;
        const rect = button.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        held = input;
        touch = isTouch;
        face.style.setProperty('--glass-contact-x', point ? (point.clientX - rect.left) + 'px' : '50%');
        face.style.setProperty('--glass-contact-y', point ? (point.clientY - rect.top) + 'px' : '50%');
        face.toggleAttribute('data-pressed', true);
        if (!reducedMotion.matches) {
            spring.tune(touch ? 515 : 418, touch ? 27 : 29);
            spring.set(1 + (touch ? 15 : 6) / rect.width);
        }
    }

    function release() {
        if (held === null) return;
        held = null;
        face.removeAttribute('data-pressed');
        spring.tune(touch ? 250 : 230, touch ? 12 : 24);
        spring.set(1, reducedMotion.matches);
    }

    button.addEventListener('pointerdown', event => {
        if (event.isPrimary && event.button === 0) begin(event.pointerId, event.pointerType === 'touch', event);
    }, options);
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        window.addEventListener(name, event => {
            if (held === event.pointerId) release();
        }, { ...options, capture: true });
    }
    button.addEventListener('keydown', event => {
        if (event.key === 'Escape') release();
        if (!event.repeat && (event.key === ' ' || event.key === 'Enter')) begin(event.key, false);
    }, options);
    window.addEventListener('keyup', event => {
        if (held === event.key) release();
    }, { ...options, capture: true });
    button.addEventListener('blur', release, options);
    window.addEventListener('blur', release, options);
    document.addEventListener('visibilitychange', () => { if (document.hidden) release(); }, options);
    reducedMotion.addEventListener('change', () => {
        if (reducedMotion.matches) spring.set(1, true);
    }, options);
    const disabled = new MutationObserver(() => {
        if (button.matches(':disabled,[aria-disabled="true"]')) release();
    });
    disabled.observe(button, { attributes: true, attributeFilter: ['disabled', 'aria-disabled'] });

    return () => {
        events.abort();
        disabled.disconnect();
        spring.stop();
        face.removeAttribute('data-pressed');
        for (const name of ['--glass-press-scale', '--glass-contact-x', '--glass-contact-y']) {
            face.style.removeProperty(name);
        }
    };
}
