// The actual switch, native range and toggle retain NeoUI's browser field
// controllers. Only the decorative tracks and thumbs use these springs.
import { createSpring } from './spring.js';
import { thumbMotion } from './thumb-motion.js';
import { selectionFilter } from './content.js';
import { packedMap } from './packed.js';
import { selectionMap } from './glass.js';

const clamp = value => Math.max(0, Math.min(1, value));

// Pull the ends of the live track into the raised switch. A normal magnifier
// samples mostly solid green here. The narrow return at the rim is sampled at
// 4x so the curved track boundary stays smooth on high-density displays.
function switchMap({barWidth,barHeight},box) {
    const w=34*4, h=28*4;
    const sx=box ? barWidth : 1, sy=box ? barHeight : 1;
    return packedMap(`switch:${sx}:${sy}`,()=>{
        const fields=Array.from({length:4},()=>new Float32Array(w*h));
        for(let i=0;i<w*h;i++){
            const x=(i%w+.5-w/2)/4, y=(Math.floor(i/w)+.5-h/2)/4;
            const inside=14-Math.hypot(Math.max(0,Math.abs(x)-3),y);
            const edge=clamp(inside/1.4);
            fields[0][i]=x*(1.24+1.24*(x/17)**2)*edge/(w*sx);
            fields[1][i]=y*.89*edge/(h*sy);
        }
        return fields;
    },w,h,1,1);
}

// Refract the painted rail (including ticks) directly in both Chromium and
// WebKit. Fit a small displacement map once, then move it with the thumb.
function trackLens(track, width) {
    let filter, map, compressed, barWidth, barHeight, failed = false;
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
        draw(center, w, h, amount, compress = false) {
            if (failed || !barWidth || !barHeight || amount < .01) {
                if (filter) track.style.removeProperty('filter');
                return;
            }
            filter ??= selectionFilter();
            const pose = {barWidth, barHeight, width, height:28, zoom:1.2,
                x:center-w/2, y:(barHeight-h)/2, w, h};
            if (!map || compressed !== compress) {
                compressed = compress;
                try {
                    map = compress ? switchMap(pose,filter.box) :
                        selectionMap(pose, {depth:.6, bend:1.4}, filter.box);
                }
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
    let on = checked(), position = on ? 1 : 0, stretch = 0;
    let fraction, railWidth, drag, sliderPointer, suppressClick = false;
    let motion, slow, switchStretch, sliderStretch, growth, show, zoom;
    let feel, lastInput = 0;

    function tint(amount, originalTint) {
        const raisedTint = feel.refined ? feel.tint : originalTint;
        return .92 + (raisedTint - .92)*amount;
    }
    function drawSwitch() {
        const amount = motion ? toggle.amount : 0;
        const size = motion ? toggle.expansion : 0;
        const extension = Math.min(14,switchStretch) * size * toggle.flex * .65;
        const w = 34 + switchStretch * size + extension;
        const h = 28 + (feel.refined ? 16 : 9) * size - .35 * extension;
        const shift = position * travel;
        knob.style.transform = `translateX(${shift}px) scale(${w/34},${h/28})`;
        knob.style.setProperty('--knob-tint', tint(amount,.36));
        switchGlass.draw(21+shift, w, h, amount, feel.refined);
    }
    function drawRange() {
        const amount = motion ? exposure.amount : 0;
        const size = motion ? exposure.expansion : 0;
        const extension = sliderStretch * size * (!feel.acceleration ? clamp(stretch) : exposure.flex);
        const w = 36 + growth*size + extension;
        const h = 28 + growth*size - (!feel.acceleration ? 0 : .35*extension);
        lens.style.transform = `scale(${w/36},${h/28})`;
        lens.style.setProperty('--knob-tint', tint(amount,show ? .66 : .37));
        value.style.opacity = show ? amount : 0;
        const scale = 1 + amount * (zoom-1);
        value.style.transform = `scale(${36*scale/w},${28*scale/h})`;
        sliderGlass.draw(18 + fraction*(railWidth-36), w, h, amount);
    }
    const slide = createSpring(position, 900, 48, v=>position=v, drawSwitch);
    const toggle = thumbMotion(drawSwitch);
    const exposure = thumbMotion(drawRange);
    const trail = createSpring(0, 625, 46, v=>stretch=v, drawRange);
    function syncSwitch() {
        if (on === checked()) return;
        on = checked();
        if (drag) return;
        slide.set(+on, !motion);
        if (motion) {
            toggle.track(+on*travel);
            if (!feel.separate) toggle.pulse(110);
        }
    }
    function down(event) {
        if (!event.isPrimary || event.button !== 0 || button.disabled || drag) return;
        suppressClick = false;
        drag = {id:event.pointerId, x:event.clientX, y:event.clientY, start:position, landing:on};
        if (motion) toggle.press();
    }
    function move(event) {
        if (event.pointerId !== drag?.id) return;
        const dx = event.clientX - drag.x;
        if (!drag.moved) {
            if (Math.abs(event.clientY-drag.y)>6 && Math.abs(event.clientY-drag.y)>Math.abs(dx)) {
                finishSwitch();
                return;
            }
            if (Math.abs(dx)<5) return;
            button.setPointerCapture(event.pointerId);
            drag.moved = true;
        }
        const next = clamp(drag.start + dx/travel);
        // Preview exactly what release would select. A small dead band stops
        // jitter around the midpoint from flashing between green and grey.
        if (feel.refined) {
            if (next >= .55) drag.landing = true;
            else if (next <= .45) drag.landing = false;
            const preview = String(drag.landing);
            if (grid.dataset.preview !== preview) grid.dataset.preview = preview;
        }
        slide.set(next, true);
        if (motion) toggle.track(position*travel);
    }
    function finishSwitch(cancelled = true) {
        const previous = drag;
        drag = null;
        delete grid.dataset.preview;
        if (previous && button.hasPointerCapture(previous.id)) button.releasePointerCapture(previous.id);
        slide.set(+on, !motion);
        if (motion) {
            toggle.track(+on*travel);
            toggle.release(cancelled);
        }
    }
    function up(event) {
        if (event.pointerId !== drag?.id) return;
        const moved = drag.moved, next = feel.refined ? drag.landing : position >= .5;
        finishSwitch(false);
        if (!moved) return; // Ordinary clicks and keyboard input stay native.
        suppressClick = true;
        if (next !== on && !button.disabled) button.click();
    }
    // Capture outside NeoUI's browser field, before its delegated click.
    grid.addEventListener('click', e=>{
        // A pointer already lifted on down. Only synthesize a lift for
        // keyboard or label activation, never restart it on drag commit.
        if (motion && feel.separate && !e.detail && !suppressClick) {
            toggle.pulse(Math.max(110,feel.hold));
        }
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
        button.addEventListener(name, e=>{ if (e.pointerId===drag?.id) finishSwitch(); }, options);
    }
    grid.addEventListener('neoui:field-state', syncSwitch, options);

    function syncRange() {
        const next = (range.valueAsNumber - Number(range.min)) / (range.max-range.min);
        if (fraction === next) return;
        const delta = Math.abs(next-fraction);
        fraction = next;
        camera.style.setProperty('--exposure', next);
        value.textContent = range.value;
        if (!feel) return; // Initial sync before reading the motion settings.
        // NeoUI also paints its bound value after the range mounts. A
        // passive field sync should never lift the slider on page load.
        if (motion && delta && (sliderPointer != null || document.activeElement === range)) {
            if (!feel.acceleration) {
                const now = performance.now();
                const speed = delta*railWidth / Math.max(8, Math.min(50, now-lastInput));
                lastInput = now;
                trail.set(speed/(speed+.55), true);
                trail.set(0);
            } else {
                exposure.track(next*(railWidth-36));
                drawRange();
            }
            if (sliderPointer == null) exposure.pulse(Math.max(320,feel.separate ? feel.hold : 0));
        } else {
            if (motion) exposure.track(next*(railWidth-36),true);
            drawRange();
        }
    }
    function releaseRange(cancelled = true) {
        sliderPointer = null;
        if (motion) exposure.release(cancelled);
    }
    range.addEventListener('pointerdown', e=>{
        if (!e.isPrimary || e.button!==0 || range.disabled) return;
        sliderPointer = e.pointerId;
        lastInput = performance.now();
        if (motion) exposure.press();
    }, options);
    for (const name of ['pointerup','pointercancel']) {
        window.addEventListener(name, e=>{ if(e.pointerId===sliderPointer) releaseRange(name==="pointercancel"); }, options);
    }
    range.addEventListener('input', syncRange, options);
    rail.addEventListener('neoui:field-state', syncRange, options);
    range.addEventListener('blur', ()=>releaseRange(), options);

    function cancel() {
        finishSwitch();
        sliderPointer = null;
        toggle.reset();
        exposure.reset();
        trail.set(0,true);
        if (motion) {
            toggle.track(+on*travel,true);
            exposure.track(fraction*(railWidth-36),true);
        }
    }
    function configure() {
        const read = name=>Number(root.style.getPropertyValue('--'+name));
        slow = read('press-slow');
        const previousMotion = motion;
        motion = root.dataset.liquid==='true' && !quiet.matches && !button.disabled;
        switchStretch = read('switch-stretch');
        sliderStretch = read('slider-stretch');
        growth = read('slider-lift');
        zoom = read('value-zoom')/100;
        show = read('show-value');
        const speed = read('switch-snap')/100/slow;
        slide.tune(1024*speed*speed,64*speed*read('switch-damping')/100);
        trail.tune(625/(slow*slow),42/slow);
        const previous = feel;
        feel = { slow, refined:root.dataset.refined==='true', tint:read('drag-tint')/100,
            acceleration:!!read('thumb-acceleration'), flex:read('thumb-flex')/100, separate:!!read('thumb-separate'),
            bounce:read('thumb-bounce')/100, optics:read('thumb-optics')/100, hold:read('thumb-hold') };
        if (!feel.acceleration) feel.flex = 0;
        toggle.configure(feel);
        exposure.configure(feel);
        if (!motion || !previousMotion || previous.refined !== feel.refined || previous.separate !== feel.separate ||
            previous.acceleration !== feel.acceleration || (previous.flex > 0) !== (feel.flex > 0)) cancel();
        if (!motion) {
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
        if (motion) exposure.track(fraction*(railWidth-36),true);
        drawSwitch();
        drawRange();
    }
    root.dataset.controlsReady = '';
    railWidth = rail.offsetWidth;
    syncRange();
    configure();
    fit();
    const resize = new ResizeObserver(fit);
    resize.observe(rail);
    const settings = new MutationObserver(configure);
    settings.observe(root,{attributeFilter:['style','data-liquid','data-refined']});
    settings.observe(button,{attributeFilter:['disabled']});
    quiet.addEventListener('change', configure, options);
    window.addEventListener('blur', cancel, options);
    document.addEventListener('visibilitychange', ()=>{ if(document.hidden) cancel(); }, options);
    return {
        destroy() {
            events.abort();
            resize.disconnect();
            settings.disconnect();
            toggle.stop();
            exposure.stop();
            slide.stop();
            trail.stop();
            switchGlass.clear();
            sliderGlass.clear();
            delete grid.dataset.preview;
            delete root.dataset.controlsReady;
            knob.removeAttribute('style');
            lens.removeAttribute('style');
            value.removeAttribute('style');
            camera.style.removeProperty('--exposure');
        }
    };
}
