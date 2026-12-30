import { bindInteraction } from './interaction.js';
// The actual switch, native range and toggle retain NeoUI's browser field
// controllers. Only the decorative tracks and thumbs use these springs.
import { createSpring } from './spring.js';
import { thumbMotion, motionSettings, motionModeChanged } from './thumb-motion.js';
import { createGlassLens } from './glass-lens.js';
import { packedMap } from './packed.js';

const clamp = value => Math.max(0, Math.min(1, value));

// Pull the ends of the live track into the raised switch. A normal magnifier
// samples mostly solid green here. The narrow return at the rim is sampled at
// 4x so the curved track boundary stays smooth on high-density displays.
function switchMap({barWidth,barHeight,zoom},settings,box) {
    const w=34*4, h=28*4;
    const sx=box ? barWidth : 1, sy=box ? barHeight : 1;
    const band = settings.rimWidth ?? 8;
    // Keep the original track compression at 120% and an 8px thumb bezel.
    const shift = 1/zoom - 1/1.2;
    return packedMap(`switch:${sx}:${sy}:${band}:${zoom}`,()=>{
        const fields=Array.from({length:4},()=>new Float32Array(w*h));
        for(let i=0;i<w*h;i++){
            const x=(i%w+.5-w/2)/4, y=(Math.floor(i/w)+.5-h/2)/4;
            const inside=14-Math.hypot(Math.max(0,Math.abs(x)-3),y);
            const edge=clamp(inside/(band*.175));
            fields[0][i]=x*(1.24+1.24*(x/17)**2+shift)*edge/(w*sx);
            fields[1][i]=y*(.89+shift)*edge/(h*sy);
        }
        return fields;
    },w,h,1,1);
}

// Resolve the palette on configuration changes, never in the thumb spring.
function thumbRim(root, css) {
    const palette = root.closest('[data-palette]')?.dataset.palette;
    const dark = palette ? palette === 'dark' : !!root.closest('.dark');
    if (parseFloat(css.getPropertyValue('--neo-liquid-rim-taper')) === 0)
        root.removeAttribute('data-rim-taper');
    else root.dataset.rimTaper = dark ? 'dark' : 'light';
}

// Measure the track on resize. Both controls pass their local pose to the
// same painted-source lens as the selection overlay.
function trackLens(track, width) {
    const lens = createGlassLens(track);
    const settings = {depth:.6, bend:1.4};
    const pose = {width, height:28, zoom:1.2};
    return {
        configure(css) {
            const number = (name, fallback, min, max) => Math.min(max,Math.max(min,
                parseFloat(css.getPropertyValue('--neo-liquid-thumb-'+name)) || fallback));
            pose.zoom = number('zoom',120,100,160)/100;
            settings.rimWidth = number('rim-width',8,1,14);
            settings.depth = settings.rimWidth / 14;
        },
        resize() {
            pose.barWidth = track.offsetWidth;
            pose.barHeight = track.offsetHeight;
        },
        draw(center, w, h, amount, compress = false) {
            pose.x = center - w/2;
            pose.y = (pose.barHeight - h)/2;
            pose.w = w;
            pose.h = h;
            lens.draw(amount, pose, settings, compress ? switchMap : undefined);
        },
        clear: lens.clear
    };
}

// The raw study and provider share the motion and map code. The adapter
// supplies only the track, thumb and real input, never a second field.
export function mountField(root, {button, range, track, thumb, owner, studio=false}) {
    const events = new AbortController();
    const options = {signal:events.signal};
    const quiet = matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
    const field = button || range;
    const glass = trackLens(track, button ? 34 : 36);
    let feel, motion, slow, rtl = false;
    const config = button ? mountSwitch() : mountRange();
    function tint(amount, original) {
        return .92 + ((feel.refined ? feel.tint : original) - .92)*amount;
    }
    function mountSwitch() {
        const knob = thumb, grid = owner, switchGlass = glass;
        let switchStretch, drag, committing = false, scale = 1;
        const checked = () => (button.getAttribute('aria-checked') ?? grid.dataset.initialChecked) === 'true';
        const travel = 30; // 72px rail minus 34px thumb and 4px insets
        let on = checked(), position = on ? 1 : 0;
        function drawSwitch() {
            const amount = motion ? toggle.amount : 0;
            const size = motion ? toggle.expansion : 0;
            const extension = Math.min(14,switchStretch) * size * toggle.flex * .65;
            const w = 34 + switchStretch * size + extension;
            const h = 28 + (feel.refined ? 16 : 9) * size - .35 * extension;
            const shift = (rtl ? 1-position : position) * travel;
            knob.style.transform = `translateX(${shift}px) scale(${w/34},${h/28})`;
            knob.style.setProperty('--knob-tint', tint(amount,.36));
            switchGlass.draw(21+shift, w, h, amount, feel.refined);
        }
        const slide = createSpring(position, 900, 48, v=>position=v, drawSwitch);
        const toggle = thumbMotion(drawSwitch);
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
            drag = {x:event.clientX, start:position, landing:on};
            if (motion) toggle.press();
        }
        function move(event) {
            const dx = (event.clientX - drag.x) * (rtl ? -1 : 1) / scale;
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
            drag = null;
            delete grid.dataset.preview;
            slide.set(+on, !motion);
            if (motion) {
                toggle.track(+on*travel);
                toggle.release(cancelled);
            }
        }
        function up(event, moved) {
            const next = feel.refined ? drag.landing : position >= .5;
            finishSwitch(false);
            if (!moved || next === on || button.disabled) return;
            committing = true;
            try { button.click(); }
            finally { committing = false; }
        }
        const switchContact = bindInteraction(button, events.signal, {
            begin:down, move, end:up, cancel:finishSwitch, horizontal:dx=>dx>=5, clickHost:studio ? grid : window, retainDrag:!studio
        });
        // Capture outside NeoUI's browser field, before its delegated click.
        button.addEventListener('click', e=>{
            // A pointer already lifted on down. Only synthesize a lift for
            // keyboard or label activation, never restart it on drag commit.
            if (motion && feel.separate && !e.detail && !committing) {
                toggle.pulse(Math.max(110,feel.hold));
            }
        }, {...options,capture:true});
        const checkedObserver = new MutationObserver(syncSwitch);
        checkedObserver.observe(button,{attributeFilter:['aria-checked']});
        grid.addEventListener('neoui:field-state', syncSwitch, options);
        return {
            tune(read) {
                switchStretch = read('switch-stretch',21);
                const speed = read('switch-snap',100)/100/slow;
                slide.tune(1024*speed*speed,64*speed*read('switch-damping',85)/100);
                toggle.configure(feel);
            },
            fit() {
                scale = button.getBoundingClientRect().width/72 || 1;
            },
            draw:drawSwitch,
            reset() {
                switchContact.reset();
                finishSwitch();
                toggle.reset();
                if (motion) toggle.track(+on*travel,true);
            },
            stop() {
                checkedObserver.disconnect();
                toggle.stop();
                slide.stop();
                delete grid.dataset.preview;
            }
        };

    }
    function mountRange() {
        const lens = thumb, value = lens.firstElementChild, sliderGlass = glass;
        let railWidth = track.offsetWidth, fraction, sliderStretch, growth, show, zoom, stretch = 0, lastInput = 0;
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
            sliderGlass.draw(18 + (rtl ? 1-fraction : fraction)*(railWidth-36), w, h, amount);
        }
        const exposure = thumbMotion(drawRange);
        const trail = createSpring(0, 625, 46, v=>stretch=v, drawRange);
        function syncRange() {
            const next = +range.max > +range.min ? clamp((range.valueAsNumber - Number(range.min)) / (range.max-range.min)) : 0;
            if (fraction === next) return;
            const delta = Math.abs(next-fraction);
            fraction = next;
            owner.style.setProperty('--exposure', next);
            value.firstChild.data = range.value;
            if (!feel) return; // Initial sync before reading the motion settings.
            // NeoUI also paints its bound value after the range mounts. A
            // passive field sync should never lift the slider on page load.
            if (motion && delta && (sliderContact.active || document.activeElement === range)) {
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
                if (!sliderContact.active) exposure.pulse(Math.max(320,feel.separate ? feel.hold : 0));
            } else {
                if (motion) exposure.track(next*(railWidth-36),true);
                drawRange();
            }
        }
        const sliderContact = bindInteraction(range, events.signal, {
            begin() {
                lastInput = performance.now();
                if (motion) exposure.press();
            },
            end() { if (motion) exposure.release(false); },
            cancel() { if (motion) exposure.release(true); }
        });
        range.addEventListener('input', syncRange, options);
        (range.closest('[data-neo-browser-field]') || owner).addEventListener('neoui:field-state', syncRange, options);
        range.addEventListener('blur', sliderContact.interrupt, options);

        value.replaceChildren(document.createTextNode(''));
        const values = new MutationObserver(syncRange);
        values.observe(range,{attributeFilter:['min','max','step','value','data-neo-value']});
        syncRange();
        return {
            tune(read) {
                sliderStretch = read('slider-stretch',12);
                growth = read('slider-lift',14);
                zoom = read('value-zoom',120)/100;
                show = read('show-value',0);
                trail.tune(625/(slow*slow),42/slow);
                exposure.configure(feel);
            },
            fit() {
                railWidth = track.offsetWidth;
                if (motion) exposure.track(fraction*(railWidth-36),true);
            },
            draw:drawRange,
            reset() {
                sliderContact.reset();
                exposure.reset();
                trail.set(0,true);
                if (motion) exposure.track(fraction*(railWidth-36),true);
            },
            stop() {
                values.disconnect();
                exposure.stop();
                trail.stop();
                owner.style.removeProperty('--exposure');
                value.removeAttribute('style');
            }
        };
    }
    function configure() {
        const css = studio ? root.style : getComputedStyle(root);
        const read = (name, fallback) => {
            const v = parseFloat(css.getPropertyValue((studio ? '--' : '--neo-liquid-') + name));
            return Number.isFinite(v) ? v : fallback;
        };
        rtl = !studio && css.direction === 'rtl';
        slow = Math.max(.1,read('press-slow',1));
        const previous = feel, previousMotion = motion;
        motion = (!studio || root.dataset.liquid==='true') && !quiet.matches && !field.disabled;
        feel = motionSettings(css, !studio || root.dataset.refined==='true', slow);
        feel.tint = read('drag-tint',2)/100;
        if (!studio) {
            thumbRim(root,css);
            glass.configure(css);
        }
        config.tune(read);
        if (!motion || !previousMotion || motionModeChanged(previous, feel)) config.reset();
        if (!motion) glass.clear();
        config.draw();
    }
    function fit() {
        config.fit();
        glass.resize();
        config.draw();
    }
    configure();
    fit();
    const resize = new ResizeObserver(fit);
    resize.observe(field);
    const settings = new MutationObserver(configure);
    settings.observe(field,{attributeFilter:['disabled']});
    if (studio) settings.observe(root,{attributeFilter:['style','data-liquid','data-refined']});
    else for (let el=root.parentElement; el; el=el.parentElement) {
        // Browser-managed range gradients change on every input.
        settings.observe(el,{attributeFilter:el===field ? ['class','disabled'] : ['style','class','dir','data-palette']});
    }
    quiet.addEventListener('change', configure, options);
    window.addEventListener('blur', config.reset, options);
    document.addEventListener('visibilitychange', ()=>{ if(document.hidden) config.reset(); }, options);
    return () => {
        events.abort();
        resize.disconnect();
        settings.disconnect();
        config.stop();
        glass.clear();
        thumb.removeAttribute('style');
    };
}

// The pair keeps NeoUI's native hit targets, collision rules and tooltips.
// Only the active handle needs an optical map. Observe the two accepted
// positions, including keyboard and programmatic changes.
export function mountRangePair(root, owner, track, thumb) {
    const handles = [...owner.querySelectorAll('[data-handle]')];
    const events = new AbortController(), options = {signal:events.signal};
    const glass = trackLens(track,36);
    const quiet = matchMedia('(prefers-reduced-motion:reduce), (prefers-reduced-transparency:reduce), (forced-colors:active), (prefers-contrast:more)');
    let current, width, height, center, growth, tint, vertical, resting = true;
    const lens = thumbMotion(draw);
    function draw() {
        if (!current) return;
        const lift = quiet.matches ? 0 : lens.amount;
        if (resting && !lift && !lens.expansion) {
            current.removeAttribute('data-neo-moving');
            current = null;
            glass.clear();
            return;
        }
        const size = 20 + growth*lens.expansion;
        thumb.style.transform = 'scale(' + size/20 + ')';
        thumb.style.setProperty('--knob-tint',.92+(tint-.92)*lift);
        if (!vertical) glass.draw(center,size,size,lift);
    }
    function update() {
        const low = +handles[0].getAttribute('aria-valuemin'), high = +handles[1].getAttribute('aria-valuemax');
        const [start,end] = handles.map(handle=>clamp((Number(handle.getAttribute('aria-valuenow'))-low)/(high-low || 1)));
        // Use the server-rendered range until the browser publishes both handles.
        if (handles.some(handle=>!handle.hasAttribute('aria-valuenow'))) return;
        track.style.setProperty('--low',start*100+'%');
        track.style.setProperty('--high',end*100+'%');
        if (!current) return;
        const fraction = current===handles[0] ? start : end;
        center = width*fraction;
        thumb.style.left = (vertical ? width/2 : center)+'px';
        thumb.style.top = (vertical ? height*(1-fraction) : height/2)+'px';
        draw();
    }
    function fit() {
        const css = getComputedStyle(root);
        thumbRim(root,css);
        vertical = handles[0].getAttribute('aria-orientation')==='vertical';
        width = root.offsetWidth;
        height = root.offsetHeight;
        growth = parseFloat(css.getPropertyValue('--neo-liquid-slider-lift'));
        tint = parseFloat(css.getPropertyValue('--neo-liquid-drag-tint'))/100;
        lens.configure(motionSettings(css,true,1));
        glass.configure(css);
        glass.resize();
        update();
    }
    function select(handle) {
        current?.removeAttribute('data-neo-moving');
        resting = false;
        current = handle;
        current.setAttribute('data-neo-moving','');
        update();
    }
    const contact = bindInteraction(owner,events.signal,{
        begin(event) {
            if (quiet.matches || handles[0].getAttribute('aria-disabled')==='true') return false;
            const target = event.target.closest('[data-handle]');
            const distance = handle=>{
                const r = handle.getBoundingClientRect();
                return Math.abs(vertical ? event.clientY-r.top-r.height/2 : event.clientX-r.left-r.width/2);
            };
            select(target || (distance(handles[0])<=distance(handles[1]) ? handles[0] : handles[1]));
            lens.press();
        },
        end() { resting = true; lens.release(); },
        cancel() { resting = true; lens.release(true); }
    });
    owner.addEventListener('keydown', e=>{
        if (!quiet.matches && handles.includes(e.target) && /^(Arrow|Home|End|Page)/.test(e.key)) {
            select(e.target);
            lens.pulse(220);
            resting = true;
        }
    },{...options,capture:true});
    const observer = new MutationObserver(update);
    observer.observe(owner,{subtree:true,attributeFilter:['aria-valuenow','aria-valuemin','aria-valuemax']});
    const settings = new MutationObserver(fit);
    for (let el=owner; el; el=el.parentElement) settings.observe(el,{attributeFilter:['class','style','dir','data-palette']});
    const resize = new ResizeObserver(fit);
    resize.observe(owner);
    quiet.addEventListener('change',()=>{contact.interrupt(); resting = true; lens.reset(); draw();},options);
    fit();
    return ()=>{
        events.abort(); resize.disconnect(); observer.disconnect(); settings.disconnect();
        lens.stop(); glass.clear(); current?.removeAttribute('data-neo-moving');
    };
}
