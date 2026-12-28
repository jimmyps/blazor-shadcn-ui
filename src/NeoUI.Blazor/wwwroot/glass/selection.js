import { bindInteraction } from './interaction.js';
import { createSpring } from './spring.js';
import { thumbMotion, motionSettings, motionModeChanged } from './thumb-motion.js';
// Plain-browser adaptation of Glisse segments.tsx's slide/lift choreography.
// MIT, Copyright (c) 2026 Kelvin Zhang. Full notice: ./GLISSE-LICENSE.txt.
const itemSelector = 'a[href],button[role=radio],[data-neo-selection=tabs] > button[role=tab],[data-neo-selection=nav] > button';
export const selectionItems = bar => [...bar.querySelectorAll(
    bar.hasAttribute('data-neo-selection') ? ':scope > button' : itemSelector
)];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// A link or a required NeoUI ToggleGroup owns the committed value. The
// moving lens previews a gesture and only activates a destination on release.
export function createSelection(bar, paintLens, refreshLabels) {
    const face = bar.querySelector('.neo-glass-active');
    const provider = bar.hasAttribute('data-neo-selection');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const quiet = matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
    const events = new AbortController();
    const options = { signal: events.signal };
    let slots = [], chosen, gesture, pending, gone = false;
    let barWidth, barHeight, center = 0, width = 0, velocity = 0, height = 44, lastPaint = '';
    let settings = {}, growX, growY, rim, color, extra, sensitivity, edge, speed, damping, slow;
    let feel, glassScale, contentScale;
    const lens = thumbMotion(draw, {stiffness:676, damping:47.8});
    const animated = () => settings.enhanced && !quiet.matches && !reduced.matches;
    function draw() {
        if (gone || !width || !chosen) return;
        const raised = animated() ? lens.amount : 0;
        const expansion = animated() ? lens.expansion : 0;
        // Use the same pose for glass and ink. Only the shape can overshoot.
        // On braking, shorten slightly without squeezing a label out of view.
        const rate = velocity * slow * sensitivity;
        const flex = feel.acceleration ? Math.max(-.32,lens.flex) : Math.abs(rate)/(Math.abs(rate)+600);
        const stretch = extra * raised * flex;
        const direction = feel.acceleration ? Math.tanh(velocity * slow / 180) : Math.sign(rate);
        // Keep the same stretch anchor when a moving pill is released.
        const shift = center - width / 2 - direction * stretch * (provider || gesture?.moved ? .12 : .24);
        // A percentage targets the resting size on both axes. Original and
        // other bars keep their pixel lift. Travel flex is transient in either mode.
        const liftX = glassScale ? glassScale - 1 : growX / width;
        const liftY = glassScale ? glassScale - 1 : growY / height;
        const scaleX = 1 + liftX * expansion + stretch / width;
        const scaleY = (1 + liftY * expansion) / (1 + .28 * stretch / width);
        const key = [shift,width,scaleX,scaleY,raised,settings.enhanced,settings.refract,settings.renderer,settings.rimWidth,settings.bend,settings.depth,
            settings.dispersion,settings.zoom,contentScale,settings.saturation,settings.lensBlur,settings.edgeContrast,settings.packed,color,rim].join(':');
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
            zoom:settings.lift ? settings.zoom : 1+Math.min(.22,(settings.zoom-1)*1.45), contentScale,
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
        // A longer sweep needs more room before reaching maximum flex.
        const nextFeel = motionSettings(style, refined, slow, extra ? 250 : 0);
        nextFeel.settleWithOptics = provider;
        const changed = motionModeChanged(feel, nextFeel);
        feel = nextFeel;
        lens.configure(feel);
        tune(gesture?.moved);
        // Measure only on layout or state changes. Centers handle unequal
        // labels and the nested ToggleGroup without relying on offsetParent.
        const box = bar.getBoundingClientRect();
        if (!box.width) return;
        // Preserve fractional tab widths so the lens settles on the exact hit area.
        barWidth = (provider && style.boxSizing === 'border-box' && parseFloat(style.width)) || bar.offsetWidth;
        barHeight=bar.offsetHeight;
        const scale = box.width / barWidth;
        const items = selectionItems(bar).map(el=>{
            const r = el.getBoundingClientRect();
            return { el, center:(r.left + r.width/2 - box.left)/scale, width:r.width/scale };
        }).sort((a,b)=>a.center-b.center);
        slots = items.filter(s=>!s.el.matches(':disabled,[aria-disabled=true]'));
        if (gesture && !slots.length) cancel();
        const next = items.find(s=>s.el.matches('[aria-current=location],[aria-current=page],[aria-checked=true],[aria-selected=true]'));
        if (provider && face.hidden !== !next) face.hidden = !next;
        height = face.offsetHeight || 44;
        if (settings.lift) settings.depth = Math.min(.58, 2*settings.rimWidth/height);
        if (!next) {
            release();
            lens.reset();
            slide.stop();
            widen.stop();
            chosen = pending = null;
            lastPaint = '';
            bar.removeAttribute('data-selection-lifted');
            paintLens(face, 0, settings);
            return;
        }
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
        if (!chosen || !animated() || gesture || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return false;
        const tab = event.target.closest(itemSelector);
        const slot = slots.find(s=>s.el===tab);
        if (!slot) return false;
        pending = null;
        const box = bar.getBoundingClientRect();
        const scale = box.width / barWidth;
        const start = (event.clientX - box.left) / scale;
        gesture = {left:box.left, scale, start, offset:slot.center-start, width:slot.width, moved:false,
            downX:event.clientX, downY:event.clientY, lastX:event.clientX};
        target(slot);
        lens.press();
    }
    function position(clientX) {
        // Preserve the pickup point briefly without carrying its offset into
        // the hit test. A release inside an item always belongs to that item.
        const pointer = (clientX - gesture.left) / gesture.scale;
        const pickup = Math.max(0, 1 - Math.abs(pointer - gesture.start) / (gesture.width / 2));
        const x = pointer + gesture.offset * pickup;
        const end = clamp(x,slots[0].center,slots.at(-1).center);
        const delta = x - end;
        // Asymptotic resistance affects paint only, never the hit test.
        const point = edge > 0 ? end + delta * edge / (Math.abs(delta) + 2 * edge) : end;
        const slot = slots.find(s=>Math.abs(s.center-pointer) <= s.width/2)
            ?? slots.reduce((a,b)=>Math.abs(b.center-pointer)<Math.abs(a.center-pointer) ? b : a);
        return {point,slot};
    }
    function move(event) {
        if (!gesture.moved) {
            gesture.moved = true;
            tune(true);
        }
        gesture.lastX = event.clientX;
        const {point,slot} = position(event.clientX);
        travel(point);
        widen.set(slot.width);
    }
    function release() {
        if (!gesture) return;
        gesture = null;
        contact.reset();
        tune();
    }
    function cancel() {
        if (!gesture) return;
        release();
        target(chosen);
        lens.release(true);
    }
    function up(event, dragged) {
        // An up that repeats the exact mouse pickup can undo a complete
        // drag. Keep the last tracked position in that case. A real move
        // back to the starting item updates lastX too. Other releases,
        // including a flick without a move event, use the release point.
        const echoed = dragged && event.pointerType === 'mouse' &&
            event.clientX === gesture.downX && event.clientY === gesture.downY;
        const destination = dragged ? position(echoed ? gesture.lastX : event.clientX).slot : null;
        release();
        if (destination) {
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
    const contact = bindInteraction(bar, events.signal, {
        begin:down, move, end:up, cancel, horizontal:dx=>dx>6, deferVertical:true, retainDrag:true
    });
    bar.addEventListener('dragstart',e=>{if(animated()) e.preventDefault();},options);
    reduced.addEventListener('change',refresh,options);
    quiet.addEventListener('change',refresh,options);
    // Browser-mode ToggleGroup owns its arrow keys. For navigation,
    // arrows move focus and Enter or Space activates the actual button.
    if (bar.dataset.neoSelection === 'nav') bar.addEventListener('keydown', event => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const index = slots.findIndex(slot => slot.el === event.target);
        if (index < 0) return;
        const next = {ArrowLeft:index-1, ArrowRight:index+1, Home:0, End:slots.length-1}[event.key];
        if (typeof next !== 'number') return;
        event.preventDefault();
        slots[(next+slots.length)%slots.length].el.focus({preventScroll:true});
    },options);
    const observer = new MutationObserver(records => {
        if (records.some(r=>r.type === 'attributes' || r.target === bar || r.target.closest?.('button'))) {
            // A committed item can change color while the lens is still settling.
            refreshLabels?.();
            refresh();
        }
    });
    observer.observe(bar,{subtree:true,childList:provider,attributes:true,attributeFilter:['aria-checked','aria-current','aria-selected','disabled','aria-disabled']});
    bar.dataset.selectionReady='true';
    return {
        update(next){
            // Keep the resting renderer unchanged. Both native and painted
            // selections receive the same local zoom and curved-band width.
            settings = next.lift ? {...next,...next.lift} : next;
            refresh();
        },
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
