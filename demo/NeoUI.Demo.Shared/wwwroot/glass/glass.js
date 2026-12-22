/*
MIT License

Copyright (c) 2026 Kelvin Zhang

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
/* NeoUI Glass experimental browser renderer. No dependencies; no navigation ownership.
 * Rounded edge normals and quartic bezel model adapted from Glisse lens.ts;
 * small-surface SVG backdrop pipeline informed by refraction.ts.
 * Copyright (c) 2026 Kelvin Zhang — MIT. Full notice: ./GLISSE-LICENSE.txt
 * https://github.com/0kzh/glisse
 */
import { attachPaperEdge } from './paper.js';
import { createPictureLens, rimLight } from './picture.js';
import { mountButtonPress } from './press.js';
import { packedMap } from './packed.js';
import { createFrameTask } from './frames.js';
import { createSelection } from './selection.js';
import { createContentRefraction, createLabelRefraction } from './content.js';
import { drawsLens, createDrawnLens } from './upstream/drawn.js';
const NS = 'http://www.w3.org/2000/svg';
const instances = new Map();
let nextId = 0, detachObserver;
const svg = (tag, attrs = {}) => {
    const node = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    return node;
};
// Avoid invalidating an SVG image/filter when the sampled scene is unchanged.
const attribute=(node,name,value)=>{value=String(value);if(node.getAttribute(name)!==value)node.setAttribute(name,value);};
const styleValue=(node,name,value)=>{if(node.style[name]!==value)node.style[name]=value;};
const bounded = (value, fallback, min, max) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
function appearance(state, options) {
    state.enhanced = !!options.enhanced;
    // The curved band bends the backdrop independently of its painted glint.
    state.refract = state.enhanced && (!options.renderer ||
        (options.renderer!=='css' && options.rimWidth>0));
    state.scene = options.scene;
    state.panel = !!options.panel;
    state.rimWidth = options.rimWidth;
    state.edgeContrast = options.edgeContrast || 0;
    state.rounding = state.panel ? '19px' : '999px';
    if (state.useNative===undefined || state.renderer!==options.renderer) {
        state.useNative = !options.inspector && (!options.renderer || options.renderer==='auto') && nativeBackdrop();
        state.renderer = options.renderer;
    }
    state.lensBlur = bounded(options.lensBlur, 0, 0, 12);
    state.bend = bounded(options.bend, 1.7, -1, 3);
    state.depth = bounded(options.depth, .55, .05, 1);
    state.dispersion = bounded(options.dispersion, 1.4, 0, 3);
    state.packed = options.quality === 'standard' || state.dispersion === 0;
    if (state.packed) state.dispersion = 0;
    state.zoom = bounded(options.zoom, 1.29, 1, 2);
    // Navigation stays a capsule in both materials; shape tuning belongs to the inspector.
    state.squircle = options.inspector ? bounded(options.squircle, 0, 0, 1) : 0;
    state.saturation = bounded(options.saturation, 120, 50, 180);
    state.statusId = options.statusId;
    state.inspector = !!options.inspector;
    state.selection = !!options.selection;
    state.compound = !!options.compound;
    if(state.resetKey!==options.resetKey){state.offsetX=state.offsetY=0;state.resetKey=options.resetKey;}
}

// Glisse's round/superellipse edge geometry, limited to a small lens surface.
function edge(x, y, w, h, exponent, radius) {
    const qx = Math.abs(x) - w / 2 + radius, qy = Math.abs(y) - h / 2 + radius;
    if (qx <= 0) return { distance: qy - radius, nx: 0, ny: Math.sign(y) };
    if (qy <= 0) return { distance: qx - radius, nx: Math.sign(x), ny: 0 };
    const level = (qx ** exponent + qy ** exponent) ** (1 / exponent);
    const gx = (qx / Math.max(level, .001)) ** (exponent - 1);
    const gy = (qy / Math.max(level, .001)) ** (exponent - 1);
    const length = Math.hypot(gx, gy) || 1;
    return { distance: (level - radius) / length, nx: Math.sign(x) * gx / length, ny: Math.sign(y) * gy / length };
}
function outline(w, h, exponent) {
    const r = h / 2, points = [];
    for (const [cx, cy, sx, sy, reverse] of [[w-r,r,1,-1,true],[w-r,h-r,1,1,false],[r,h-r,-1,1,true],[r,r,-1,-1,false]]) {
        for (let i=0;i<=24;i++) {
            const a=(reverse?24-i:i)/24*Math.PI/2;
            points.push(`${(cx+sx*r*Math.cos(a)**(2/exponent)).toFixed(2)},${(cy+sy*r*Math.sin(a)**(2/exponent)).toFixed(2)}`);
        }
    }
    return `M${points.join('L')}Z`;
}
// Quartic bezel profile adapted from lens.ts. Normalized Snell refraction.
const profile = Array.from({length:256}, (_, i) => {
    const t=Math.max(.004,i/255), surface=(1-(1-t)**4)**.25;
    const incident=Math.atan((1-t)**3/surface**3);
    return Math.tan(incident-Math.asin(Math.sin(incident)/1.5))*(.6+surface);
});
const maximum = Math.max(...profile);
function maps(w, h, depth, exponent, radius = h / 2, contrast = 0) {
    const data=Array.from({length:4},()=>new Float32Array(w*h));
    // The displacement map has a spare blue channel. Use it as a soft
    // mask for the outer part of the bezel without another image upload.
    if (contrast) data.push(new Uint8Array(w*h));
    const band=depth*h/2,reach=3.2*band;
    for (let row=0;row<h;row++) for (let col=0;col<w;col++) {
        const x=col+.5-w/2,y=row+.5-h/2,at=edge(x,y,w,h,exponent,radius);
        const t=Math.min(1,Math.max(0,-at.distance/band));
        const index=t*255, low=Math.floor(index);
        const amount=at.distance<0 && -at.distance<band ? (profile[low]+(profile[Math.min(255,low+1)]-profile[low])*(index-low))/maximum : 0;
        const offset=row*w+col;
        data[0][offset]=-at.nx*amount*band/w;data[1][offset]=-at.ny*amount*band/h;
        if (contrast) {
            const u=Math.max(0,1-t*(contrast<0 ? 3 : 1.25));
            data[4][offset]=Math.round(255*u*u*(3-2*u));
        }
        // Ease magnification near the edge so it can still see the color
        // beneath it. Limit the shift on long bars and narrow bezels.
        if (contrast>0 && data[4][offset]) {
            const lift=data[4][offset]/255;
            data[2][offset]=(-x+lift*Math.max(-reach,Math.min(reach,.55*x)))/w;
            data[3][offset]=(-y+lift*Math.max(-reach,Math.min(reach,.55*y)))/h;
        } else {
            data[2][offset]=-x/w;data[3][offset]=-y/h;
        }
    }
    return data;
}
// Fit the moving selection once. Its interior magnifies the label and the
// curved shoulders pull the image inward. The mask fades to neutral off-face.
function selectionMap(pose,settings,box) {
    const w=Math.max(1,Math.round(pose.width)), h=pose.height;
    const depth=Math.max(.42,settings.depth);
    // A modest center magnification keeps glyphs legible at the extremes
    // of the inspection sliders. Bound the bend at the end caps separately.
    const zoom=1+Math.min(.22,(settings.zoom-1)*1.45), bend=settings.bend*.65;
    const ax=box ? pose.barWidth : 1, ay=box ? pose.barHeight : 1;
    return packedMap(`selection:${w}:${h}:${depth}:${bend}:${zoom}:${ax}:${ay}`,()=>{
        const fields=maps(w,h,depth,2);
        for(let i=0;i<w*h;i++){
            const x=i%w+.5-w/2, y=Math.floor(i/w)+.5-h/2;
            const inside=h/2-Math.hypot(Math.max(0,Math.abs(x)-(w-h)/2),y);
            const fade=Math.max(0,Math.min(1,inside/Math.min(7,h*.15)));
            fields[0][i]*=fade/ax;fields[2][i]*=fade/ax;
            fields[1][i]*=fade/ay;fields[3][i]*=fade/ay;
        }
        return fields;
    },w,h,bend,zoom);
}
// Lift chroma around the sampled luminance in daylight. Neutral paper
// stays neutral. Dark glass uses the existing screen curve.
function contrastBand(graph,input,map,contrast) {
    if (!contrast) return;
    const dark=contrast<0;
    graph.append(
        svg('feColorMatrix',{in:map,values:'0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0',result:'band'}),
        dark ? svg('feComposite',{in:input,in2:input,operator:'arithmetic',k1:-1.7,k2:2.7,result:'vivid'})
             : svg('feColorMatrix',{in:input,type:'saturate',values:1.85,result:'vivid'}),
        svg('feComposite',{in:'vivid',in2:'band',operator:'in',result:'rimColor'}),
        svg('feComposite',{in:'rimColor',in2:input,operator:'over'}));
}
function rasterMaps(fields,w,h,bend,zoom,dispersion) {
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvas 2D unavailable');
    const image=ctx.createImageData(w,h),result=[];
    for(let ray=0;ray<3;ray++)for(let axis=0;axis<2;axis++) {
        const reach=bend*(1+(1-ray)*.1*dispersion),magnification=1-1/zoom;
        for(let pixel=0;pixel<w*h;pixel++) {
            const value=fields[axis][pixel]*reach+fields[axis+2][pixel]*magnification;
            const grey=Math.max(0,Math.min(255,Math.round(128+256*value))),offset=pixel*4;
            image.data[offset]=image.data[offset+1]=grey;
            image.data[offset+2]=fields[4] && !ray && !axis ? fields[4][pixel] : grey;
            image.data[offset+3]=255;
        }
        ctx.putImageData(image,0,0);result.push(canvas.toDataURL());
    }
    return result;
}

function status(state, mode, reason) {
    attribute(state.element,'data-glass-mode',mode);
    attribute(state.element,'data-glass-reason',reason);
    const output=state.statusId && document.getElementById(state.statusId);
    if (output && output.textContent!==reason) output.textContent=reason;
}
// Glisse also uses this native backdrop path in Chromium: scrolling is sampled
// by the browser, not copied to a second image after a JavaScript scroll event.
export function nativeBackdrop() {
    return /Chrom(?:e|ium)\//.test(navigator.userAgent) && CSS.supports('backdrop-filter','url("#neo-glass-native-probe")');
}
function removePicture(state) {
    state.pictureLens?.destroy();state.pictureLens=null;state.pictureSource=null;
}
function removeOptics(state) {
    state.registry?.remove();state.registry=null;
    state.surface.style.removeProperty('backdrop-filter');
    state.element.removeAttribute('data-glass-renderer');
    state.optics?.remove(); state.optics=null; state.filter=null; state.size=''; state.tuning='';
    state.surface.style.removeProperty('clip-path');
    state.surface.style.removeProperty('border-radius');
}
function backdropFor(element, overlap=false, box=element.getBoundingClientRect()) {
    for (const image of document.querySelectorAll('img[data-glass-backdrop]')) {
        // A local illustration moves with its controls. Fixed overlays still
        // need the live page (including text) behind them.
        const local=image.dataset.glassBackdrop==='local';
        if (local && !image.parentElement.contains(element)) continue;
        if (!image.complete || !image.naturalWidth) continue;
        const at=image.getBoundingClientRect();
        const contained=box.left>=at.left && box.right<=at.right && box.top>=at.top && box.bottom<=at.bottom;
        if(contained || (overlap && box.right>at.left && box.left<at.right && box.bottom>at.top && box.top<at.bottom))return {image,at,box,contained,local};
    }
    return null;
}
// A marked HTML region and its glass must be separate paint layers. Only
// select a source that covers the lens after ancestor overflow clipping.
function contentBehind(state) {
    const element=state.element, box=element.getBoundingClientRect();
    const scope=element.closest('.glass-demo') || document;
    for(const source of scope.querySelectorAll('[data-glass-content]')) {
        if(source.contains(element) || element.contains(source))continue;
        const at=source.getBoundingClientRect();
        if(at.width*at.height>180000 || box.left<at.left || box.right>at.right ||
            box.top<at.top || box.bottom>at.bottom)continue;
        let clipped=false;
        for(let parent=source.parentElement;parent && parent!==document.body;parent=parent.parentElement){
            const css=getComputedStyle(parent);
            if(css.overflowX==='visible' && css.overflowY==='visible')continue;
            const clip=parent.getBoundingClientRect();
            if((css.overflowX!=='visible' && (box.left<clip.left || box.right>clip.right)) ||
                (css.overflowY!=='visible' && (box.top<clip.top || box.bottom>clip.bottom))){clipped=true;break;}
        }
        if(!clipped)return source;
    }
    return null;
}
function releaseContent(state) {
    state.contentLens?.destroy();
    state.contentLens=null;
    state.contentSource=null;
}
function makeOptics(state,w,h) {
    const exponent=2+2*state.squircle, id=`neo-glass-lens-${state.id}-${++state.revision}`;
    const optics=svg('svg',{viewBox:`0 0 ${w} ${h}`,width:'100%',height:'100%','aria-hidden':true,class:'neo-glass-optics'});
    const defs=svg('defs');
    const graph=svg('filter',{id,x:-w/2,y:-h/2,width:2*w,height:2*h,filterUnits:'userSpaceOnUse','color-interpolation-filters':'sRGB'});
    const fields=maps(w,h,state.depth,exponent,state.radius,state.edgeContrast);
    const input=state.renderer?'frosted':'SourceGraphic';
    if(state.renderer)graph.append(svg('feGaussianBlur',{in:'SourceGraphic',stdDeviation:0,result:input,'data-frost':''}));
    if (state.packed) {
        graph.append(svg('feImage',{x:0,y:0,width:w,height:h,preserveAspectRatio:'none',result:'xy','data-map':'xy'}),
            svg('feDisplacementMap',{in:input,in2:'xy',xChannelSelector:'R',yChannelSelector:'G',result:'restored'}));
    } else {
        for (let c=0;c<3;c++) {
            for (const axis of ['X','Y']) {
                graph.append(svg('feImage',{x:0,y:0,width:w,height:h,preserveAspectRatio:'none',result:`raw-${axis}-${c}`,'data-map':`${c}-${axis}`}));
                const transfer=svg('feComponentTransfer',{in:`raw-${axis}-${c}`,result:`pull-${axis}-${c}`});
                for(const channel of ['R','G','B']) transfer.append(svg(`feFunc${channel}`,{type:'linear',slope:255/256}));
                transfer.append(svg('feFuncA',{type:'linear',slope:0,intercept:.5}));graph.append(transfer);
            }
            graph.append(svg('feDisplacementMap',{in:input,in2:`pull-X-${c}`,scale:w,xChannelSelector:'R',yChannelSelector:'A',result:`across-${c}`}));
            graph.append(svg('feDisplacementMap',{in:`across-${c}`,in2:`pull-Y-${c}`,scale:h,xChannelSelector:'A',yChannelSelector:'R',result:`ray-${c}`}));
            // Glisse's RGB recombination: sum premultiplied thirds, then restore colour.
            const rows=[0,1,2].map(row=>[0,1,2].map(col=>row===c && col===c?1:0).join(' ')+' 0 0').join(' ');
            graph.append(svg('feColorMatrix',{in:`ray-${c}`,type:'matrix',values:rows+' 0 0 0 0.333333 0',result:`colour-${c}`}));
        }
        graph.append(svg('feComposite',{in:'colour-0',in2:'colour-1',operator:'arithmetic',k2:1,k3:1,result:'rg'}),
            svg('feComposite',{in:'rg',in2:'colour-2',operator:'arithmetic',k2:1,k3:1,result:'rgb'}),
            svg('feColorMatrix',{in:'rgb',type:'matrix',values:'3 0 0 0 0 0 3 0 0 0 0 0 3 0 0 0 0 0 1 0',result:'restored'})
        );
    }
    graph.append(svg('feColorMatrix',{in:'restored',type:'saturate',values:1.2,result:'saturated','data-saturation':''}));
    contrastBand(graph,'saturated',state.packed?'xy':'raw-X-0',state.edgeContrast);
    if(!state.renderer)graph.append(svg('feGaussianBlur',{in:'saturated',stdDeviation:0,'data-frost':''}));
    defs.append(graph); optics.append(defs);
    const group=svg('g',{filter:`url(#${id})`}), picture=svg('image',{preserveAspectRatio:'none'});
    group.append(picture); optics.append(group);
    const shape=outline(w,h,exponent);
    const rim=svg(state.inspector?'path':'rect',{...(state.inspector?{d:shape}:{x:1,y:1,width:w-2,height:h-2,rx:(h-2)/2}),fill:'none',stroke:'white','stroke-width':2,'stroke-opacity':.6,'data-rim':''});
    optics.append(rim);
    removeOptics(state); state.surface.append(optics);
    if(state.useNative) {
        const registry=svg('svg',{width:0,height:0,'aria-hidden':true});
        registry.style.cssText='position:absolute;pointer-events:none';registry.append(defs);document.body.append(registry);
        state.registry=registry;group.style.display='none';
    }
    Object.assign(state,{optics,filter:graph,group,picture,rim,fields,mapTuning:"",size:`${w}:${h}:${state.depth}:${state.squircle}:${state.packed}:${state.edgeContrast}`});
    state.surface.style.clipPath=state.inspector?`path('${shape}')`:`inset(0 round ${state.rounding})`;
    state.surface.style.borderRadius=state.inspector?'0':state.rounding;
}
function paint(state) {
    const {element}=state;
    const active=element.querySelector('[aria-current="location"]');
    if (active) {
        const left=`${active.offsetLeft}px`,width=`${active.offsetWidth}px`;
        if(element.style.getPropertyValue('--active-left')!==left)element.style.setProperty('--active-left',left);
        if(element.style.getPropertyValue('--active-width')!==width)element.style.setProperty('--active-width',width);
    }
    render(state);
    state.labelLens?.refreshLayout();
    state.selectionController?.update(state);
}

function pictureLoaded(event) {
    if (event.target.matches?.('img[data-glass-backdrop]')) invalidateScene();
}

function invalidateScene(event) {
    for (const state of instances.values()) {
        // Scrolling the document cannot change a local control’s crop. Keep
        // resize, image load, preset and nested scroll invalidations intact.
        if (event?.type==='scroll' && event.target===document && state.localBackdrop) continue;
        if (state.refract && !state.inspector && state.visible !== false) state.task.wake();
    }
}

function sourceFor(state,box) {
    if (!state.refract || (state.renderer && state.useNative) ||
        state.transparency.matches || state.contrast.matches || state.forced.matches) return null;
    if (state.scene && !state.webglFailed) {
        try { return state.scene.sample(box); }
        catch { state.webglFailed=true; }
    }
    return backdropFor(state.element,!state.inspector,box);
}

function render(state, geometry) {
    if (!state.element.isConnected) return;
    const {element,surface}=state;
    if(state.inspector) {
        styleValue(element,'translate',`${state.offsetX||0}px ${state.offsetY||0}px`);
        const room=element.parentElement.getBoundingClientRect(),box=element.getBoundingClientRect();
        const dx=box.left<room.left?room.left-box.left:box.right>room.right?room.right-box.right:0;
        const dy=box.top<room.top?room.top-box.top:box.bottom>room.bottom?room.bottom-box.bottom:0;
        if(dx||dy) {state.offsetX=(state.offsetX||0)+dx;state.offsetY=(state.offsetY||0)+dy;element.style.translate=`${state.offsetX}px ${state.offsetY}px`;}
    }
    if(element.dataset.glassReady!=='true')element.dataset.glassReady='true';
    const solid=state.transparency.matches || state.contrast.matches || state.forced.matches;
    if(state.compound){
        const source=element.parentElement.querySelector(':scope > [data-glass-content]');
        renderCompound(state,solid,source);return;
    }
    const box=geometry?.box ?? element.getBoundingClientRect();
    const artwork=geometry ? geometry.source : sourceFor(state,box);
    state.localBackdrop=artwork?.local || (state.renderer && state.useNative);
    if(!artwork && !state.scene && !state.inspector && !state.useNative && state.refract && !solid && !document.hidden){
        const marked=contentBehind(state);
        if(marked){
            if(state.pictureLens)state.pictureLens.canvas.hidden=true;
            renderCompound(state,solid,marked);return;
        }
    }
    if(state.contentLens){releaseContent(state);removeOptics(state);}
    const source=artwork && (artwork.contained || !state.webglFailed) ? artwork : null;
    if(state.pictureLens && state.pictureLens.canvas.hidden!==!source)state.pictureLens.canvas.hidden=!source;
    // The native filter lives inside the transformed face. Fit once in
    // layout pixels and let CSS carry the map through lift and stretch.
    // WebGL still needs the live screen crop to sample the correct pixels.
    const localMap=state.selection && state.renderer && state.useNative;
    const w=localMap ? surface.offsetWidth : Math.round(box.width);
    const h=localMap ? surface.offsetHeight : Math.round(box.height);
    if (state.renderer) {
        state.radius=state.panel ? Math.min(19,w/2,h/2) : h/2;
        state.depth=2*Math.min(state.radius*.58,state.rimWidth)/Math.max(1,h);
    }
    // Native backdrops follow browser scrolling. Other engines retain the
    // small artwork SVG fallback; neither path invokes .NET while scrolling.
    const oversized=w>800 || h>(state.panel?640:260) || w*h>180000;
    if (!state.refract || solid || (!source && !state.useNative) || w<1 || h<1 || oversized) {
        if(!state.refract || solid || oversized || state.inspector)removePicture(state);
        removeOptics(state);
        status(state,solid?'solid':'frost',solid?'Solid surface · accessibility preference':state.enhanced?'CSS frost · move over the artwork to see the lens':'CSS frost · refraction off');
        return;
    }
    // Both inspection and fixed navigation sample still artwork with the same
    // GPU shader. Retain its texture while temporarily outside the artwork.
    if(source && !state.webglFailed) {
        if(state.pictureSource!==source.image){removePicture(state);state.pictureSource=source.image;}
        state.pictureLens ||= createPictureLens(surface,source.image,state.changed);
        const optics=state.panel ? {...state,depth:state.depth*h/Math.min(w,h)} : state;
        if(state.pictureLens?.draw(optics,source)) {
            if(state.optics || state.registry)removeOptics(state);
            const shapeKey=`${w}:${h}:${state.squircle}`;
            if(state.pictureShapeKey!==shapeKey){state.pictureShapeKey=shapeKey;state.pictureClip=`path('${outline(w,h,2+2*state.squircle)}')`;}
            styleValue(surface,'clipPath',state.inspector?state.pictureClip:`inset(0 round ${state.rounding})`);
            styleValue(surface,'borderRadius',state.inspector?'0':state.rounding);
            const {at,box}=source,canvas=state.pictureLens.canvas;
            if(canvas.hidden)canvas.hidden=false;
            // Keep glass over the artwork until its last pixel passes. Only
            // the part beyond the artwork uses CSS frost, instead of switching
            // the entire pill at the first edge intersection.
            const top=Math.max(0,at.top-box.top),right=Math.max(0,box.right-at.right),bottom=Math.max(0,box.bottom-at.bottom),left=Math.max(0,at.left-box.left);
            styleValue(canvas,'clipPath',`inset(${top}px ${right}px ${bottom}px ${left}px)`);
            styleValue(surface,'backdropFilter',source.contained?'none':'blur(var(--glass-frost-blur,14px)) saturate(var(--glass-saturation,120%))');
            attribute(element,'data-glass-renderer','webgl-picture');
            status(state,'enhanced',source.contained?'WebGL picture lens · Glisse optics':'WebGL artwork + CSS frost outside the picture');return;
        }
        state.webglFailed=true;removePicture(state);
    }
    if(source && (source.rasterKey || !source.contained) && !state.useNative) {
        removeOptics(state);status(state,'frost','CSS frost · outside the artwork');return;
    }
    try {
        if (state.size!==`${w}:${h}:${state.depth}:${state.squircle}:${state.packed}:${state.edgeContrast}`) makeOptics(state,w,h);
        const tuning=[state.bend,state.zoom,state.dispersion,state.lensBlur,state.saturation].join(':');
        if (state.tuning!==tuning) {
            const mapTuning=[state.bend,state.zoom,state.dispersion].join(':');
            if(state.mapTuning!==mapTuning) {
                if (state.packed) {
                    const map = packedMap(state.size+':'+mapTuning,state.fields,w,h,state.bend,state.zoom);
                    attribute(state.filter.querySelector('[data-map]'),'href',map.url);
                    attribute(state.filter.querySelector('feDisplacementMap'),'scale',map.scale);
                } else {
                    const pictures=rasterMaps(state.fields,w,h,state.bend,state.zoom,state.dispersion);
                    state.filter.querySelectorAll('[data-map]').forEach((node,k)=>attribute(node,'href',pictures[k]));
                }
                state.mapTuning=mapTuning;
            }
            state.filter.querySelector('[data-saturation]').setAttribute('values',state.saturation/100);
            state.filter.querySelector('[data-frost]').setAttribute('stdDeviation',state.lensBlur);
            const id=`neo-glass-lens-${state.id}-${++state.revision}`;
            state.filter.id=id; state.group.setAttribute('filter',`url(#${id})`);
            state.tuning=tuning;
        }
        if(state.useNative) {
            styleValue(surface,'backdropFilter',`url("#${state.filter.id}")`);
            attribute(element,'data-glass-renderer','native-svg-backdrop');
            attribute(state.rim,'stroke-opacity',Math.min(1,rimLight(element)));
            status(state,'enhanced','Native SVG backdrop · browser-synchronised scrolling');
            return;
        }
        attribute(element,'data-glass-renderer','svg-artwork');
        const {image,at,box}=source,css=getComputedStyle(image);
        const fit=Math.max(at.width/image.naturalWidth,at.height/image.naturalHeight);
        const iw=image.naturalWidth*fit,ih=image.naturalHeight*fit;
        const position=css.objectPosition.split(' ').map(value=>parseFloat(value)/100);
        const x=at.left-box.left+(at.width-iw)*(position[0]??.5);
        const y=at.top-box.top+(at.height-ih)*(position[1]??.5);
        attribute(state.picture,'href',image.currentSrc || image.src);
        attribute(state.picture,'x',x);attribute(state.picture,'y',y);
        attribute(state.picture,'width',iw);attribute(state.picture,'height',ih);
        styleValue(state.picture,'filter',css.filter);
        attribute(state.rim,'stroke-opacity',Math.min(1,rimLight(element)));
        status(state,'enhanced','SVG glass · artwork lens active');
    } catch {
        removeOptics(state);status(state,'frost','CSS frost · SVG renderer unavailable');
    }
}
// Explicit, bounded DOM sources keep compound filters off the whole page.
function renderCompound(state,solid,source) {
    const paused=state.compoundVisible===false || document.hidden;
    if(paused && state.enhanced && !solid){
        releaseContent(state);
        attribute(state.element,'data-glass-renderer','paused');
        status(state,'enhanced','Compound lens · paused outside view');
        return;
    }
    if(!state.enhanced||solid||!source||source.offsetWidth*source.offsetHeight>180000){
        releaseContent(state);removeOptics(state);
        status(state,solid?'solid':'frost',solid?'Solid surface · accessibility preference':'CSS frost · compound content unfiltered');return;
    }
    if(state.contentSource!==source){
        releaseContent(state);
        removeOptics(state);
        state.drawnContent=!state.contentGpuFailed && drawsLens();
        const makeLens=state.drawnContent ? (glass,content,options)=>createDrawnLens(glass,content,options,state.surface,()=>{
            if(!instances.has(state.id) || state.contentLens!==handle)return;
            state.contentGpuFailed=true;
            releaseContent(state);
            paint(state);
        }) : undefined;
        const handle=createContentRefraction(state.element,source,{makeLens});
        state.contentLens=handle;state.contentSource=source;
    }
    state.contentLens.update(1,state);
    const w=state.element.offsetWidth,h=state.element.offsetHeight,key=`${w}:${h}:${state.squircle}`;
    if(state.size!==key){
        const shape=state.inspector?outline(w,h,2+2*state.squircle):null;
        removeOptics(state);
        state.optics=svg('svg',{viewBox:`0 0 ${w} ${h}`,width:'100%',height:'100%','aria-hidden':true,class:'neo-glass-optics'});
        const geometry=shape?{d:shape}:{x:1,y:1,width:w-2,height:h-2,rx:(h-2)/2};
        state.rim=svg(shape?'path':'rect',{...geometry,fill:'none',stroke:'white','stroke-width':2,'data-rim':''});
        state.optics.append(state.rim);state.surface.append(state.optics);state.size=key;
        state.surface.style.clipPath=shape?`path('${shape}')`:'inset(0 round 999px)';
        state.surface.style.borderRadius=shape?'0':'999px';
    }
    attribute(state.rim,'stroke-opacity',(parseFloat(getComputedStyle(state.element).getPropertyValue('--glass-rim'))||0)/100);
    attribute(state.element,'data-glass-renderer',state.drawnContent?'webgl-content':'svg-content');
    status(state,'enhanced',state.drawnContent?'WebGL content lens · text and images':'SVG compound lens · live text, image and CSS layers');
}
export function mount(element, options={}) {
    for (const state of instances.values()) if (state.element===element) cleanup(state.id);
    const id=++nextId;
    const state={id,element,surface:element.querySelector('.neo-glass-surface'),size:'',tuning:'',revision:0,
        transparency:matchMedia('(prefers-reduced-transparency: reduce)'),contrast:matchMedia('(prefers-contrast: more)'),forced:matchMedia('(forced-colors: active)')};
    if (!state.surface) throw new Error('Glass surface missing');
    appearance(state,options);instances.set(id,state);
    if (options.interactive) state.releasePress = mountButtonPress(element.closest('button'), element);
    state.changed=()=>paint(state);
    state.task=createFrameTask(()=>{
        if (!element.isConnected || document.hidden) return;
        if (state.layoutDirty || state.inspector) {
            state.layoutDirty=false;
            return () => paint(state);
        }
        const box=element.getBoundingClientRect();
        const source=sourceFor(state,box);
        return () => render(state,{box,source});
    });
    if(!state.inspector && !state.selection && !options.surfaceOnly) {
        state.labelLens=createLabelRefraction(element,state.surface,selectionMap);
        state.selectionController=createSelection(element,(face,amount,settings,pose)=>{
            const native=settings.useNative && settings.refract;
            state.labelLens.update(amount,settings,pose,native);
            if(amount>.01) {
                if(!state.selectionSurface){
                    state.selectionSurface=document.createElement('span');state.selectionSurface.className='neo-glass-surface';
                    face.append(state.selectionSurface);face.style.setProperty('--glass-tint','0%');
                }
                if(!native) {
                    if(state.selectionHandle!=null) {
                        cleanup(state.selectionHandle);
                        state.selectionHandle=null;
                    }
                    attribute(face,'data-glass-mode','enhanced');
                    attribute(face,'data-glass-renderer',settings.refract?'svg-content':'frost');
                    return;
                }
                // Native backdrop sampling tracks the transformed face on its
                // own. Only changes in optics or layout require a new paint.
                const strength=settings.renderer ? 1 : amount;
                const key=[settings.renderer,settings.rimWidth,settings.bend,settings.zoom,
                    settings.depth,settings.saturation,settings.dispersion,settings.lensBlur,
                    settings.edgeContrast,settings.packed,strength,Math.round(pose.width),pose.height].join(':');
                if(state.selectionHandle!=null && state.selectionKey===key)return;
                state.selectionKey=key;
                const options={...settings,selection:true,inspector:false,enhanced:true,statusId:null,
                    zoom:1+(settings.zoom-1)*strength,bend:settings.bend*strength};
                if(state.selectionHandle==null)state.selectionHandle=mount(face,options);
                else update(state.selectionHandle,options);
            } else {
                if(state.selectionHandle!=null && state.selectionKey)update(state.selectionHandle,{...settings,selection:true,inspector:false,enhanced:false,statusId:null});
                state.selectionKey=null;
                face.removeAttribute('data-glass-renderer');
            }
        });
    }
    state.visibility=()=>paint(state);document.addEventListener('visibilitychange',state.visibility);
    // A changed label can move its siblings without changing their sizes.
    state.resize=new ResizeObserver(()=>{
        if (state.localBackdrop) invalidateScene();
        else state.changed();
    });
    state.resize.observe(element);
    state.scroll=()=>{ state.layoutDirty=true; state.task.wake(); };
    if (typeof IntersectionObserver!=='undefined') {
        state.intersection=new IntersectionObserver(entries=>{
            const visible=entries[entries.length-1].isIntersecting;
            if (!instances.has(id) || visible===state.visible) return;
            state.visible=state.compoundVisible=visible;
            if (visible || state.compound) state.scroll();
        });
        state.intersection.observe(element);
    }
    if(state.inspector) {
        state.down=event=>{
            if(event.pointerType==='mouse' && event.button!==0)return;
            state.grab={id:event.pointerId,x:event.clientX,y:event.clientY,offsetX:state.offsetX||0,offsetY:state.offsetY||0};
            element.setPointerCapture(event.pointerId);element.dataset.dragging='true';
        };
        state.move=event=>{
            if(!state.grab || state.grab.id!==event.pointerId)return;
            state.offsetX=state.grab.offsetX+event.clientX-state.grab.x;
            state.offsetY=state.grab.offsetY+event.clientY-state.grab.y;
            if(state.compound && !state.drawnContent)state.scroll();else paint(state);
        };
        state.up=()=>{state.grab=null;delete element.dataset.dragging;};
        state.key=event=>{
            const step=event.shiftKey?40:10,move={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[event.key];
            if(!move)return;event.preventDefault();state.offsetX=(state.offsetX||0)+move[0];state.offsetY=(state.offsetY||0)+move[1];paint(state);
        };
        element.addEventListener('pointerdown',state.down);element.addEventListener('pointermove',state.move);
        element.addEventListener('pointerup',state.up);element.addEventListener('pointercancel',state.up);element.addEventListener('lostpointercapture',state.up);element.addEventListener('keydown',state.key);
    }
    state.theme=new MutationObserver(state.scroll);
    state.theme.observe(element.closest('.glass-demo') || document.documentElement,{attributes:true,attributeFilter:['data-palette','class']});
    window.addEventListener('resize',state.scroll,{passive:true});
    for (const media of [state.transparency,state.contrast,state.forced]) media.addEventListener('change',state.changed);
    if (!detachObserver) {
        window.addEventListener('scroll',invalidateScene,{passive:true,capture:true});
        document.addEventListener('load',pictureLoaded,true);
        const sources=new ResizeObserver(invalidateScene);
        const observed=new Set();
        const refresh=()=>{
            const images=new Set(document.querySelectorAll('img[data-glass-backdrop]'));
            for (const image of observed) if (!images.has(image)) {
                sources.unobserve(image);
                observed.delete(image);
            }
            for (const image of images) if (!observed.has(image)) {
                sources.observe(image);
                observed.add(image);
            }
            invalidateScene();
        };
        const changes=new MutationObserver(records=>{
            for (const current of instances.values()) if (!current.element.isConnected) cleanup(current.id);
            if (instances.size && records.some(r=>r.type==='attributes' ||
                [...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1 &&
                    (n.matches('img[data-glass-backdrop]') || n.querySelector('img[data-glass-backdrop]'))))) refresh();
        });
        changes.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-glass-backdrop']});
        detachObserver={disconnect(){
            changes.disconnect();
            sources.disconnect();
            window.removeEventListener('scroll',invalidateScene,true);
            document.removeEventListener('load',pictureLoaded,true);
        }};
        refresh();
    }
    paint(state);return id;
}
export function refresh(id) { instances.get(id)?.task.wake(); }
export function update(id,options={}) {
    const state=instances.get(id);if(!state)return;
    if (state.renderer!==options.renderer) {
        removePicture(state);
        removeOptics(state);
        state.webglFailed=false;
    }
    appearance(state,options);paint(state);
}
export function cleanup(id) {
    const state=instances.get(id);if(!state)return;
    state.releasePress?.();
    state.selectionController?.destroy();
    state.labelLens?.destroy();
    releaseContent(state);
    if(state.selectionHandle!=null)cleanup(state.selectionHandle);
    state.selectionSurface?.remove();
    state.task.destroy();document.removeEventListener('visibilitychange',state.visibility);
    state.intersection?.disconnect();state.resize.disconnect();state.theme.disconnect();
    if(state.down) {
        for(const [name,handler]of [['pointerdown',state.down],['pointermove',state.move],['pointerup',state.up],['pointercancel',state.up],['lostpointercapture',state.up],['keydown',state.key]])state.element.removeEventListener(name,handler);
        if(state.grab && state.element.hasPointerCapture(state.grab.id))state.element.releasePointerCapture(state.grab.id);
        state.element.style.removeProperty('translate');delete state.element.dataset.dragging;
    }
    window.removeEventListener('resize',state.scroll);
    for(const media of [state.transparency,state.contrast,state.forced])media.removeEventListener('change',state.changed);
    removePicture(state);removeOptics(state);
    state.element.style.removeProperty('--active-left');state.element.style.removeProperty('--active-width');
    state.element.dataset.glassMode='frost';delete state.element.dataset.glassReady;
    instances.delete(id);if(!instances.size){detachObserver?.disconnect();detachObserver=null;}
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
