// Use NeoUI’s preloaded Floating UI hook to keep the playground independent of a CDN.
import * as floating from "./vendor/floating-dom.js";
import { createMaterialsScene } from './materials-scene.js';
import { observePopups, observeNoteMenus } from './popups.js';

let users = 0;
export function acquirePositioning() {
    users++;
    window.FloatingUIDOM ??= floating;
}
export function releasePositioning() {
    if (--users === 0 && window.FloatingUIDOM === floating) delete window.FloatingUIDOM;
}

// Report the actual paint path, including fallback after a context loss.
// Watch the renderer attributes only, never continuously changing geometry.
function trackControlRenderer(root) {
    const output=root.querySelector('[data-control-renderer]');
    const navOutput=root.querySelector('[data-nav-renderer]');
    const nav=root.querySelector('[data-material-face=nav]');
    const faces=[...root.querySelectorAll('[data-material-face="control"]')];
    const names={
        'webgl-picture':'WebGL 2',
        'native-svg-backdrop':'SVG backdrop',
        'svg-artwork':'SVG artwork'
    };
    function describe({dataset}) {
        if (dataset.glassMode==='solid') return 'Solid';
        return names[dataset.glassRenderer] ?? 'CSS frost';
    }
    const observer=new MutationObserver(()=>{
        const label=[...new Set(faces.map(describe))].join(' / ');
        const navLabel=describe(nav);
        if (navLabel!==navOutput.textContent) navOutput.textContent=navLabel;
        if (label!==output.textContent) output.textContent=label;
    });
    for (const face of [...faces,nav]) observer.observe(face,{
        attributeFilter:['data-glass-mode','data-glass-renderer']
    });
    return observer;
}

export function start(root) {
    acquirePositioning();
    const renderer=trackControlRenderer(root);
    const handles=new Map(),panels=new Map();
    let optics, revision=0, settings, scene;
    function clear() {
        for (const id of handles.values()) optics.cleanup(id);
        handles.clear();
        scene?.destroy();
        scene=null;
    }
    function applyFace(host) {
        const kind=host.dataset.materialFace;
        const lens=kind==='lens',panel=kind==='panel';
        const options={
            ...settings,enhanced:true,interactive:kind==='control',inspector:lens,
            surfaceOnly:kind!=='nav',panel,scene:kind==='nav' || panel ? scene : null,
            renderer:lens ? undefined : settings.renderer,
            // Width sets the extent of the curved band. Depth still scales
            // optical displacement independently of that footprint.
            bend:lens ? settings.bend : settings.bend*settings.depth/.55,
            lensBlur:panel ? Math.max(4,settings.lensBlur) : settings.lensBlur,
            zoom:panel ? 1 : settings.zoom,
            quality:settings.quality==='auto' ? (kind==='control'||panel?'standard':'advanced') : settings.quality
        };
        if(handles.has(host)) optics.update(handles.get(host),options);
        else handles.set(host,optics.mount(host,options));
    }
    const popups=observePopups(root,(panel,open)=>{
        if (!open) {
            const host=panels.get(panel);
            if (handles.has(host)) optics.cleanup(handles.get(host));
            handles.delete(host);
            host?.remove();
            panels.delete(panel);
            return;
        }
        const host=document.createElement('span');
        host.dataset.materialFace='panel';
        host.setAttribute('aria-hidden','true');
        // Keep the sampled rectangle stable as the inner material expands.
        const sheet=document.createElement('span');
        sheet.className='material-sheet';
        const surface=document.createElement('span');
        surface.className='neo-glass-surface';
        sheet.append(surface);
        host.append(sheet);
        panel.append(host);
        panels.set(panel,host);
        if(optics && root.dataset.preset==='Liquid')applyFace(host);
    });
    return {
        async apply(next) {
            const current=++revision;
            settings=next;
            root.toggleAttribute('data-highlight-only',settings.crystalRim && settings.rimWidth===0);
            root.toggleAttribute('data-color-rim',settings.edgeContrast>0);
            if (settings.edgeContrast>0) root.style.setProperty('--color-band',Math.min(4,settings.rimWidth*.3)+'px');
            else root.style.removeProperty('--color-band');
            popups.refresh();
            if (root.dataset.preset!=='Liquid') {
                clear();
                return;
            }
            optics ??= await import('./glass.js');
            if(current!==revision || !root.isConnected) return;
            const needsScene=settings.rimWidth>0 &&
                (settings.renderer==='webgl' || (settings.renderer==='auto' && !optics.nativeBackdrop()));
            if(!needsScene) {
                scene?.destroy();
                scene=null;
            } else scene ??= createMaterialsScene(root,()=>{
                for(const [host,id] of handles) {
                    if (host.dataset.materialFace==='nav' || host.dataset.materialFace==='panel') optics.refresh(id);
                }
            });
            for (const host of root.querySelectorAll('[data-material-face]')) applyFace(host);
            for (const host of panels.values()) applyFace(host);
        },
        destroy() {
            revision++;
            renderer.disconnect();
            clear();
            popups.destroy();
            releasePositioning();
        }
    };
}

export function startNotes(root) {
    // The Notes toolbar is usable as soon as the browser menu is mounted.
    // Upgrade its CSS rim independently, even on a slow first visit.
    acquirePositioning();
    const destroy = observeNoteMenus(root);
    if (window.customElements && !customElements.get('neo-lab-edge')) {
        import('./glass.js').then(({installEdgeElement})=>installEdgeElement())
            .catch(error=>console.warn('Notes kept the CSS rim', error));
    }
    return {destroy() { destroy(); releasePositioning(); }};
}
