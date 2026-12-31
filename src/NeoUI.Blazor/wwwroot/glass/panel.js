import { portalTokens, applyTokens, palette } from './portal-theme.js';
import { createGlassSurface } from './surface.js';
import { motion, stop, animatePopup, popupOrigin } from './popup-motion.js';
import { takePopupPress } from './press.js';

// A force-mounted portal can be hidden for the lifetime of the application.
// Keep just the visibility observer until its positioning controller opens it.
export function mountPanel(face, renderer, optics) {
    const panel = face.parentElement;
    const portal = panel.closest('[data-portal-content]');
    const hint = panel.dataset.neoHint;
    const state = {};
    let exit, restoreInput, closeDuration;
    const binding = createGlassSurface(face, renderer);
    let trigger, frame, inherited = new Map(), overrides = new Map(), open = false;

    function inherit() {
        if (!trigger) return;
        // The portal is outside the provider's DOM subtree. Read only on
        // open and when that scope changes, never on pointer or scroll.
        const tokens = portalTokens(trigger), optics = new Map();
        for (const [name, value] of tokens) {
            // Keep ordinary Liquid tokens intact for controls inside the popup.
            // Geometry, tint and timing already resolve in CSS or on the panel.
            if (!hint && name.startsWith('--neo-liquid-panel-')) {
                const key = name.slice('--neo-liquid-panel-'.length);
                if (!['radius','open','close','tint','rim-width','zoom'].includes(key))
                    optics.set('--neo-liquid-' + key, value);
            }
        }
        inherited = applyTokens(panel.style, inherited, tokens);
        overrides = applyTokens(face.style, overrides, optics);
        const nextPalette = palette(trigger);
        if (face.dataset.palette !== nextPalette) face.dataset.palette = nextPalette;
        face.neoParentFace = trigger.closest('[data-neo-chrome=panel]')?.querySelector(':scope > neo-material-face[data-panel]');
        face.neoAnchor = face.neoParentFace?.neoAnchor || trigger;
    }
    function update() {
        inherit();
        // The floating wrapper owns visibility, outside the scoped panel.
        closeDuration = getComputedStyle(panel).getPropertyValue('--neo-liquid-panel-close').trim() || '180ms';
        portal?.style.setProperty('--neo-panel-close',closeDuration);
        binding.update({...optics(face), panel:true, interactive:false});
    }
    const theme = new MutationObserver(update);
    // Floating UI can flip a portal without resizing it. Refresh the artwork
    // crop on placement changes without re-reading the trigger's theme.
    const placement = new MutationObserver(() => {
        if (face.dataset.glassRenderer !== 'native-svg-backdrop') binding.refresh();
    });
    function animateOpen() {
        if (motion.matches || !trigger?.isConnected) return;
        const box = panel.getBoundingClientRect();
        if (!box.width || !box.height) return;
        const css = getComputedStyle(panel);
        const time = css.getPropertyValue('--neo-liquid-panel-open').trim();
        state.duration = time ? parseFloat(time) * (time.endsWith('ms') ? 1 : 1000) : 240;
        if (!(state.duration > 0)) return;
        const rect = trigger.getBoundingClientRect();
        const context = trigger.matches('[aria-haspopup=menu]:not(button,[role=menuitem])');
        const start = context ? {top:box.top,left:box.left,width:12,height:12} :
            popupOrigin(takePopupPress(trigger,rect),box,trigger.matches('[role=menuitem]'));
        if (!start.width || !start.height) return;
        const radius = parseFloat(css.borderTopLeftRadius) || 0;
        const labels = [...panel.children].filter(el=>el!==face);
        animatePopup(state,{open:true,target:face,box,start,end:box,radius,labels,textOpacity:0});
    }
    function fadeInPlace() {
        // Blazor can replace the wrapper's inline style on dismissal. Restore
        // the scoped timing before the browser resolves the exit transition.
        if (portal && !portal.style.getPropertyValue('--neo-panel-close'))
            portal.style.setProperty('--neo-panel-close',closeDuration);
        const transitions = portal?.getAnimations() ?? [];
        const fade = transitions.find(a=>a.transitionProperty === 'opacity');
        if (!fade) {
            stop(state);
            binding.release();
            return;
        }
        // Browser interaction already makes the portal inert. A Blazor
        // portal normally relies on visibility:hidden, delayed by the fade.
        if (!portal.inert && !panel.inert) {
            panel.inert = true;
            restoreInput = () => { panel.inert = false; restoreInput = null; };
        }
        exit = fade;
        if (panel.matches('[role=listbox]')) {
            // A Select commit can spend the first frame updating the bound
            // value and trigger. Start both clocks together after that work.
            // Input and ARIA are already dismissed by the portal controller.
            const closing = transitions.filter(a=>a === fade || a.transitionProperty === 'visibility');
            for (const a of closing) {
                a.pause();
                a.currentTime = 0;
            }
            frame = requestAnimationFrame(()=>{
                if (exit === fade) for (const a of closing) a.play();
            });
        }
        state.flight?.pause();
        for (const a of state.fades ?? []) a.pause();
        const finish = () => {
            if (exit !== fade) return;
            exit = null;
            restoreInput?.();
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
            placement.disconnect();
            fadeInPlace();
            trigger = face.neoAnchor = face.neoParentFace = null;
            return;
        }
        trigger = document.getElementById(panel.dataset.neoAnchor || panel.getAttribute('aria-labelledby')) ||
            (panel.id && document.querySelector('[aria-controls="'+CSS.escape(panel.id)+'"]'));
        for (let el=trigger?.parentElement; el; el=el.parentElement)
            theme.observe(el,{attributeFilter:['style','class','data-palette']});
        update();
        if (portal) placement.observe(portal, {attributeFilter:['style']});
        if (exit) {
            // Reopening cancels the CSS fade. Keep the live binding and
            // resume any interrupted opening without jumping to the trigger.
            exit = null;
            restoreInput?.();
            state.flight?.play();
            for (const a of state.fades ?? []) a.play();
        } else if (!hint) frame = requestAnimationFrame(animateOpen);
    }
    const visible = new MutationObserver(sync);
    visible.observe(panel,{attributeFilter:['data-state']});
    sync();
    return () => {
        cancelAnimationFrame(frame);
        visible.disconnect();
        placement.disconnect();
        exit = null;
        restoreInput?.();
        portal?.style.removeProperty('--neo-panel-close');
        theme.disconnect();
        stop(state);
        binding.destroy();
        delete face.neoAnchor;
        delete face.neoParentFace;
        for (const name of overrides.keys()) face.style.removeProperty(name);
        for (const name of inherited.keys()) panel.style.removeProperty(name);
    };
}
