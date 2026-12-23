// The lab adds navigation, content lenses and Notes to the library renderer.
import { attachPaperEdge } from './paper.js';
import { createSelection } from '../../NeoUI.Blazor/glass/selection.js';
import { createSelectionOverlay } from '../../NeoUI.Blazor/glass/selection-overlay.js';
import { createContentRefraction } from './content.js';
import { drawsLens, createDrawnLens } from './upstream/drawn.js';
import { createGlassSurface } from '../../NeoUI.Blazor/glass/surface.js';
import { packedMap, maps } from '../../NeoUI.Blazor/glass/packed.js';
import { mount as mountHost, update, refresh, cleanup, nativeBackdrop, contrastBand, svg } from '../../NeoUI.Blazor/glass/renderer.js';
export { update, refresh, cleanup, nativeBackdrop };
export { selectionMap } from '../../NeoUI.Blazor/glass/packed.js';

let nextId = 0;
const features = {createSelection, createSelectionOverlay, bindSurface, createContentRefraction, drawsLens, createDrawnLens};
export function mount(element, options) {
    return mountHost(element, options, features);
}
const renderer = { mount, update, refresh, cleanup };
export function bindSurface(host) {
    return createGlassSurface(host, renderer);
}

// Batch related faces into a single interop call, including the first paint.
export function mountSurfaces(hosts, settings) {
    const elements = Array.isArray(hosts) ? hosts : [hosts];
    if (elements.some(host => !host?.isConnected)) throw new Error('Glass host detached');
    const surfaces = elements.map(bindSurface);
    const apply = next => { for (const surface of surfaces) surface.update(next); };
    const destroy = () => { for (const surface of surfaces) surface.destroy(); };
    try {
        apply(settings);
        return {apply, destroy};
    } catch (error) {
        destroy();
        throw error;
    }
}

// A marker travels with its surface through portal moves. Prefer a native
// backdrop filter. WebGL needs an explicitly registered source.
export function installEdgeElement() {
    if (customElements.get('neo-lab-edge')) return;
    customElements.define('neo-lab-edge',class extends HTMLElement {
        static observedAttributes=['rim','rim-width','contrast'];
        rimWidth(radius) {
            return Math.min(Number(this.getAttribute('rim-width') ?? 14),radius*.58);
        }
        attributeChangedCallback(name) {
            if (!this.isConnected) return;
            // The rim is a CSS overlay. Keep the active filter or texture intact.
            if (name==='rim') {
                if (this.path) this.report(this.path);
            } else if (this.resize) this.refresh();
        }
        connectedCallback() {
            this.hostSurface=this.parentElement;
            this.solid=matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
            this.select=()=>{
                this.stop();
                this.report(this.solid.matches?'Solid':'CSS rim');
                const mode=this.getAttribute('renderer');
                if (this.solid.matches || mode==='css') return;
                if (mode==='auto' && nativeBackdrop()) {
                    this.resize=new ResizeObserver(()=>this.refresh());
                    this.resize.observe(this.hostSurface);
                    // Blazor replaces a portal's inline style when lighting or
                    // frost changes. Restore the filter without rebuilding its map.
                    this.surfaceChanges=new MutationObserver(records=>{
                        const style=this.hostSurface.style;
                        if (records.some(r=>r.attributeName==='data-night')) this.refresh();
                        if (this.filterUrl && !style.getPropertyValue('--neo-edge-filter'))
                            style.setProperty('--neo-edge-filter',this.filterUrl);
                    });
                    this.surfaceChanges.observe(this.hostSurface,{attributeFilter:['style','data-night']});
                } else this.usePaper();
            };
            this.solid.addEventListener('change',this.select);
            this.select();
        }
        usePaper() {
            const source=document.getElementById(this.getAttribute('source'));
            this.paper=attachPaperEdge(this,source,name=>this.report(name));
        }
        takeFrame() { return this.paper?.pause(); }
        report(name) {
            this.path=name;
            if ((name==='CSS rim' || name==='CSS highlight') && this.getAttribute('rim')==='off') name='CSS frost';
            if (this.dataset.renderer!==name)this.dataset.renderer=name;
            if (!this.hostSurface?.matches('.note-strip'))return;
            const output=this.closest('.note-app')?.querySelector('#note-engine-status');
            if (output && output.textContent!==name)output.textContent=name;
        }
        refresh() {
            const face=this.hostSurface;
            if (!face?.isConnected || !this.resize) return;
            const w=face.offsetWidth,h=face.offsetHeight;
            if (!w || !h || w*h>180000) { this.clear(); this.report('CSS rim'); return; }
            const radius=Math.min(w/2,h/2,parseFloat(getComputedStyle(face.closest('.note-frame') ?? face).borderTopLeftRadius));
            const width=this.rimWidth(radius);
            if (!width) { this.clear(); this.report('CSS highlight'); return; }
            const contrast=Number(this.getAttribute('contrast'));
            const key='rim:'+w+':'+h+':'+radius+':'+width+':'+contrast;
            if (key===this.key) return;
            this.clear();
            // Preserve an undistorted centre. Sample through the curved
            // perimeter of the blurred backdrop without bending menu glyphs.
            try {
                const map=packedMap(key,()=>maps(w,h,2*width/h,2,radius,contrast),w,h,1.35,1);
                const id='neo-edge-'+(++nextId);
                const defs=svg('svg',{width:0,height:0,'aria-hidden':true});
                defs.style.position='absolute';
                const filter=svg('filter',{id,x:0,y:0,width:w,height:h,filterUnits:'userSpaceOnUse','color-interpolation-filters':'sRGB'});
                filter.append(svg('feImage',{href:map.url,x:0,y:0,width:w,height:h,preserveAspectRatio:'none',result:'xy'}),
                    svg('feDisplacementMap',{in:'SourceGraphic',in2:'xy',scale:map.scale,xChannelSelector:'R',yChannelSelector:'G',result:'refracted'}));
                contrastBand(filter,'refracted','xy',contrast);
                defs.append(filter);
                document.body.append(defs);
                this.registry=defs;
                this.filterUrl='url("#'+id+'")';
                face.style.setProperty('--neo-edge-filter',this.filterUrl);
                this.key=key;
                this.report('SVG backdrop');
            } catch {
                // A browser may parse the SVG filter but fail to build the map.
                this.stop();
                this.report('CSS rim');
                this.usePaper();
            }
        }
        clear() {
            this.filterUrl=null;
            this.hostSurface?.style.removeProperty('--neo-edge-filter');
            this.registry?.remove();
            this.registry=null;
            this.key=null;
        }
        stop() {
            this.surfaceChanges?.disconnect();
            this.surfaceChanges=null;
            this.resize?.disconnect();
            this.resize=null;
            this.paper?.destroy();
            this.paper=null;
            this.clear();
        }
        disconnectedCallback() {
            this.solid.removeEventListener('change',this.select);
            this.stop();
            this.hostSurface=null;
        }
    });
}
