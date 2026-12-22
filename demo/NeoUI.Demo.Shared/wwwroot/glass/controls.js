// The actual switch, native range and toggle retain NeoUI's browser field
// controllers. Only the decorative tracks and thumbs use these springs.
import { createSpring } from './spring.js';
import { selectionFilter } from './content.js';
import { selectionMap } from './glass.js';

const clamp = value => Math.max(0, Math.min(1, value));

// Refract the painted rail (including ticks) directly in both Chromium and
// WebKit. Fit a small displacement map once, then move it with the thumb.
function trackLens(track, width) {
    let filter, map, barWidth, barHeight, failed = false;
    function clear() {
        track.style.removeProperty('filter');
        filter?.destroy();
        filter = map = null;
    }
    return {
        resize() {
            barWidth = track.offsetWidth;
            barHeight = track.offsetHeight;
            map = null;
        },
        draw(center, w, h, amount) {
            if (failed || !barWidth || !barHeight || amount < .01) {
                if (filter) track.style.removeProperty('filter');
                return;
            }
            filter ??= selectionFilter();
            const pose = {barWidth, barHeight, width, height:28, zoom:1.2,
                x:center-w/2, y:(barHeight-h)/2, w, h};
            if (!map) {
                try { map = selectionMap(pose, {depth:.6, bend:1.4}, filter.box); }
                catch { failed = true; clear(); return; } // Keep the CSS thumb on restricted canvases.
            }
            filter.place(map, amount, pose);
            if (!track.style.filter) track.style.filter = filter.url;
        },
        clear
    };
}

export function mount(root) {
    const events = new AbortController();
    const options = {signal:events.signal};
    const quiet = matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
    const camera = root.querySelector('.camera');
    const grid = root.querySelector('.grid-switch');
    const button = grid.querySelector('button');
    const knob = button.querySelector('[data-neo-field-state]');
    const rail = root.querySelector('.exposure-rail');
    const range = rail.querySelector('input');
    const lens = rail.querySelector('.exposure-thumb');
    const value = lens.firstElementChild;
    const switchGlass = trackLens(grid.querySelector('.switch-track'), 34);
    const sliderGlass = trackLens(rail.querySelector('.exposure-track'), 36);
    const checked = () => button.getAttribute('aria-checked') === 'true';
    const travel = 30; // 72px rail minus 34px thumb and 4px insets
    let on = checked(), position = on ? 1 : 0, contact = 0, lift = 0, stretch = 0;
    let fraction, railWidth, drag, sliderPointer, suppressClick = false;
    let motion, slow, switchStretch, sliderStretch, growth, show, zoom;
    let switchTimer, sliderTimer, lastInput = 0;

    function drawSwitch() {
        const amount = motion ? clamp(contact) : 0;
        const w = 34 + switchStretch * amount, h = 28 + 9 * amount;
        const shift = position * travel;
        knob.style.transform = `translateX(${shift}px) scale(${w/34},${h/28})`;
        knob.style.setProperty('--knob-tint', .92 - .56*amount);
        switchGlass.draw(21+shift, w, h, amount);
    }
    function drawRange() {
        const amount = motion ? clamp(lift) : 0;
        const w = 36 + amount * (growth + sliderStretch*clamp(stretch)), h = 28 + growth*amount;
        lens.style.transform = `scale(${w/36},${h/28})`;
        lens.style.setProperty('--knob-tint', .92 - (show ? .26 : .55)*amount);
        value.style.opacity = show ? amount : 0;
        const scale = 1 + amount * (zoom-1);
        value.style.transform = `scale(${36*scale/w},${28*scale/h})`;
        sliderGlass.draw(18 + fraction*(railWidth-36), w, h, amount);
    }
    const slide = createSpring(position, 900, 48, v=>position=v, drawSwitch);
    const press = createSpring(0, 625, 35, v=>contact=v, drawSwitch);
    const raise = createSpring(0, 625, 35, v=>lift=v, drawRange);
    const trail = createSpring(0, 625, 46, v=>stretch=v, drawRange);
    function syncSwitch() {
        if (on === checked()) return;
        on = checked();
        if (drag) return;
        slide.set(+on, !motion);
        if (!motion) return;
        clearTimeout(switchTimer);
        press.set(1);
        switchTimer = setTimeout(()=>press.set(0), 110*slow);
    }
    function down(event) {
        if (!event.isPrimary || event.button !== 0 || button.disabled || drag) return;
        suppressClick = false;
        clearTimeout(switchTimer);
        drag = {id:event.pointerId, x:event.clientX, y:event.clientY, start:position};
        if (motion) press.set(1);
    }
    function move(event) {
        if (event.pointerId !== drag?.id) return;
        const dx = event.clientX - drag.x;
        if (!drag.moved) {
            if (Math.abs(event.clientY-drag.y)>6 && Math.abs(event.clientY-drag.y)>Math.abs(dx)) {
                cancelSwitch();
                return;
            }
            if (Math.abs(dx)<5) return;
            button.setPointerCapture(event.pointerId);
            drag.moved = true;
        }
        slide.set(clamp(drag.start + dx/travel), true);
    }
    function cancelSwitch() {
        const previous = drag;
        drag = null;
        if (previous && button.hasPointerCapture(previous.id)) button.releasePointerCapture(previous.id);
        slide.set(+on, !motion);
        press.set(0, !motion);
    }
    function up(event) {
        if (event.pointerId !== drag?.id) return;
        const moved = drag.moved, next = position >= .5;
        cancelSwitch();
        if (!moved) return; // Ordinary clicks and keyboard input stay native.
        suppressClick = true;
        if (next !== on && !button.disabled) button.click();
    }
    // Capture outside NeoUI's browser field, before its delegated click.
    grid.addEventListener('click', e=>{
        if (suppressClick && e.isTrusted && e.detail) {
            suppressClick = false;
            e.preventDefault();
            e.stopImmediatePropagation();
        }
    }, {...options,capture:true});
    button.addEventListener('pointerdown', down, options);
    window.addEventListener('pointermove', move, {...options,passive:true});
    window.addEventListener('pointerup', up, options);
    for (const name of ['pointercancel','lostpointercapture']) {
        button.addEventListener(name, e=>{ if (e.pointerId===drag?.id) cancelSwitch(); }, options);
    }
    grid.addEventListener('neoui:field-state', syncSwitch, options);

    function syncRange() {
        const next = (range.valueAsNumber - Number(range.min)) / (range.max-range.min);
        if (fraction === next) return;
        const delta = Math.abs(next-fraction);
        fraction = next;
        camera.style.setProperty('--exposure', next);
        value.textContent = range.value;
        // NeoUI also paints its bound value after the range mounts. A
        // passive field sync should never lift the slider on page load.
        if (motion && delta && (sliderPointer != null || document.activeElement === range)) {
            const now = performance.now();
            const speed = delta*railWidth / Math.max(8, Math.min(50, now-lastInput));
            lastInput = now;
            trail.set(speed/(speed+.55), true);
            trail.set(0);
            if (sliderPointer == null) {
                clearTimeout(sliderTimer);
                raise.set(1);
                sliderTimer = setTimeout(()=>raise.set(0), 320*slow);
            }
        } else drawRange(); // The immediate trail update already paints a moving lens.
    }
    function releaseRange() {
        sliderPointer = null;
        clearTimeout(sliderTimer);
        raise.set(0, !motion);
    }
    range.addEventListener('pointerdown', e=>{
        if (!e.isPrimary || e.button!==0 || range.disabled) return;
        clearTimeout(sliderTimer);
        sliderPointer = e.pointerId;
        lastInput = performance.now();
        if (motion) raise.set(1);
    }, options);
    for (const name of ['pointerup','pointercancel']) {
        window.addEventListener(name, e=>{ if(e.pointerId===sliderPointer) releaseRange(); }, options);
    }
    range.addEventListener('input', syncRange, options);
    rail.addEventListener('neoui:field-state', syncRange, options);
    range.addEventListener('blur', releaseRange, options);

    function cancel() {
        clearTimeout(switchTimer);
        cancelSwitch();
        releaseRange();
        trail.set(0, !motion);
    }
    function configure() {
        const read = name=>Number(root.style.getPropertyValue('--'+name));
        slow = read('press-slow');
        motion = root.dataset.liquid==='true' && !quiet.matches && !button.disabled;
        switchStretch = read('switch-stretch');
        sliderStretch = read('slider-stretch');
        growth = read('slider-lift');
        zoom = read('value-zoom')/100;
        show = read('show-value');
        const speed = read('switch-snap')/100/slow;
        slide.tune(1024*speed*speed,64*speed*read('switch-damping')/100);
        for (const spring of [press,raise,trail]) spring.tune(625/(slow*slow),42/slow);
        if (!motion) {
            cancel();
            switchGlass.clear();
            sliderGlass.clear();
        }
        drawSwitch();
        drawRange();
    }
    function fit() {
        railWidth = rail.offsetWidth;
        switchGlass.resize();
        sliderGlass.resize();
        drawSwitch();
        drawRange();
    }
    root.dataset.controlsReady = '';
    syncRange();
    configure();
    fit();
    const resize = new ResizeObserver(fit);
    resize.observe(rail);
    const settings = new MutationObserver(configure);
    settings.observe(root,{attributeFilter:['style','data-liquid']});
    settings.observe(button,{attributeFilter:['disabled']});
    quiet.addEventListener('change', configure, options);
    window.addEventListener('blur', cancel, options);
    document.addEventListener('visibilitychange', ()=>{ if(document.hidden) cancel(); }, options);
    return {
        destroy() {
            events.abort();
            resize.disconnect();
            settings.disconnect();
            clearTimeout(switchTimer);
            clearTimeout(sliderTimer);
            for (const spring of [slide,press,raise,trail]) spring.stop();
            switchGlass.clear();
            sliderGlass.clear();
            delete root.dataset.controlsReady;
            knob.removeAttribute('style');
            lens.removeAttribute('style');
            value.removeAttribute('style');
            camera.style.removeProperty('--exposure');
        }
    };
}
