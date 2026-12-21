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

export function start(root) {
    acquirePositioning();
    const popups=observePopups(root);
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
            clear();
            popups.destroy();
            releasePositioning();
        }
    };
}
