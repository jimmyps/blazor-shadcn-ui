// Use NeoUI’s preloaded Floating UI hook to keep the playground independent of a CDN.
import * as floating from "./vendor/floating-dom.js";
import { observePopups } from './popups.js';

let users = 0;
export function acquirePositioning() {
    users++;
    window.FloatingUIDOM ??= floating;
}
export function releasePositioning() {
    if (--users === 0 && window.FloatingUIDOM === floating) delete window.FloatingUIDOM;
}

// Report the actual paint path, including fallback after a context loss.
// Observe only the three control faces, never the continuously moving nav.
function trackControlRenderer(root) {
    const output=root.querySelector('[data-control-renderer]');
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
        if (label!==output.textContent) output.textContent=label;
    });
    for (const face of faces) observer.observe(face,{
        attributeFilter:['data-glass-mode','data-glass-renderer']
    });
    return observer;
}

export function start(root) {
    acquirePositioning();
    const popups=observePopups(root);
    const renderer=trackControlRenderer(root);
    const handles=new Map();
    let optics, revision=0, previous='';
    function clear() {
        for (const id of handles.values()) optics.cleanup(id);
        handles.clear();
    }
    return {
        async apply(settings) {
            const current=++revision;
            const preset=root.dataset.preset;
            const key=JSON.stringify([preset,root.dataset.palette,root.dataset.neoLit,root.style.cssText,settings]);
            if(previous!==key) popups.refresh();
            previous=key;
            if (preset!=='Liquid') {
                clear();
                return;
            }
            optics ??= await import('./glass.js');
            if(current!==revision || !root.isConnected) return;
            for (const host of root.querySelectorAll('[data-material-face]')) {
                const kind=host.dataset.materialFace;
                const options={
                    ...settings,enhanced:true,interactive:kind==='control',inspector:kind==='lens',
                    surfaceOnly:kind!=='nav',
                    quality:settings.quality==='auto' ? (kind==='control'?'standard':'advanced') : settings.quality
                };
                if(handles.has(host)) optics.update(handles.get(host),options);
                else handles.set(host,optics.mount(host,options));
            }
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

// Upgrade Notes surfaces already in the DOM as well as menus mounted later.
export async function registerEdges() {
    if (!window.customElements || customElements.get('neo-lab-edge')) return;
    const { installEdgeElement } = await import('./glass.js');
    installEdgeElement();
}
