// The custom element owns only decorative descendants. Blazor retains the
// native button, accessible content, state and all activation events.
import { createGlassSurface } from './surface.js';
import { mount, update, refresh, cleanup } from './renderer.js';
import { createFrameTask } from './frames.js';

const renderer = { mount, update, refresh, cleanup };

// Read the same inherited theme as the CSS face, only on mount or theme changes.
// Empty tokens before stylesheet load retain the CSS fallback.
function optics(face) {
    const css = getComputedStyle(face);
    const token = name => css.getPropertyValue('--neo-liquid-' + name).trim();
    const number = (name, fallback, min, max) => {
        const value = parseFloat(token(name));
        return Number.isFinite(value) ? Math.max(min, Math.min(value, max)) : fallback;
    };
    const engine = token('renderer');
    const night = face.closest('[data-palette]')?.dataset.palette;
    const dark = night ? night === 'dark' : !!face.closest('.dark');
    const depth = number('depth', 55, 5, 100);
    return {
        control: true, interactive: true, enhanced: true, surfaceOnly: true,
        renderer: ['webgl', 'css'].includes(engine) ? engine : 'auto',
        quality: token('quality') === 'advanced' ? 'advanced' : 'standard',
        adaptivePalette: number('adaptive-contrast', 0, 0, 1) ? (dark ? 'dark' : 'light') : null,
        rimWidth: number('rim-width', 8, 0, 32),
        edgeContrast: number('edge-contrast', 1, 0, 1) * (dark ? -1 : 1),
        bend: number('bend', 170, -100, 300) / 100 * (depth / 55),
        zoom: number('zoom', 129, 100, 200) / 100,
        saturation: number('saturation', 120, 50, 180),
        dispersion: number('dispersion', 140, 0, 300) / 100,
        squircle: number('squircle', 0, 0, 100) / 100,
        lensBlur: number('frost', 4, 0, 12)
    };
}

if (globalThis.customElements && !customElements.get('neo-material-face')) {
    // A long gallery can contain hundreds of controls. Keep distant ones on
    // CSS until they approach the viewport. An upgraded face stays mounted.
    const near = globalThis.IntersectionObserver && new IntersectionObserver(entries => {
        for (const {target, isIntersecting} of entries) {
            if (!isIntersecting || !target.isConnected) continue;
            near.unobserve(target);
            target.activate();
        }
    }, {rootMargin:'160px'});
    customElements.define('neo-material-face', class extends HTMLElement {
        connectedCallback() {
            if (near) near.observe(this);
            else this.activate();
        }

        activate() {
            const owner = this.parentElement;
            if (this.task || !owner?.matches('button,[data-neo-selection]')) return;
            const bar = owner.hasAttribute('data-neo-selection');
            let ready = !bar;
            const task = this.task = createFrameTask(() => {
                if (!ready) return;
                const settings = optics(this);
                settings.interactive = !bar;
                settings.surfaceOnly = !this.features;
                return () => {
                    this.binding ??= createGlassSurface(this, this.features ? {
                        ...renderer, mount:(element, options) => mount(element, options, this.features)
                    } : renderer);
                    this.binding.update(settings);
                };
            });
            // Mount once, even if a theme changes while the module is loading.
            // On failure retain ordinary selection and the base material.
            if (bar) import('./selection-overlay.js').then(({selectionFeatures}) => {
                if (this.task !== task || !this.isConnected) return;
                this.features = selectionFeatures(owner, this, host => createGlassSurface(host, renderer));
            }).catch(() => {}).finally(() => {
                ready = true;
                task.wake();
            });
            // Restrict invalidation to this inheritance chain. In particular,
            // pointer animation writes --press-transform on the button itself.
            this.theme = new MutationObserver(records => {
                if (records.some(r => r.target !== owner || r.attributeName !== 'style' ||
                    (!owner.style.getPropertyValue('--press-transform') && !r.oldValue?.includes('--press-transform'))))
                    this.task.wake();
            });
            for (let el = owner; el; el = el.parentElement) {
                this.theme.observe(el, {attributeFilter:['style','class','data-palette'], attributeOldValue:el === owner});
            }
            if (ready) task.wake();
        }

        disconnectedCallback() {
            near?.unobserve(this);
            this.theme?.disconnect();
            this.task?.destroy();
            this.binding?.destroy();
            this.features?.destroy();
            this.features = this.theme = this.task = this.binding = null;
        }
    });
}
