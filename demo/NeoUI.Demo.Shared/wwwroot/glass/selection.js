import { createSpring } from './spring.js';
import { thumbMotion } from './thumb-motion.js';
// Plain-browser adaptation of Glisse segments.tsx's slide/lift choreography.
// MIT, Copyright (c) 2026 Kelvin Zhang. Full notice: ./GLISSE-LICENSE.txt.
const itemSelector = 'a[href],button[role=radio]';
export const selectionItems = bar => [...bar.querySelectorAll(itemSelector)];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// A link or a required NeoUI ToggleGroup owns the committed value. The
// moving lens previews a gesture and only activates a destination on release.
export function createSelection(bar, paintLens) {
    const face = bar.querySelector('.neo-glass-active');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const quiet = matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
    const events = new AbortController();
    const options = { signal: events.signal };
    let slots = [], chosen, gesture, pending, suppressClick = false, gone = false;
    let barWidth, barHeight, center = 0, width = 0, velocity = 0, height = 44, lastPaint = '';
    let settings = {}, growX, growY, rim, color, extra, sensitivity, edge, speed, damping, slow;
    let feel, glassScale, contentScale;
    const lens = thumbMotion(draw, {stiffness:676, damping:47.8});
    const animated = () => settings.enhanced && !quiet.matches && !reduced.matches;
    function draw() {
        if (gone || !width) return;
        const raised = animated() ? lens.amount : 0;
        const expansion = animated() ? lens.expansion : 0;
        // Use the same pose for glass and ink. Only the shape can overshoot.
        // On braking, shorten slightly without squeezing a label out of view.
        const rate = velocity * slow * sensitivity;
        const flex = feel.acceleration ? Math.max(-.32,lens.flex) : Math.abs(rate)/(Math.abs(rate)+600);
        const stretch = extra * raised * flex;
        const direction = feel.acceleration ? Math.tanh(velocity * slow / 180) : Math.sign(rate);
        const shift = center - width / 2 - direction * stretch * (gesture?.moved ? .12 : .24);
        // A percentage targets the resting size on both axes. Original and
        // other bars keep their pixel lift. Travel flex is transient in either mode.
        const liftX = glassScale ? glassScale - 1 : growX / width;
        const liftY = glassScale ? glassScale - 1 : growY / height;
        const scaleX = 1 + liftX * expansion + stretch / width;
        const scaleY = (1 + liftY * expansion) / (1 + .28 * stretch / width);
        const key = [shift,width,scaleX,scaleY,raised,settings.enhanced,settings.renderer,settings.rimWidth,settings.bend,settings.depth,
            settings.dispersion,settings.zoom,contentScale,settings.saturation,settings.lensBlur,color,rim].join(':');
        if (key === lastPaint) return;
        lastPaint = key;
        face.style.width = width + 'px';
        face.style.transform = `translateX(${shift}px) scale(${scaleX},${scaleY})`;
        face.style.setProperty('--selection-lift', String(raised));
        face.style.setProperty('--glass-rim', rim * raised + '%');
        bar.toggleAttribute('data-selection-lifted', raised > .01);
        // Supply the same local geometry to both optical passes. Reading back
        // transformed rectangles after writing the pose forces a layout flush.
        const w=width*scaleX, h=height*scaleY;
        paintLens(face, raised, settings, {
            x:shift+(width-w)/2, y:(barHeight-h)/2, w, h,
            zoom:1+Math.min(.22,(settings.zoom-1)*1.45), contentScale,
            rx:Math.min(w,height*scaleX)/2, width, height, barWidth, barHeight
        });
    }
    const slide = createSpring(0,1024,58.9,(value,v)=>{ center=value; velocity=v; },draw);
    const widen = createSpring(0,1024,58.9,value=>{ width=value; },draw);

    function tune(dragging = false) {
        const factor = speed / slow;
        for (const spring of [slide, widen]) {
            // Short, critically damped tracking under the finger. Retain the
            // softer travel spring for snaps, keyboard changes and release.
            spring.tune((dragging ? 15625 : 1024) * factor ** 2, (dragging ? 250 : 58.9) * factor * damping);
        }
    }
    function travel(x, instant = false) {
        slide.set(x, instant);
        if (instant || animated()) lens.track(x, instant);
    }
    function target(slot, instant = false) {
        if (!slot) return;
        travel(slot.center, instant);
        widen.set(slot.width, instant);
    }
    function refresh() {
        if (gone) return;
        const style = getComputedStyle(bar);
        const read = (name, fallback) => {
            const value = parseFloat(style.getPropertyValue(name));
            return Number.isFinite(value) ? value : fallback;
        };
        height = face.offsetHeight || 44;
        glassScale = read('--selection-glass-scale',0) / 100;
        contentScale = read('--selection-content-scale',0) / 100;
        growX = read('--selection-grow-x',27);
        growY = read('--selection-grow-y',20);
        extra = read('--selection-stretch',34);
        sensitivity = read('--selection-sensitivity',100) / 100;
        edge = read('--selection-edge',14);
        speed = read('--selection-speed',100) / 100;
        damping = read('--selection-damping',100) / 100;
        slow = read('--selection-slow',1);
        rim = read('--glass-rim',0);
        color = style.color;
        const refined = read('--selection-refined',0) === 1;
        const acceleration = refined && !!read('--thumb-acceleration',1);
        const previousFeel = feel;
        // These bars span several thumb lengths. Normalize flex sensitivity
        // so a fast sweep has room to grow before reaching the stretch limit.
        feel = { refined, acceleration, slow, flex:acceleration && extra ? read('--thumb-flex',100)/250 : 0,
            separate:refined && !!read('--thumb-separate',1), bounce:read('--thumb-bounce',38)/100,
            optics:read('--thumb-optics',100)/100, hold:read('--thumb-hold',220) };
        lens.configure(feel);
        const changed = previousFeel && (previousFeel.refined !== refined ||
            previousFeel.separate !== feel.separate || previousFeel.acceleration !== acceleration ||
            (previousFeel.flex > 0) !== (feel.flex > 0));
        tune(gesture?.moved);
        // Measure only on layout or state changes. Centers handle unequal
        // labels and the nested ToggleGroup without relying on offsetParent.
        const box = bar.getBoundingClientRect();
        if (!box.width) return;
        barWidth=bar.offsetWidth;
        barHeight=bar.offsetHeight;
        const scale = box.width / barWidth;
        slots = selectionItems(bar).filter(el=>!el.matches(':disabled,[aria-disabled=true]')).map(el=>{
            const r = el.getBoundingClientRect();
            return { el, center:(r.left + r.width/2 - box.left)/scale, width:r.width/scale };
        }).sort((a,b)=>a.center-b.center);
        const next = slots.find(s=>s.el.matches('[aria-current=location],[aria-checked=true]'));
        if (!next) return;
        const previous = chosen;
        chosen = next;
        if (!animated() || changed) {
            release();
            lens.reset();
            target(chosen,true);
        } else if (!gesture && (!previous || previous.el!==next.el ||
            previous.center!==next.center || previous.width!==next.width)) {
            target(chosen,!previous);
            if (previous && previous.el!==next.el && pending!==next.el)
                lens.pulse(feel.separate ? Math.max(140,feel.hold) : 140);
        }
        if (pending===next.el) pending=null;
        draw();
    }
    function down(event) {
        if (event.isPrimary) suppressClick = false;
        if (!animated() || gesture || !event.isPrimary || event.button!==0 ||
            event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const tab = event.target.closest(itemSelector);
        const slot = slots.find(s=>s.el===tab);
        if (!slot) return;
        pending = null;
        gesture = {id:event.pointerId, start:event.clientX, y:event.clientY, anchor:slot.center,
            moved:false, scale:bar.getBoundingClientRect().width/bar.offsetWidth};
        window.addEventListener('pointermove',move,options);
        target(slot);
        lens.press();
    }
    function position(event) {
        const x = gesture.anchor + (event.clientX - gesture.start)/gesture.scale;
        const end = clamp(x,slots[0].center,slots.at(-1).center);
        const delta = x - end;
        // Asymptotic resistance affects paint only, never the hit test.
        const point = edge > 0 ? end + delta * edge / (Math.abs(delta) + 2 * edge) : end;
        const slot = slots.reduce((a,b)=>Math.abs(b.center-end)<Math.abs(a.center-end) ? b : a);
        return {point,slot};
    }
    function move(event) {
        if (event.pointerId!==gesture?.id) return;
        if (!gesture.moved) {
            const dx = Math.abs(event.clientX - gesture.start);
            const dy = Math.abs(event.clientY - gesture.y);
            if (dy>6 && dy>dx) { cancel(); return; }
            if (dx<=6) return;
            gesture.moved = true;
            bar.setPointerCapture(event.pointerId);
            tune(true);
        }
        const {point,slot} = position(event);
        travel(point);
        widen.set(slot.width);
    }
    function release() {
        if (!gesture) return;
        const {id} = gesture;
        gesture = null;
        window.removeEventListener('pointermove',move);
        if (bar.hasPointerCapture(id)) bar.releasePointerCapture(id);
        tune();
    }
    function cancel() {
        if (!gesture) return;
        release();
        target(chosen);
        lens.release(true);
    }
    function up(event) {
        if (event.pointerId!==gesture?.id) return;
        const destination = gesture.moved ? position(event).slot : null;
        release();
        if (destination) {
            suppressClick = true;
            pending = destination.el;
            target(destination);
            if (destination.el.matches('button')) destination.el.focus({preventScroll:true});
            destination.el.click();
        } else {
            // A real tap has already lifted the lens. Let the browser activate
            // the item without adding a second hold after a long press.
            if (feel.separate) pending = event.target.closest?.(itemSelector);
            target(chosen);
        }
        lens.release();
    }
    function click(event) {
        // Consume only the browser click that follows a captured drag.
        // A new pointerdown resets the guard. Keyboard clicks have detail 0.
        if (suppressClick && event.isTrusted && event.detail>0) {
            event.preventDefault();
            event.stopImmediatePropagation();
            suppressClick = false;
        }
    }
    bar.addEventListener('pointerdown',down,options);
    window.addEventListener('pointerup',up,{...options,capture:true});
    window.addEventListener('pointercancel',e=>{if(e.pointerId===gesture?.id) cancel();},options);
    bar.addEventListener('lostpointercapture',e=>{if(e.target===bar && e.pointerId===gesture?.id) cancel();},options);
    window.addEventListener('blur',cancel,options);
    bar.addEventListener('click',click,{...options,capture:true});
    bar.addEventListener('dragstart',e=>{if(animated()) e.preventDefault();},options);
    reduced.addEventListener('change',refresh,options);
    quiet.addEventListener('change',refresh,options);
    const observer = new MutationObserver(refresh);
    observer.observe(bar,{subtree:true,attributes:true,attributeFilter:['aria-checked','aria-current','disabled','aria-disabled']});
    bar.dataset.selectionReady='true';
    return {
        update(next){settings=next;refresh();},
        destroy(){
            if (gone) return;
            gone=true;
            events.abort();
            observer.disconnect();
            release();
            slide.stop();widen.stop();lens.stop();
            for (const prop of ['width','transform','--selection-lift','--glass-rim','--glass-tint']) face.style.removeProperty(prop);
            delete face.dataset.glassRenderer;
            delete face.dataset.glassMode;
            delete bar.dataset.selectionReady;
            delete bar.dataset.selectionLifted;
        }
    };
}
