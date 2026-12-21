// Animate only a decorative shell between the two rectangles. NeoUI retains
// focus, hit testing, selection and the floating portal's position transform.
const motion = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
const properties = ['--glass-rim','--glass-frost-blur','--lab-tint','--paper','--ink','--line','--selected','--neo-angle','--neo-power',
    '--neo-away-x','--neo-away-y','--neo-depth','--neo-shadow-intensity','--neo-offset','--neo-bevel','--cast','--shade','--shine'];

export function observePopups(root,onPanel) {
    const states = new Map();
    let frame = 0;
    const stop = state => {
        state.ghost?.remove();
        state.flight?.cancel();
        state.fade?.cancel();
        state.ghost = state.flight = state.fade = null;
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
        const start = state.ghost?.getBoundingClientRect() ??
            (open ? trigger.getBoundingClientRect() : state.box);
        stop(state);
        state.open = open;
        if (open) state.box = panel.getBoundingClientRect();
        const end = open ? state.box : trigger.getBoundingClientRect();
        if (!start?.width || !end.width || motion.matches || root.dataset.preset === 'Classic') return;

        const ghost = document.createElement('div');
        ghost.className = 'material-flight lit-surface';
        ghost.setAttribute('aria-hidden','true');
        decorate(ghost);
        document.body.append(ghost);
        state.ghost = ghost;
        const duration = open ? 345 : 235;
        const key = (rect,radius) => ({
            left:rect.left+'px', top:rect.top+'px', width:rect.width+'px',
            height:rect.height+'px', borderRadius:radius+'px'
        });
        const from = key(start,open ? start.height/2 : 19);
        const to = key(end,open ? 19 : end.height/2);
        state.flight = ghost.animate([
            {...from,opacity:1,easing:'cubic-bezier(.2,.8,.3,1.1)'},
            {...to,opacity:1,offset:.75}, {...to,opacity:0}
        ],{duration,fill:'both'});
        if (open) {
            const above = end.top < start.top;
            state.fade = panel.animate([
                {opacity:0,scale:'.94',translate:'0 '+(above?'8px':'-8px')},
                {opacity:0,offset:.3},
                {opacity:1,scale:'1',translate:'0 0'}
            ],{duration,easing:'ease-out'});
        }
        state.flight.onfinish = () => {
            if (state.ghost === ghost) {
                stop(state);
                if(open && state.panel===panel)onPanel(panel,true);
            }
        };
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
            if (state.panel && (!open || panel!==state.panel)) {
                onPanel(state.panel,false);
                state.panel=null;
            }
            if (open && panel && state.panel !== panel) {
                state.panel=panel;
                decorate(panel);
                onPanel(panel,true);
            }
            if (state.open !== open) transition(state,open,panel,trigger);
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
