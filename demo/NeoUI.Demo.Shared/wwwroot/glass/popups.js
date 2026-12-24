import { mountButtonPress, takePopupPress } from '../../NeoUI.Blazor/glass/press.js';

import {motion, stop, labelOpacity, animatePopup, popupOrigin} from '../../NeoUI.Blazor/glass/popup-motion.js';

const properties = ['--glass-rim','--rim-light','--rim-contrast','--glass-frost-blur','--lab-tint','--paper','--ink','--line','--selected','--neo-angle','--neo-power',
    '--neo-away-x','--neo-away-y','--neo-depth','--neo-shadow-intensity','--neo-offset','--neo-bevel','--cast','--shade','--shine'];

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
