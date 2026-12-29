// The custom element owns only decorative descendants. Blazor retains the
// native button, accessible content, state and all activation events.
import { createGlassSurface } from './surface.js';
import { mount, update, refresh, cleanup } from './renderer.js';
import { mountButtonPress } from './press.js';
import { createFrameTask } from './frames.js';

const renderer = { mount, update, refresh, cleanup };

// Read the same inherited theme as the CSS face, only on mount or theme changes.
// Empty tokens before stylesheet load retain the CSS fallback.
function optics(face, css = getComputedStyle(face), lifted = false) {
    const token = name => css.getPropertyValue('--neo-liquid-' + name).trim();
    const number = (name, fallback, min, max) => {
        const value = parseFloat(token(name));
        return Number.isFinite(value) ? Math.max(min, Math.min(value, max)) : fallback;
    };
    const engine = token('renderer');
    const night = face.closest('[data-palette]')?.dataset.palette;
    const dark = night ? night === 'dark' : !!face.closest('.dark');
    const depth = number('depth', 55, 5, 100);
    const taper = number('rim-taper', 1, 0, 1);
    const rimWidth = number('rim-width', 10, 0, 32);
    const adaptive = taper && rimWidth && engine !== 'css' && token('adaptive-rim') === '1' && number('crystal-rim', 1, 0, 1);
    const white = adaptive ? number('rim-white', .32, 0, 1) : 1;
    return {
        control: true, interactive: true, enhanced: true, surfaceOnly: true,
        renderer: ['webgl', 'css'].includes(engine) ? engine : 'auto',
        quality: token('quality') === 'advanced' ? 'advanced' : 'standard',
        tintContrast: dark || !rimWidth || engine === 'css' ? 0 : number('tint-contrast', 90, 0, 100) / 100,
        adaptivePalette: number('adaptive-contrast', 0, 0, 1) ? (dark ? 'dark' : 'light') : null,
        lift: lifted ? {
            zoom: number('lift-zoom', 122, 100, 160) / 100,
            rimWidth: number('lift-rim-width', 10, 1, 18)
        } : null,
        // Match the tapered CSS glint. Reserve part of its brightness for
        // white, sharing the remaining color budget between both renderers.
        crystal: white < 1 ? {
            dark, white,
            gain: number('rim-chroma', 100, 0, 200) / 100 * (dark ? .85 : .96) / (1 - white),
            headroom: dark ? 2.05 : 1,
            power: Math.min(1, number('rim', 35, 0, 100) / 100 * number('rim-light', 1.4, 0, 2) * (dark ? .89 : 1.62)),
            reach: number('rim-reach', 90, 1, 90),
            bottom: 1 - number('rim-bottom-reduction', 20, 0, 75) / 100,
            lip: dark ? Math.min(3, Math.max(1.5, rimWidth * .26)) : Math.min(4, Math.max(1.75, rimWidth * .34))
        } : null,
        rimTaper: taper ? (dark ? 'dark' : 'light') : null,
        rimWidth,
        edgeContrast: number('edge-contrast', 1, 0, 1) * (dark ? -1 : 1),
        bend: number('bend', 200, -100, 300) / 100 * (depth / 55),
        zoom: number('zoom', 150, 100, 200) / 100,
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
            if (this.hasAttribute('data-dialog')) {
                const ticket = this.ticket = {};
                import('./dialog.js').then(({bindDialog}) => {
                    if (this.isConnected && ticket === this.ticket) {
                        this.releaseDialog = bindDialog(this);
                        this.activate();
                    }
                }).catch(() => { /* Keep CSS frost and the native dialog. */ });
                return;
            }
            if (this.hasAttribute('data-panel')) {
                const ticket = this.ticket = {};
                import('./panel.js').then(({mountPanel}) => {
                    if (this.isConnected && ticket === this.ticket)
                        this.releasePanel = mountPanel(this, renderer, optics);
                }).catch(() => { /* retain CSS frost and native floating behavior */ });
                return;
            }
            if (near) near.observe(this);
            else this.activate();
        }

        activate() {
            const owner = this.parentElement;
            if (this.task || !owner?.matches('button,[data-neo-selection],[data-neo-chrome]')) return;
            const button = owner.matches('button');
            const grouped = button && owner.matches('[data-slot=button-group] > button');
            if (grouped) this.releasePress = mountButtonPress(owner,this);
            const bar = owner.hasAttribute('data-neo-selection');
            let ready = !bar;
            const task = this.task = createFrameTask(() => {
                if (!ready) return;
                const css = getComputedStyle(this);
                const style = button && css.getPropertyValue('--neo-liquid-press-style').trim();
                const recessed = style === 'recessed' ||
                    (style !== 'elastic' && owner.matches('[data-neo-popup][role=combobox]'));
                // Grouped buttons share their parent's renderer but keep individual feedback.
                if (grouped) return () => this.toggleAttribute('data-recessed', recessed);
                // Fit once on press and restore on release. The spring can
                // transform that surface without resampling CSS on every frame.
                this.pressLens = button && !recessed && css.getPropertyValue('--neo-liquid-press-lens').trim() === '1';
                const pressed = this.pressLens && this.hasAttribute('data-pressed');
                const settings = optics(this, css, bar || pressed);
                this.adaptive = !!settings.crystal || settings.tintContrast > 0;
                this.pressTint = this.adaptive && !!css.getPropertyValue('--neo-liquid-pressed-tint').trim();
                if (pressed && settings.rimWidth > 0 && settings.renderer !== 'css')
                    Object.assign(settings, settings.lift);
                // Use the panel size budget without portal or morph behavior.
                settings.panel = owner.dataset.neoChrome === 'card';
                settings.interactive = button;
                settings.surfaceOnly = !this.features;
                return () => {
                    if (button) this.toggleAttribute('data-recessed', recessed);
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
            const scope = ['style','class','data-palette'];
            this.theme = new MutationObserver(records => {
                const changed = records.some(({target,attributeName,oldValue}) => {
                    if (target === this) return this.pressLens || this.pressTint;
                    // A drawer height write changes geometry only. Refit the face once at rest.
                    if (attributeName === 'style' && target.hasAttribute('data-neo-resizing')) return false;
                    if (target !== owner) return true;
                    if (attributeName !== 'style') return this.adaptive || scope.includes(attributeName);
                    return !owner.style.getPropertyValue('--press-transform') && !oldValue?.includes('--press-transform');
                });
                if (changed) this.task.wake();
            });
            if (button && !grouped) this.theme.observe(this,{attributeFilter:['data-pressed']});
            this.theme.observe(owner, {attributeFilter:[...scope,'aria-pressed','aria-checked','data-neo-variant'], attributeOldValue:true});
            for (let el = owner.parentElement; el; el = el.parentElement) {
                this.theme.observe(el, {attributeFilter:scope});
            }
            if (ready) task.wake();
        }

        disconnectedCallback() {
            near?.unobserve(this);
            this.ticket = null;
            this.releaseDialog?.();
            this.releaseDialog = null;
            this.releasePanel?.();
            this.releasePanel = null;
            this.releasePress?.();
            this.releasePress = null;
            this.theme?.disconnect();
            this.task?.destroy();
            this.binding?.destroy();
            this.features?.destroy();
            this.features = this.theme = this.task = this.binding = null;
        }
    });
}

// The field remains usable during loading, or when optics are unavailable.
if (globalThis.customElements && !customElements.get('neo-field-face')) {
    customElements.define('neo-field-face', class extends HTMLElement {
        connectedCallback() {
            const owner = this.parentElement;
            const ticket = this.ticket = {};
            import('./field.js').then(({mountField, mountRangePair}) => {
                if (!this.isConnected || this.ticket !== ticket) return;
                const track = document.createElement('span');
                track.className = 'neo-field-track';
                track.append(document.createElement('span'));
                const thumb = document.createElement('span');
                thumb.className = 'neo-field-thumb';
                thumb.append(document.createElement('span'));
                this.replaceChildren(track,thumb);
                const kind = this.dataset.kind;
                this.stop = kind === 'range' ? mountRangePair(this,owner,track,thumb) :
                    mountField(this, {owner:this,track,thumb,button:kind==='switch' ? owner : null,
                        range:owner.querySelector('input[type=range]')});
                this.dataset.ready = '';
            }).catch(() => { if (this.ticket === ticket) this.disconnectedCallback(); });
        }
        disconnectedCallback() {
            this.ticket = null;
            this.stop?.();
            this.stop = null;
            delete this.dataset.ready;
            this.replaceChildren();
        }
    });
}
