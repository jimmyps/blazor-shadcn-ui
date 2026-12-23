import { mountButtonPress, takePopupPress } from '../../NeoUI.Blazor/glass/press.js';

// Animate only a decorative shell between the two rectangles. NeoUI retains
// focus, hit testing, selection and the floating portal's position transform.
const motion = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active), (prefers-reduced-transparency: reduce), (prefers-contrast: more)');
const properties = ['--glass-rim','--rim-light','--rim-contrast','--glass-frost-blur','--lab-tint','--paper','--ink','--line','--selected','--neo-angle','--neo-power',
    '--neo-away-x','--neo-away-y','--neo-depth','--neo-shadow-intensity','--neo-offset','--neo-bevel','--cast','--shade','--shine'];

function stop(state) {
    state.flight?.cancel();
    for (const fade of state.fades ?? []) fade.cancel();
    if (state.sheet) {
        state.sheet.closest('.material-popup')?.removeAttribute('data-opening');
        state.sheet.removeAttribute('style');
    }
    state.ghost?.remove();
    state.sheet = state.ghost = state.flight = state.fades = null;
}

// Reversing a close must resume the visible ink, including the early
// fade-out keyframe. Animation progress alone is not its opacity.
function labelOpacity(state, open) {
    const label=state.fades?.[0]?.effect.target;
    return label ? Number(getComputedStyle(label).opacity) : open ? 0 : 1;
}

// Animate the glass and its labels on one browser timeline. Real portal
// content keeps its final layout and hit targets throughout the opening.
function animatePopup(state, {open,target,box,start,end,radius,labels,textOpacity}) {
    const timing = {duration:open ? 240 : 180, fill:'both'};
    const shape = (rect,radius) => {
        const x=rect.width/box.width, y=rect.height/box.height;
        return {
            transform:`translate(${rect.left-box.left}px,${rect.top-box.top}px) scale(${x},${y})`,
            borderRadius:`${radius/x}px / ${radius/y}px`
        };
    };
    state.fades = labels.map(label=>open
        ? label.animate([{opacity:textOpacity},{opacity:1}],{...timing,easing:'cubic-bezier(.45,0,.35,1)'})
        : label.animate([{opacity:textOpacity,easing:'ease-out'},{offset:.6,opacity:0},{opacity:0}],timing));
    const from = shape(start,open ? Math.min(start.width,start.height)/2 : radius);
    const to = shape(end,open ? radius : Math.min(end.width,end.height)/2);
    // Retrace the opening path. Keep the shrinking glass visible until
    // the labels have receded, then dissolve at the adjoining edge.
    const frames = open ? [from,to] : [
        {...from,opacity:1},
        {offset:.45,opacity:1,easing:'ease-in'},
        {...to,opacity:0}
    ];
    const easing=open ? 'cubic-bezier(.15,.9,.28,1)' : 'cubic-bezier(.36,.04,.54,1)';
    const flight = state.flight = target.animate(frames,{...timing,easing});
    if (open && labels[0]?.classList.contains('note-rows')) {
        // Tall panels can reveal text well outside the growing glass. A paint
        // mask follows the sheet without clipping any live pointer targets.
        const mask=rect=>({
            maskImage:'linear-gradient(black,black)',maskRepeat:'no-repeat',
            maskPosition:`${rect.left-box.left}px ${rect.top-box.top}px`,
            maskSize:`${rect.width}px ${rect.height}px`
        });
        state.fades.push(labels[0].animate([mask(start),mask(end)],{...timing,easing}));
    }
    flight.onfinish = () => { if(state.flight===flight) stop(state); };
}

export function observePopups(root,onPanel) {
    const states = new Map();
    let frame = 0;
    function decorate(target) {
        target.dataset.preset = root.dataset.preset;
        target.dataset.crystal = root.dataset.crystal;
        target.toggleAttribute('data-highlight-only',root.hasAttribute('data-highlight-only'));
        target.dataset.palette = root.dataset.palette;
        target.dataset.neoLit = root.dataset.neoLit;
        const css = getComputedStyle(root);
        for (const name of properties) target.style.setProperty(name,css.getPropertyValue(name));
    }
    function transition(state, open, panel, trigger) {
        const button = trigger.getBoundingClientRect();
        const box = open ? panel.getBoundingClientRect() : state.box;
        // An inert portal may already have moved to (0,0) on dismissal.
        // Resolve the interrupted shape relative to its last open position.
        let current = state.ghost?.getBoundingClientRect();
        const textOpacity = labelOpacity(state,open);
        if (state.sheet && box) {
            const rect=state.sheet.getBoundingClientRect();
            const parent=state.panel.getBoundingClientRect();
            current={width:rect.width,height:rect.height,
                left:box.left+rect.left-parent.left,top:box.top+rect.top-parent.top};
        }
        stop(state);
        state.open = open;
        if (!button.width || !box?.width || !box.height ||
            motion.matches || root.dataset.preset === 'Classic') return;

        // Open from the adjoining button edge so its label stays visible,
        // including when Floating UI flips the menu above the trigger.
        const origin = popupOrigin(open ? takePopupPress(trigger,button) : button,box);
        const start = current?.width && current.height ? current : open ? origin : box;
        const end = open ? box : origin;
        // Transform only the material, leaving the portal, rows and hit targets
        // at their final coordinates. Opening keeps the full glass opacity.
        const content = [...state.panel.children].filter(child=>!child.hasAttribute('data-material-face'));
        let target;
        if (open) {
            target = state.sheet = panel.querySelector('.material-sheet');
            const css = getComputedStyle(panel);
            Object.assign(target.style,{
                background:css.background, boxShadow:css.boxShadow,
                backdropFilter:css.backdropFilter, border:css.border
            });
            panel.setAttribute('data-opening','');
        } else {
            // NeoUI has dismissed the real portal. Fade a non-interactive
            // copy of its rows inside the shrinking shell, excluding optics.
            target = state.ghost = document.createElement('div');
            target.className = 'material-flight lit-surface';
            target.inert = true;
            target.setAttribute('aria-hidden','true');
            decorate(target);
            Object.assign(target.style,{left:box.left+'px',top:box.top+'px',
                width:box.width+'px',height:box.height+'px'});
            const labels = document.createElement('div');
            labels.className = 'material-return-labels';
            labels.dataset.kind = trigger.dataset.popup;
            labels.append(...content.map(child=>child.cloneNode(true)));
            for (const node of labels.querySelectorAll('[id]')) node.removeAttribute('id');
            target.append(labels);
            document.body.append(target);
        }
        animatePopup(state, {open,target,box,start,end,radius:19,textOpacity,
            labels:open ? content : [target.lastElementChild]});
    }
    function sync() {
        frame = 0;
        if (!root.isConnected) return destroy();
        for (const [trigger,state] of states) {
            const panel = document.querySelector('.material-popup.'+trigger.dataset.popup);
            const open = trigger.getAttribute('aria-expanded') === 'true';
            if (open && (!panel || !panel.offsetWidth || getComputedStyle(panel).visibility==='hidden')) {
                if (state.attempts++ < 20) schedule();
                continue;
            }
            state.attempts=0;
            if (!open && state.open) transition(state,false,panel,trigger);
            if (state.panel && (!open || panel!==state.panel)) {
                if (open) stop(state);
                // Reuse the last WebGL output after cleanup detaches its 2D
                // canvas. No live renderer or extra capture during the return.
                const image = state.ghost && state.panel.querySelector('canvas.neo-glass-webgl');
                onPanel(state.panel,false);
                if (image) state.ghost.prepend(image);
                state.panel=null;
            }
            if (open && panel && state.panel !== panel) {
                state.panel=panel;
                decorate(panel);
                onPanel(panel,true);
            }
            if (open && !state.open) transition(state,true,panel,trigger);
            if (open) state.box=panel.getBoundingClientRect();
        }
    }
    function schedule() {
        if (!frame) frame=requestAnimationFrame(sync);
    }
    function refresh() {
        for (const state of states.values()) {
            stop(state);
            if (state.panel) decorate(state.panel);
        }
        schedule();
    }
    // NeoUI sets data-state once placement is final. Consume the contact
    // before paint, even when placement completes inside an animation frame.
    const observer = new MutationObserver(records=>{
        if (records.some(record=>record.attributeName==='data-state')) {
            cancelAnimationFrame(frame);
            sync();
        } else schedule();
    });
    for (const t of root.querySelectorAll('[data-popup]')) {
        states.set(t,{open:false,attempts:0});
        observer.observe(t,{attributeFilter:['data-state']});
    }
    observer.observe(document.body,{childList:true,subtree:true});
    motion.addEventListener('change',refresh);
    window.addEventListener('resize',refresh);
    function destroy() {
        observer.disconnect();
        motion.removeEventListener('change',refresh);
        window.removeEventListener('resize',refresh);
        cancelAnimationFrame(frame);
        for(const state of states.values()) {
            stop(state);
            if(state.panel)onPanel(state.panel,false);
        }
        states.clear();
    }
    schedule();
    return {refresh,destroy};
}

// Start at the touching edge, including panels above the button and
// submenus flipped to the left or shifted up by Floating UI.
function popupOrigin(button,box,child=false) {
    if (!child) return {width:button.width,height:button.height,left:button.left,
        top:box.top<button.top ? button.top-button.height : button.bottom};
    const size=Math.min(button.height,box.width,box.height);
    return {width:size,height:size,top:button.top+(button.height-size)/2,
        left:box.left<button.left ? button.left-size : button.right};
}

function returningNote(state,frame,glass,rows) {
    const {box}=state;
    const ghost=state.ghost=frame.cloneNode(false);
    ghost.inert=true;
    ghost.setAttribute('aria-hidden','true');
    ghost.classList.add('note-return');
    ghost.classList.toggle('note-child',state.child);
    Object.assign(ghost.style,{left:box.left+'px',top:box.top+'px',width:box.width+'px',height:box.height+'px'});
    // Never clone the custom element. Its live backdrop and observers stay
    // with the portal. Only the last paper bitmap travels with the return.
    const face=glass.cloneNode(false);
    const edge=glass.querySelector('neo-lab-edge');
    if (edge) {
        const still=document.createElement('span');
        still.className='note-still';
        still.setAttribute('rim',edge.getAttribute('rim'));
        still.setAttribute('rim-width',edge.getAttribute('rim-width'));
        const image=edge.takeFrame?.();
        if (image) { still.dataset.renderer='WebGL 2'; still.append(image); }
        face.append(still);
    }
    const labels=rows.cloneNode(true);
    for (const el of labels.querySelectorAll('[id]')) el.removeAttribute('id');
    face.append(labels);
    ghost.append(face);
    document.body.append(ghost);
    labels.scrollTop=rows.scrollTop;
    return {target:face,labels:[labels]};
}

export function observeNoteMenus(root) {
    const states=new Map();
    // The submenu triggers live in the main portal, outside the Notes root.
    // Bind them only while their parent is open, never on inert exit copies.
    const presses=new Map();
    function syncPresses() {
        const active=new Set();
        const main=root.querySelector('.note-more');
        if (main && root.dataset.preset==='Liquid') {
            active.add(main);
            const panel=document.getElementById(main.getAttribute('aria-controls'));
            if (panel?.dataset.state==='open') {
                for (const row of panel.querySelectorAll('[role=menuitem][aria-haspopup=menu]')) active.add(row);
            }
        }
        for (const [trigger,dispose] of presses) {
            if (!active.has(trigger)) { dispose(); presses.delete(trigger); }
        }
        for (const trigger of active) {
            if (!presses.has(trigger)) presses.set(trigger,mountButtonPress(trigger,trigger));
        }
    }
    function transition(panel) {
        const open=panel.dataset.state==='open';
        const frame=panel.querySelector('.note-frame');
        if (!frame || !root.isConnected) return;
        let state=states.get(panel);
        if (open===!!state?.open) return;
        const glass=frame.querySelector('.note-menu'),rows=frame.querySelector('.note-rows');
        if (open) {
            const main=root.querySelector('.note-more');
            if (!main) return;
            const child=panel.classList.contains('note-child');
            const trigger=child ? document.getElementById(main.getAttribute('aria-controls'))
                ?.querySelector('[aria-controls="'+CSS.escape(panel.id)+'"]') : main;
            if (!trigger || trigger.getAttribute('aria-controls')!==panel.id) return;
            const box=frame.getBoundingClientRect();
            state??={};
            state.child=child;
            state.box=box;
            const anchor=trigger.getBoundingClientRect();
            state.origin=popupOrigin(anchor,box,child);
            state.start=popupOrigin(takePopupPress(trigger,anchor),box,child);
            state.radius=parseFloat(getComputedStyle(frame).borderTopLeftRadius);
            states.set(panel,state);
        }
        const {box,origin,radius}=state;
        // The dismissed portal may already be at (0,0). Recover an interrupted
        // expansion relative to its last visible rectangle.
        let current=state.ghost?.firstElementChild.getBoundingClientRect();
        const textOpacity=labelOpacity(state,open);
        if (!open && state.flight) {
            const rect=glass.getBoundingClientRect(),base=frame.getBoundingClientRect();
            current={left:box.left+rect.left-base.left,top:box.top+rect.top-base.top,
                width:rect.width,height:rect.height};
        }
        stop(state);
        state.open=open;
        if (motion.matches || root.dataset.preset==='Classic' || !box.width || !box.height || !origin.width) return;
        const layers=open ? {target:glass,labels:[rows]} : returningNote(state,frame,glass,rows);
        animatePopup(state,{...layers,open,box,radius,textOpacity,
            start:current ?? (open ? state.start : box),end:open ? box : origin});
    }
    function reset() {
        for (const state of states.values()) stop(state);
        states.clear();
    }
    // data-state changes after Floating UI resolves the placement. Start
    // before paint so an unanimated full-size menu never flashes first.
    const observer=new MutationObserver(records=>{
        for (const {target} of records) {
            if (target===root) { reset(); syncPresses(); }
            else if (target.matches('.note-popup')) {
                transition(target);
                if (!target.classList.contains('note-child')) syncPresses();
            }
        }
    });
    syncPresses();
    observer.observe(document.body,{subtree:true,attributeFilter:['data-state']});
    observer.observe(root,{attributeFilter:['data-preset']});
    motion.addEventListener('change',reset);
    window.addEventListener('resize',reset);
    return ()=>{
        observer.disconnect();
        motion.removeEventListener('change',reset);
        window.removeEventListener('resize',reset);
        for (const dispose of presses.values()) dispose();
        presses.clear();
        reset();
    };
}
