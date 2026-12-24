import { createGlassSurface } from './surface.js';
import { motion, stop, labelOpacity, animatePopup, popupOrigin } from './popup-motion.js';
import { takePopupPress } from './press.js';

// A force-mounted portal can be hidden for the lifetime of the application.
// Keep just the visibility observer until its positioning controller opens it.
export function mountPanel(face, renderer, optics) {
    const panel = face.parentElement;
    const menu = panel.matches('[role=menu]') ? panel.closest('[data-portal-content]') : null;
    const state = {};
    let exit;
    const binding = createGlassSurface(face, renderer);
    let trigger, frame, inherited = [], open = false;

    function inherit() {
        if (!trigger) return;
        // The portal is outside the provider's DOM subtree. Read only on
        // open and when that scope changes, never on pointer or scroll.
        const source = getComputedStyle(trigger);
        const keys = Array.from(source).filter(name =>
            name.startsWith('--neo-liquid-') || name.startsWith('--neo-light-') ||
            name.startsWith('--neo-shadow-') || /^--(background|foreground|popover|muted|accent|primary|ring|border)(-foreground)?$/.test(name));
        for (const name of inherited) if (!keys.includes(name)) panel.style.removeProperty(name);
        for (const name of keys) panel.style.setProperty(name, source.getPropertyValue(name));
        inherited = keys;
        face.dataset.palette = trigger.closest('[data-palette]')?.dataset.palette ||
            (trigger.closest('.dark') ? 'dark' : 'light');
        face.neoAnchor = trigger.closest('[data-neo-chrome=panel]')?.querySelector('neo-material-face[data-panel]')?.neoAnchor || trigger;
    }
    function update() {
        inherit();
        // The floating wrapper owns visibility, outside the scoped panel.
        if (menu) menu.style.setProperty('--neo-menu-close',
            getComputedStyle(panel).getPropertyValue('--neo-liquid-panel-close').trim() || '180ms');
        binding.update({...optics(face), panel:true, interactive:false});
    }
    const theme = new MutationObserver(update);
    function transition(show) {
        const box = show ? panel.getBoundingClientRect() : state.box;
        const current = (state.ghost || (state.flight && face))?.getBoundingClientRect();
        const textOpacity = labelOpacity(state,show);
        stop(state);
        state.box = box;
        if (!box?.width || !box.height || motion.matches || !trigger?.isConnected) return;
        const css = getComputedStyle(panel);
        const time = css.getPropertyValue('--neo-liquid-panel-'+(show ? 'open' : 'close')).trim();
        state.duration = time ? parseFloat(time) * (time.endsWith('ms') ? 1 : 1000) : show ? 240 : 180;
        if (!(state.duration > 0)) return;
        const rect = trigger.getBoundingClientRect();
        const context = trigger.matches('[aria-haspopup=menu]:not(button,[role=menuitem])');
        const origin = context ? {top:box.top,left:box.left,width:12,height:12} :
            popupOrigin(show ? takePopupPress(trigger,rect) : rect,box,trigger.matches('[role=menuitem]'));
        if (!origin.width || !origin.height) return;
        const radius = parseFloat(css.borderTopLeftRadius) || 0;
        const start = current?.width && current.height ? current : show ? origin : box;
        let target = face;
        if (!show) {
            // No cloned menu IDs, focusable controls or second renderer.
            target = state.ghost = document.createElement('div');
            target.inert = true;
            target.setAttribute('aria-hidden','true');
            const paint = getComputedStyle(face);
            Object.assign(target.style, {
                position:'fixed', pointerEvents:'none', transformOrigin:'0 0',
                left:box.left+'px',top:box.top+'px',width:box.width+'px',height:box.height+'px',
                background:'color-mix(in srgb,'+css.getPropertyValue('--neo-fill')+' '+css.getPropertyValue('--glass-tint')+',transparent)',
                boxShadow:paint.boxShadow,backdropFilter:'blur(10px)',zIndex:'2147483646'
            });
            document.body.append(target);
        }
        const labels = show ? [...panel.children].filter(el=>el!==face) : [];
        animatePopup(state,{open:show,target,box,start,end:show ? box : origin,radius,labels,textOpacity});
    }
    function fadeMenu() {
        // The portal is already non-interactive. Keep the actual glass and
        // rows together for the opacity transition, even across a whole stack.
        const fade = menu.getAnimations().find(a=>a.transitionProperty === 'opacity');
        if (!fade) {
            stop(state);
            binding.release();
            return;
        }
        exit = fade;
        state.flight?.pause();
        for (const a of state.fades ?? []) a.pause();
        const finish = () => {
            if (exit !== fade) return;
            exit = null;
            stop(state);
            binding.release();
        };
        fade.finished.then(finish,finish);
    }
    function sync() {
        const visible = panel.dataset.state === 'open';
        if (open === visible) return;
        open = visible;
        cancelAnimationFrame(frame);
        if (!open) {
            theme.disconnect();
            if (menu) fadeMenu();
            else {
                transition(false);
                binding.release();
            }
            trigger = face.neoAnchor = null;
            return;
        }
        trigger = document.getElementById(panel.getAttribute('aria-labelledby')) ||
            (panel.id && document.querySelector('[aria-controls="'+CSS.escape(panel.id)+'"]'));
        for (let el=trigger?.parentElement; el; el=el.parentElement)
            theme.observe(el,{attributeFilter:['style','class','data-palette']});
        update();
        if (exit) {
            // Reopening cancels the CSS fade. Keep the live binding and
            // resume any interrupted opening without jumping to the trigger.
            exit = null;
            state.flight?.play();
            for (const a of state.fades ?? []) a.play();
        } else frame = requestAnimationFrame(()=>transition(true));
    }
    const visible = new MutationObserver(sync);
    visible.observe(panel,{attributeFilter:['data-state']});
    sync();
    return () => {
        cancelAnimationFrame(frame);
        visible.disconnect();
        exit = null;
        menu?.style.removeProperty('--neo-menu-close');
        theme.disconnect();
        stop(state);
        binding.destroy();
        delete face.neoAnchor;
        for (const name of inherited) panel.style.removeProperty(name);
    };
}
