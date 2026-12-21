// Animate only a decorative shell between the two rectangles. NeoUI retains
// focus, hit testing, selection and the floating portal's position transform.
const motion = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active), (prefers-reduced-transparency: reduce), (prefers-contrast: more)');
const properties = ['--glass-rim','--rim-light','--glass-frost-blur','--lab-tint','--paper','--ink','--line','--selected','--neo-angle','--neo-power',
    '--neo-away-x','--neo-away-y','--neo-depth','--neo-shadow-intensity','--neo-offset','--neo-bevel','--cast','--shade','--shine'];

export function observePopups(root,onPanel) {
    const states = new Map();
    let frame = 0;
    const stop = state => {
        state.flight?.cancel();
        for (const fade of state.fades ?? []) fade.cancel();
        if (state.sheet) {
            state.sheet.closest('.material-popup')?.removeAttribute('data-opening');
            state.sheet.removeAttribute('style');
        }
        state.ghost?.remove();
        state.sheet = state.ghost = state.flight = state.fades = null;
    };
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
        const textOpacity = state.fades?.[0]?.effect.getComputedTiming().progress ?? 1;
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
        const origin = {width:button.width,height:button.height,left:button.left,
            top:box.top<button.top ? button.top-button.height : button.bottom};
        const start = current?.width && current.height ? current : open ? origin : box;
        const end = open ? box : origin;
        // Transform only the material, leaving the portal, rows and hit targets
        // at their final coordinates. Opening keeps the full glass opacity.
        const timing = {duration:open ? 240 : 180, fill:'both'};
        const shape = (rect,radius) => {
            const x=rect.width/box.width, y=rect.height/box.height;
            return {
                transform:`translate(${rect.left-box.left}px,${rect.top-box.top}px) scale(${x},${y})`,
                borderRadius:`${radius/x}px / ${radius/y}px`
            };
        };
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
            // All effects created in this frame share the document timeline.
            // Fade the list viewport or popover children, excluding the glass.
            state.fades = content.map(child=>child.animate([{opacity:0},{opacity:1}],
                {...timing,easing:'cubic-bezier(.45,0,.35,1)'}));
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
            state.fades = [labels.animate([{opacity:textOpacity,easing:'ease-out'},
                {offset:.6,opacity:0},{opacity:0}],timing)];
        }
        const from = shape(start,open ? start.height/2 : 19);
        const to = shape(end,open ? 19 : end.height/2);
        // Retrace the opening path. Keep the shrinking glass visible until
        // the labels have receded, then dissolve at the adjoining edge.
        const frames = open ? [from,to] : [
            {...from,opacity:1},
            {offset:.45,opacity:1,easing:'ease-in'},
            {...to,opacity:0}
        ];
        const flight = state.flight = target.animate(frames,{...timing,
            easing:open ? 'cubic-bezier(.15,.9,.28,1)' : 'cubic-bezier(.36,.04,.54,1)'});
        flight.onfinish = () => { if(state.flight===flight) stop(state); };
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
    const observer = new MutationObserver(schedule);
    for (const t of root.querySelectorAll('[data-popup]')) {
        states.set(t,{open:false,attempts:0});
        observer.observe(t,{attributes:true,attributeFilter:['aria-expanded']});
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
