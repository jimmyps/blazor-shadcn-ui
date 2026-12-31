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
import { createPictureLens, rimLight, maxLensArea } from './picture.js';
import { needsContrast } from './contrast.js';
import { mountButtonPress } from './press.js';
import { packedMap, maps } from './packed.js';
import { createFrameTask } from './frames.js';
const NS = 'http://www.w3.org/2000/svg';
const instances = new Map();
const mounted = new WeakMap();
let nextId = 0, detachObserver, hasArtwork = false;
export const svg = (tag, attrs = {}) => {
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
    if (state.element.localName === 'neo-material-face') {
        state.adaptiveRim=options.crystal;
        state.tintContrast=options.tintContrast;
        state.uniformShade=!!options.uniformShade;
        state.neutralShade=bounded(options.neutralShade,0,0,1);
        state.fieldTone=Number.isFinite(options.fieldShade) ? 1-bounded(options.fieldShade,0,0,1) : null;
        state.paintDirty=true;
        if (options.rimTaper) attribute(state.element,'data-rim-taper',options.rimTaper);
        else state.element.removeAttribute('data-rim-taper');
    }
    state.lift = options.lift;
    state.adaptivePalette = options.adaptivePalette;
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
    state.squircle = options.inspector || state.control ? bounded(options.squircle, 0, 0, 1) : 0;
    state.saturation = bounded(options.saturation, 120, 50, 180);
    state.statusId = options.statusId;
    state.inspector = !!options.inspector;
    state.selection = !!options.selection;
    state.compound = !!options.compound;
    if(state.resetKey!==options.resetKey){state.offsetX=state.offsetY=0;state.resetKey=options.resetKey;}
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
// Lift chroma around the sampled luminance in daylight. Neutral paper
// stays neutral. Dark glass uses the existing screen curve.
export function contrastBand(graph,input,map,contrast) {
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

function status(state, mode, reason, adaptive=false, live=false) {
    if (!!state.live!==live) {
        state.live=live;
        state.element.toggleAttribute('data-live-backdrop',live);
    }
    if (!!state.chroma!==adaptive) {
        state.chroma=adaptive;
        state.element.toggleAttribute('data-chroma',adaptive);
    }
    // Child WebGL lenses read the Card's fitted color response. Refresh after
    // this frame's writes if their earlier geometry pass saw the previous fit.
    if (state.element.parentElement?.dataset.neoChrome==='card' &&
        (state.element.dataset.glassMode!==mode || state.panelGain!==state.tintGain || state.panelSaturation!==state.saturation)) {
        state.panelGain=state.tintGain;
        state.panelSaturation=state.saturation;
        const card = state.element.parentElement.parentElement;
        for (const face of card.querySelectorAll('neo-material-face')) {
            const child = instances.get(mounted.get(face));
            if (child && child!==state && child.refract && !child.useNative) child.task.wake();
        }
    }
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
// Opacity on a centered modal creates a backdrop root. The animated panel
// must own the filter, while the decorative face still owns the rim and tint.
function setBackdrop(state, filter) {
    if (!state.dialog) {
        styleValue(state.surface,'backdropFilter',filter);
        return;
    }
    const style=state.dialog.style;
    if (style.getPropertyValue('--neo-dialog-filter')!==filter)
        style.setProperty('--neo-dialog-filter',filter);
}
// Identical native cards can share immutable SVG definitions. Each browser
// backdrop still samples its own live pixels. Keep definitions only while used.
const cardFilters=new Map();
function removeOptics(state) {
    if (state.cardFilter) {
        const entry=state.cardFilter;
        if (!--entry.refs) {
            cardFilters.delete(entry.key);
            entry.registry.remove();
        }
        state.cardFilter=null;
    } else state.registry?.remove();
    state.registry=null;
    state.bandMap=null;
    state.finish='';
    setBackdrop(state,'');
    state.element.removeAttribute('data-glass-renderer');
    state.optics?.remove(); state.optics=null; state.filter=null; state.size=''; state.tuning='';
    state.surface.style.removeProperty('clip-path');
    state.surface.style.removeProperty('border-radius');
}
// CSS resolves the actual material color, including selected and pressed tints.
// Unsupported color spaces retain CSS paint instead of guessing a neutral fill.
function readPaint(color) {
    const srgb=color.startsWith('color(srgb ');
    if (!srgb && !color.startsWith('rgb')) return null;
    const channels=color.match(/-?[\d.]+(?:e[+-]?\d+)?/gi);
    if (!channels || channels.length<3 || color.includes('none')) return null;
    const [red,green,blue,alpha=1]=channels.map(Number);
    const unit=srgb ? 1 : 255;
    return [red/unit,green/unit,blue/unit,alpha];
}

// Only take over the tint when the renderer covers the entire face. Cache
// the resolved color across scroll crops until the theme or contrast changes.
function fitMaterial(state,covered,color) {
    if (!state.paintDirty && state.covered===covered) return;
    state.covered=covered;
    state.paintDirty=false;
    const paint=covered && (state.adaptiveRim || state.tintContrast) && readPaint(color ?? getComputedStyle(state.surface).color);
    state.crystal=paint && state.adaptiveRim ? {...state.adaptiveRim,paint} : null;
    if (!state.crystal) state.mask=null;

    // A pale neutral fill can wash out an already bright backdrop. Keep the
    // actual tint alpha and leave accent colors and fully clear faces alone.
    state.tintGain=0;
    if (paint && state.tintContrast && paint[3]<1) {
        const neutral=bounded((Math.min(paint[0],paint[1],paint[2])-.85)/.1,0,0,1);
        state.tintGain=1.8*state.tintContrast*neutral*Math.min(1,paint[3]/.35);
    }
    state.shade=state.tintGain ? state.neutralShade * Math.min(1,state.tintGain) : 0;
    state.fieldMix=state.crystal && state.fieldTone!=null ? Math.min(1,state.tintGain) : 0;
    state.finishKey=state.crystal || state.tintGain ? JSON.stringify([state.crystal,state.tintGain,state.shade,state.fieldTone,state.uniformShade]) : '';
}

// A registered picture is the bottom of a local scene. Reconstruct the
// rounded fills between it and the control, in paint order. The trigger is
// the scope anchor for a portal, but the panel has its own screen coordinates.
function panelLayers(element, scene, box) {
    const layers=[];
    function add(r, css, color, blur) {
        const fill=readPaint(color);
        if (css.backgroundImage!=='none' || !Number.isFinite(blur) || !fill || layers.length===4) return false;
        const corner=css.borderTopLeftRadius;
        const half=Math.min(r.width,r.height)/2;
        const radius=Math.min(half,parseFloat(corner)*(corner.endsWith('%') ? half/50 : 1));
        layers.unshift({
            bounds:[r.left-box.left+r.width/2,r.top-box.top+r.height/2,r.width/2,r.height/2],
            paint:fill, radius, blur
        });
        return true;
    }

    if (element.hasAttribute('data-dialog')) {
        // The dimmer covers the image before the centered lens samples it.
        // A second modal also covers live content we cannot reconstruct.
        const dialog=element.parentElement.parentElement;
        const scrim=dialog.previousElementSibling;
        if (!scrim?.hasAttribute('data-neo-scrim') || element.neoAnchor?.closest('[aria-modal=true]')) return null;
        const style=getComputedStyle(scrim);
        const filter=style.backdropFilter || style.webkitBackdropFilter || 'none';
        const blur=filter==='none' ? 0 : Number(/^blur\(([\d.]+)px\)$/.exec(filter)?.[1]);
        if (!add(scrim.getBoundingClientRect(),style,style.backgroundColor,blur)) return null;
        // Edge panels sample the dimmer while it fades. Weight the tint and
        // blur variance by its current opacity, just as for partial coverage.
        if (dialog.hasAttribute('data-neo-edge')) {
            const opacity=Number(style.opacity);
            layers[0].paint[3]*=opacity;
            layers[0].blur*=Math.sqrt(opacity);
        }
        // Continue down the scope chain to composite an underlying Card
        // below the dimmer when the dialog was declared inside one.
    }

    // Portals are siblings in the DOM. Include each overlapping parent
    // menu above the Card. For deeper overlaps that reach its labels the
    // browser's live frost is safer than reconstructing an empty menu.
    for (let face=element.neoParentFace; face; face=face.neoParentFace) {
        const panel=face.parentElement;
        if (!panel?.isConnected) return null;
        const r=panel.getBoundingClientRect();
        if (r.right<=box.left || r.bottom<=box.top || r.left>=box.right || r.top>=box.bottom) continue;
        const row=panel.querySelector('[role=menuitem]');
        if (!row) return null;
        const bounds=row.getBoundingClientRect(), style=getComputedStyle(row);
        if (box.left<bounds.right-parseFloat(style.paddingRight) && box.right>bounds.left+parseFloat(style.paddingLeft)) return null;
        const surface=face.querySelector('.neo-glass-surface');
        if (!surface) return null;
        const paint=getComputedStyle(surface);
        const blur=parseFloat(paint.getPropertyValue(face.dataset.glassMode==='enhanced'
            ? '--neo-liquid-frost' : '--neo-liquid-fallback-frost'));
        if (!add(r,getComputedStyle(panel),paint.color,blur)) return null;
    }
    const owner=element.neoAnchor ?? element.parentElement;
    for (let node=owner?.parentElement; node && node!==scene; node=node.parentElement) {
        const css=getComputedStyle(node);
        // A Liquid Card paints through an inert sibling behind the content.
        // Supply its interior tint and blur to the shared picture shader, just
        // like a CSS panel. Never sample the card through its own lens.
        const card=node.dataset.neoCard==='Liquid' && node.querySelector(':scope > [data-neo-chrome=card]');
        if (card===owner) continue;
        const paint=card && getComputedStyle(card);
        const filter=css.backdropFilter || css.webkitBackdropFilter || 'none';
        const color=paint ? paint.color : css.backgroundColor;
        if (!card && css.backgroundImage==='none' && filter==='none' && color==='rgba(0, 0, 0, 0)') continue;
        const r=node.getBoundingClientRect();
        if (r.right<=box.left || r.bottom<=box.top || r.left>=box.right || r.top>=box.bottom) continue;

        // Unknown CSS paint must use the live browser backdrop, never reveal
        // the unfiltered scene through an opaque or unsupported intermediate.
        const blur=paint ? parseFloat(paint.getPropertyValue(card.firstElementChild?.dataset.glassMode==='enhanced'
            ? '--neo-liquid-frost' : '--neo-liquid-fallback-frost')) : filter==='none' ? 0 : Number(/^blur\(([\d.]+)px\)$/.exec(filter)?.[1]);
        if (!add(r,css,color,blur)) return null;
        if (card && card.firstElementChild?.dataset.glassMode==='enhanced') {
            const parent=instances.get(mounted.get(card.firstElementChild));
            if (parent?.tintGain) layers[0].tone=[parent.saturation/100,parent.tintGain];
        }
    }
    return layers;
}

// Extend a partial image into the surrounding page only when the page
// supplies a known solid color. Leave unknown paint to the live backdrop.
function surroundFor(scene) {
    for (let node=scene.parentElement; node; node=node.parentElement) {
        const style=getComputedStyle(node);
        if (style.backgroundImage!=='none') break;
        const color=readPaint(style.backgroundColor);
        if (!color) break;
        if (color[3]===0) continue;
        if (color[3]===1) return color;
        break;
    }
    return null;
}

// A scrolling face can extend past a local image while the scene clips
// every uncovered pixel. Keep the full lens bounds for its rim and UVs.
function sceneCoversFace(scene,element,box,at) {
    if (element.localName!=='neo-material-face' || element.neoAnchor || !scene.contains(element)) return false;
    const clip=scene.getBoundingClientRect(), css=getComputedStyle(scene);
    const clipsX=css.overflowX!=='visible', clipsY=css.overflowY!=='visible';
    return (box.left>=at.left || (clipsX && clip.left>=at.left)) &&
        (box.right<=at.right || (clipsX && clip.right<=at.right)) &&
        (box.top>=at.top || (clipsY && clip.top>=at.top)) &&
        (box.bottom<=at.bottom || (clipsY && clip.bottom<=at.bottom));
}

// A portal can extend beyond its trigger's scrollport. Keep the image rect
// intact for texture coordinates and clip only the area it can actually paint.
function visibleArtwork(image, at, box) {
    let {left,top,right,bottom}=at;
    for (let node=image.parentElement; node && node!==document.body; node=node.parentElement) {
        const css=getComputedStyle(node);
        const clipX=css.overflowX!=='visible', clipY=css.overflowY!=='visible';
        if (!clipX && !clipY) continue;
        const rect=node.getBoundingClientRect();
        if (clipX) {
            const x=rect.left+node.clientLeft;
            left=Math.max(left,x);
            right=Math.min(right,x+node.clientWidth);
        }
        if (clipY) {
            const y=rect.top+node.clientTop;
            top=Math.max(top,y);
            bottom=Math.min(bottom,y+node.clientHeight);
        }
        if (Math.max(left,box.left)>=Math.min(right,box.right) ||
            Math.max(top,box.top)>=Math.min(bottom,box.bottom)) return null;
    }
    // clientWidth/Height round to whole CSS pixels. A fractional scene
    // that exactly fits its clip still has a known page color beyond it.
    return left===at.left && at.right-right<=.5 && top===at.top && at.bottom-bottom<=.5
        ? at : {left,top,right,bottom};
}

function backdropFor(element, overlap=false, box=element.getBoundingClientRect(), localOnly=false) {
    for (const image of document.querySelectorAll('img[data-glass-backdrop]')) {
        // A local illustration moves with its controls. Fixed overlays still
        // need the live page (including text) behind them.
        const local=image.dataset.glassBackdrop==='local';
        if (localOnly && !local) continue;
        if (local && !image.parentElement.contains(element.neoAnchor ?? element)) continue;
        if (!image.complete || !image.naturalWidth) continue;
        const at=image.getBoundingClientRect();
        if (box.right<=at.left || box.left>=at.right || box.bottom<=at.top || box.top>=at.bottom) continue;
        const portal=element.hasAttribute('data-dialog') || element.hasAttribute('data-panel');
        const visible=portal ? visibleArtwork(image,at,box) : at;
        if (!visible) continue;
        const inside=box.left>=visible.left && box.right<=visible.right && box.top>=visible.top && box.bottom<=visible.bottom;
        if (!inside && !overlap) continue;
        const contained=inside || (local && !portal && sceneCoversFace(image.parentElement,element,box,at));
        const layers=(local || element.hasAttribute('data-dialog')) && element.localName==='neo-material-face'
            ? panelLayers(element,image.parentElement,box) : [];
        const live=!contained && (portal || element.parentElement?.dataset.neoChrome==='sidebar');
        // Beyond a scrollport the page may contain text or other surfaces.
        // Let the browser frost those pixels instead of synthesizing a fill.
        const surround=live && visible===at && surroundFor(image.parentElement);
        return layers && {image,at,visible,box,contained,local,layers,live,surround};
    }
    return null;
}
// A marked HTML region and its glass must be separate paint layers. Only
// select a source that covers the lens after ancestor overflow clipping.
function contentBehind(state) {
    const element=state.element, box=element.getBoundingClientRect();
    const scope=element.closest('[data-palette]') || document;
    for(const source of scope.querySelectorAll('[data-glass-content]')) {
        if(source.contains(element) || element.contains(source))continue;
        const at=source.getBoundingClientRect();
        if(at.width*at.height>maxLensArea || box.left<at.left || box.right>at.right ||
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
// Reuse the mask across fill, chroma and selection changes on the same face.
// The straight spans and mirrored corners follow material.css and picture.js.
function crystalMask(state,w,h,r,c) {
    const d=Math.min(3,devicePixelRatio||1);
    const key=[w,h,r,d,c.lip,c.power,c.bottom,c.reach,c.white,c.headroom].join(':');
    if (state.mask?.key===key) return state.mask.url;
    const cv=document.createElement('canvas');
    const W=cv.width=Math.round(w*d),H=cv.height=Math.round(h*d);
    const ctx=cv.getContext('2d'), image=ctx.createImageData(W,H);
    // CSS paints white over the result. Compensate for that final alpha
    // so neutral surfaces keep the original crystal brightness.
    const weight=g=>255*Math.min(1,c.headroom*(1-c.white)*g/(1-c.white*g));
    const stop=t=>t<.3?1-t*.4183:t<.67?.87451-(t-.3)*1.543:t<1?.302*(1-t)/.33:0;
    for(let j=0;j<Math.min(H/2,Math.ceil(Math.max(r,c.lip)*d));j++) {
        const y=r-(j+.5)/d;
        const limit=j<c.lip*d ? W/2 : r*d;
        for(let i=0;i<limit;i++) {
            const x=Math.max(0,r-(i+.5)/d),len=Math.hypot(x,y);
            const normal=x===0?1:y/Math.max(.01,len);
            const dist=x===0?(j+.5)/d:r-len;
            if(normal<=0)continue;
            const u=dist/(c.lip*normal*normal);
            if(dist<0 || u>1)continue;
            const lip=u<=.34 ? 1 : u<.69 ? 1-(u-.34)*2.095 : .26667*(1-u)/.31;
            const arc=stop(Math.acos(Math.min(1,normal))*180/Math.PI/c.reach);
            const glint=lip*arc*Math.min(1,Math.max(0,(dist-.5)*d+.5))*c.power;

            const t=j*W,b=(H-1-j)*W;
            image.data[4*(t+i)+3]=image.data[4*(t+W-i-1)+3]=weight(glint);
            image.data[4*(b+i)+3]=image.data[4*(b+W-i-1)+3]=weight(glint*c.bottom);
        }
    }
    ctx.putImageData(image,0,0);
    state.mask={key,url:cv.toDataURL()};
    return state.mask.url;
}

// Gate the adjustment per displaced pixel, fading from 75% to 95% mean
// brightness. Deepen the original hue and reserve some room for the white
// glint. The unmodified sample still feeds the highlight. See picture.js.
function paleBackdrop(graph,gain,shade,uniformShade) {
    if (!gain) return 'SourceGraphic';
    const diagonal=1+gain*(.72-.46/3), cross=-gain*.46/3, bias=-gain*.30;
    graph.append(
        svg('feColorMatrix',{in:'SourceGraphic',result:'pale',values:[
            diagonal,cross,cross,0,bias,
            cross,diagonal,cross,0,bias,
            cross,cross,diagonal,0,bias,
            5/3,5/3,5/3,0,-3.75
        ].join(' ')}),
        svg('feComposite',{in:'pale',in2:'SourceGraphic',operator:'over',result:'body'}));
    if (!shade) return 'body';
    // Modal actions retain the brightness gate but skip the chroma falloff.
    // Elsewhere, the positive parts of R-G, G-B and B-R sum to max(rgb)-min(rgb).
    if (!uniformShade) graph.append(svg('feColorMatrix',{in:'pale',result:'delta',values:
        '1 -1 0 0 0  0 1 -1 0 0  -1 0 1 0 0  0 0 0 1 0'}));
    const k=uniformShade ? 0 : -shade/.06;
    graph.append(
        svg('feColorMatrix',{in:uniformShade?'pale':'delta',result:'shade',values:
            '0 0 0 0 0  0 0 0 0 0  0 0 0 0 0 '+[k,k,k,shade,0].join(' ')}),
        svg('feComposite',{in:'shade',in2:'body',operator:'over',result:'shaded'}));
    return 'shaded';
}

// Anchor the shade to the white Card reference and follow the refracted
// sample as a scrim dims the glass. A fixed near-white target would make a
// resting field brighter than its Dialog. Keep in sync with picture.js.
function fieldBody(graph, body, tone, strength, uniformShade) {
    const gain=.83, bias=tone-gain*.97;
    // In a modal, apply the same brightness response for every hue.
    graph.append(svg('feColorMatrix',{in:'SourceGraphic',result:'field',values:[
        gain,0,0,0,bias, 0,gain,0,0,bias, 0,0,gain,0,bias, 7*.2126,7*.7152,7*.0722,0,-5.2
    ].join(' ')}));
    if (!uniformShade) graph.append(
        // Measure the adaptive body before the glass tint dilutes its color.
        // Full correction through 2% chroma, none at the button cutoff of 6%.
        svg('feColorMatrix',{in:body,result:'spread',values:
            '1 -1 0 0 0  0 1 -1 0 0  -1 0 1 0 0  0 0 0 1 0'}),
        svg('feColorMatrix',{in:'spread',result:'neutral',values:
            '0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -25 -25 -25 0 1.5'}),
        svg('feComposite',{in:'field',in2:'neutral',operator:'in',result:'paleField'}));
    const fill=uniformShade?'field':'paleField';
    if (strength<1) {
        const opacity=svg('feComponentTransfer',{in:fill,result:fill});
        opacity.append(svg('feFuncA',{type:'linear',slope:strength}));
        graph.append(opacity);
    }
    graph.append(svg('feComposite',{in:fill,in2:'tinted',operator:'over',result:'tinted'}));
}

function adaptiveBand(graph,w,h,state) {
    const body=paleBackdrop(graph,state.tintGain,state.shade,state.uniformShade);
    if (!state.crystal) return;
    const c=state.crystal;
    const {headroom:m,gain:k,paint}=c;
    const color=paint.slice(0,3), tint=paint[3];
    const matrix=(input,name,coeff,bias)=>svg('feColorMatrix',{in:input,type:'matrix',result:name,
        values:[...color.flatMap((v,i)=>[...color.map((_,j)=>coeff(i,j)),0,bias(v)]),0,0,0,1,0].join(' ')});
    // Preserve the weighted brightness of the specular return. Allow extra
    // room in the dominant channel before clipping to the display gamut.
    const weights=c.dark?[.16,.715,.125]:[1/3,1/3,1/3];
    graph.append(matrix(body,'tinted',(i,j)=>i===j?1-tint:0,v=>v*tint));
    if (state.fieldMix) fieldBody(graph,body,state.fieldTone,state.fieldMix,state.uniformShade);
    graph.append(
        matrix('SourceGraphic','shine',(i,j)=>(((i===j?1:0)-weights[j])*k+(i===j?(m-1)*(1-tint):0))/m,
            v=>((c.dark?1:1.055)+(m-1)*v*tint)/m),
        svg('feImage',{href:crystalMask(state,w,h,state.radius,c),x:0,y:0,width:w,height:h,preserveAspectRatio:'none',result:'shineMask'}),
        svg('feComposite',{in:'shine',in2:'shineMask',operator:'in',result:'lit'}),
        svg('feComposite',{in:'lit',in2:'tinted',operator:'over'}));
}

function clipSurface(state,shape) {
    state.surface.style.clipPath=shape?`path('${shape}')`:`inset(0 round ${state.rounding})`;
    state.surface.style.borderRadius=state.inspector?'0':state.rounding;
}

function makeOptics(state,w,h,size,cardKey) {
    const exponent=2+2*state.squircle, id=`neo-glass-lens-${state.id}-${++state.revision}`;
    const optics=cardKey ? null : svg('svg',{viewBox:`0 0 ${w} ${h}`,width:'100%',height:'100%','aria-hidden':true,class:'neo-glass-optics'});
    const defs=svg('defs');
    const graph=svg('filter',{id,x:-w/2,y:-h/2,width:2*w,height:2*h,filterUnits:'userSpaceOnUse','color-interpolation-filters':'sRGB'});
    const fit = (cols,rows) => maps(w,h,state.depth,exponent,state.radius,state.edgeContrast,cols,rows);
    // The packed cache can serve repeated button sizes without fitting another field.
    const fields=state.packed ? fit : fit();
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
    // Separate native filter references give each fan-out a resolved input.
    // Reuse the original map URL so bend, dispersion and edge contrast stay aligned.
    let finish='', bandMap=null;
    const mapName=state.packed?'xy':'raw-X-0';
    if (state.finishKey && state.useNative) {
        const stage=name=>svg('filter',{id:id+'-'+name,x:0,y:0,width:w,height:h,
            filterUnits:'userSpaceOnUse','color-interpolation-filters':'sRGB'});
        if (state.edgeContrast) {
            const tone=stage('tone');
            bandMap=graph.querySelector('[data-map]').cloneNode();
            bandMap.removeAttribute('data-map');
            tone.append(bandMap);
            contrastBand(tone,'SourceGraphic',mapName,state.edgeContrast);
            defs.append(tone);
            finish=' url("#'+tone.id+'")';
        }
        const light=stage('light');
        adaptiveBand(light,w,h,state);
        defs.append(light);
        finish+=' url("#'+light.id+'")';
    } else {
        contrastBand(graph,'saturated',mapName,state.edgeContrast);
    }
    if(!state.renderer)graph.append(svg('feGaussianBlur',{in:'saturated',stdDeviation:0,'data-frost':''}));
    defs.append(graph); optics?.append(defs);
    removeOptics(state);
    const shape=state.inspector ? outline(w,h,exponent) : null;
    let group,picture,rim;
    // Native card rims are CSS. Only artwork and inspector surfaces need
    // the in-face SVG and its filtered image or stroke.
    if (!cardKey) {
        group=svg('g',{filter:`url(#${id})`});
        picture=svg('image',{preserveAspectRatio:'none'});
        group.append(picture); optics.append(group);
        rim=svg(state.inspector?'path':'rect',{...(shape?{d:shape}:{x:1,y:1,width:w-2,height:h-2,rx:state.control ? Math.max(0,state.radius-1) : (h-2)/2}),fill:'none',stroke:'white','stroke-width':2,'stroke-opacity':.6,'data-rim':''});
        optics.append(rim);
        state.surface.append(optics);
    }
    if(state.useNative) {
        const registry=svg('svg',{width:0,height:0,'aria-hidden':true});
        registry.style.cssText='position:absolute;pointer-events:none';registry.append(defs);document.body.append(registry);
        state.registry=registry;
        if(group) group.style.display='none';
    }
    Object.assign(state,{finish,bandMap,finishFit:state.finishKey,optics,filter:graph,group,picture,rim,fields,mapTuning:"",size});
    clipSurface(state,shape);
}
function paint(state, geometry) {
    const {element}=state;
    const active=!state.control && element.querySelector('[aria-current="location"]');
    if (active) {
        const left=`${active.offsetLeft}px`,width=`${active.offsetWidth}px`;
        if(element.style.getPropertyValue('--active-left')!==left)element.style.setProperty('--active-left',left);
        if(element.style.getPropertyValue('--active-width')!==width)element.style.setProperty('--active-width',width);
    }
    render(state, geometry);
    state.overlay?.refreshLayout();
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
        if (state.adaptivePalette && event?.type !== 'scroll' && state.visible !== false) {
            state.task.wake();
            continue;
        }
        if (state.control && (state.useNative || !hasArtwork)) continue;
        if (state.refract && !state.inspector && state.visible !== false) state.task.wake();
    }
}

function lensBounds(state) {
    const {element,dialog}=state;
    const box=(element.hasAttribute('data-panel') ? element.parentElement : element).getBoundingClientRect();
    if (!dialog) return box;
    // Centered zoom leaves the midpoint fixed. Fit the final, unscaled crop
    // once and let the compositor carry it through the animation. Edge slides
    // keep tracking their live position instead.
    const layout=getComputedStyle(element);
    const w=parseFloat(layout.width), h=parseFloat(layout.height);
    if (!(w>0 && h>0)) return box;
    return new DOMRect(box.left+(box.width-w)/2,box.top+(box.height-h)/2,w,h);
}

function sourceFor(state,box) {
    if (!state.refract || (state.renderer && state.useNative) ||
        state.transparency.matches || state.contrast.matches || state.forced.matches) return null;
    if (state.scene && !state.webglFailed) {
        try {
            // A bounded scene can defer to normal picture discovery outside
            // its own region. Explicit null still requests CSS frost.
            const sample=state.scene.sample(box);
            if (sample!==undefined) return sample;
        }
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
    const box=geometry?.box ?? lensBounds(state);
    const artwork=geometry ? geometry.source : sourceFor(state,box);
    if (state.adaptivePalette && !solid) {
        // Native SVG and CSS skip the picture renderer, but use the same local
        // illustration for contrast. Fixed scrolling scenery is never sampled.
        const local = artwork?.local ? artwork : hasArtwork && backdropFor(element,false,box,true);
        const boost=needsContrast(element, local, state.adaptivePalette);
        if (element.hasAttribute('data-contrast-boost')!==boost) state.paintDirty=true;
        element.toggleAttribute('data-contrast-boost', boost);
    } else if (state.control) element.removeAttribute('data-contrast-boost');
    state.localBackdrop=artwork?.local || (state.renderer && state.useNative);
    if(!artwork && !state.scene && !state.inspector && !state.useNative && state.refract && !solid && !document.hidden){
        const marked=state.features?.createContentRefraction && contentBehind(state);
        if(marked){
            if(state.pictureLens)state.pictureLens.canvas.hidden=true;
            renderCompound(state,solid,marked);return;
        }
    }
    if(state.contentLens){releaseContent(state);removeOptics(state);}
    const source=artwork && (artwork.contained || !state.webglFailed) ? artwork : null;
    if(state.pictureLens && state.pictureLens.canvas.hidden !== !source)state.pictureLens.canvas.hidden=!source;
    // The native filter lives inside the transformed face. Fit once in
    // layout pixels and let CSS carry the map through lift and stretch.
    // WebGL still needs the live screen crop to sample the correct pixels.
    const localMap=state.renderer && state.useNative && (state.selection || state.inDialog);
    const w=localMap ? surface.offsetWidth : Math.round(box.width);
    const h=localMap ? surface.offsetHeight : Math.round(box.height);
    if (state.renderer) {
        state.radius=state.panel ? Math.min(19,w/2,h/2) : h/2;
        if (state.control) {
            // Respect the actual theme radius, including icon-only and square controls.
            const corner=geometry?.corner ?? getComputedStyle(element.hasAttribute("data-panel") ? element.parentElement : element).borderTopLeftRadius;
            const px=parseFloat(corner)*(corner.endsWith('%') ? Math.min(w,h)/100 : 1);
            state.radius=Math.min(px || 0,w/2,h/2);
            state.rounding=state.radius+'px';
            // Reuse the optical fit for CSS corners, including CSS-only fallback.
            // A new scroll crop with unchanged geometry needs no style write.
            if (element.localName==='neo-material-face' && state.rimRadius!==state.radius) {
                state.rimRadius=state.radius;
                element.style.setProperty('--neo-rim-radius',state.rounding);
            }
        }
        const extent=state.control ? Math.min(w,h)/2 : state.radius;
        state.depth=2*Math.min(extent*.58,state.rimWidth)/Math.max(1,h);
    }
    // Native backdrops follow browser scrolling. Other engines retain the
    // small artwork SVG fallback; neither path invokes .NET while scrolling.
    // Shallow bars and tall rails can fit the same pixel budget as other lenses.
    const chrome=element.parentElement?.dataset.neoChrome;
    const maxWidth=chrome==='appbar' ? 1920 : 800;
    const maxHeight=chrome==='sidebar' || element.parentElement?.parentElement?.hasAttribute('data-neo-sidebar')
        ? 1200 : state.panel ? 640 : 260;
    const oversized=w>maxWidth || h>maxHeight || w*h>maxLensArea;
    // Start tracking before the first overlap. Reuse the scroll task and
    // picture texture, and release the animation as soon as the slide ends.
    if (state.slide) {
        if (state.slide.playState==='running' && !solid && !oversized && state.refract &&
            !state.useNative && !state.webglFailed && !element.parentElement.parentElement.hasAttribute('data-neo-resizing'))
            state.task.wake();
        else state.slide=null;
    }
    if (!state.refract || solid || (!source && !state.useNative) || w<1 || h<1 || oversized) {
        if(!state.refract || solid || oversized || state.inspector)removePicture(state);
        removeOptics(state);
        status(state,solid?'solid':'frost',solid?'Solid surface · accessibility preference':state.enhanced?'CSS frost · move over the artwork to see the lens':'CSS frost · refraction off');
        return;
    }
    if (state.control && (state.paintDirty || state.finishKey || state.adaptiveRim || state.tintContrast))
        fitMaterial(state,state.useNative || !!source?.contained || !!source?.live,geometry?.color);
    // Both inspection and fixed navigation sample still artwork with the same
    // GPU shader. Retain its texture while temporarily outside the artwork.
    if(source && !state.webglFailed) {
        // A scrolling bar can cross image and HTML sources on the same
        // surface. Keep its output canvas and exchange only the texture.
        const bar=chrome==='appbar';
        if (state.pictureSource!==source.image) {
            if (!bar) removePicture(state);
            state.pictureSource=source.image;
        }
        state.pictureLens ||= createPictureLens(surface,source.image,state.changed,chrome==='card',bar);
        if(state.pictureLens?.draw(state,source)) {
            if(state.optics || state.registry)removeOptics(state);
            const shapeKey=`${w}:${h}:${state.squircle}`;
            if(state.pictureShapeKey!==shapeKey){state.pictureShapeKey=shapeKey;state.pictureClip=`path('${outline(w,h,2+2*state.squircle)}')`;}
            styleValue(surface,'clipPath',state.inspector?state.pictureClip:`inset(0 round ${state.rounding})`);
            styleValue(surface,'borderRadius',state.inspector?'0':state.rounding);
            const {at,box,live=false}=source,canvas=state.pictureLens.canvas;
            if(canvas.hidden)canvas.hidden=false;
            if (live) {
                // Blur the composited page once behind the lens. The shader
                // handles the picture boundary in refracted coordinates.
                styleValue(canvas,'clipPath','none');
                setBackdrop(state,`blur(${state.lensBlur}px) saturate(${state.saturation}%)`);
            } else {
                const top=Math.max(0,at.top-box.top),right=Math.max(0,box.right-at.right),bottom=Math.max(0,box.bottom-at.bottom),left=Math.max(0,at.left-box.left);
                styleValue(canvas,'clipPath',`inset(${top}px ${right}px ${bottom}px ${left}px)`);
                setBackdrop(state,source.contained?'none':'blur(var(--glass-frost-blur,14px)) saturate(var(--glass-saturation,120%))');
            }
            attribute(element,'data-glass-renderer','webgl-picture');
            status(state,'enhanced',live?'WebGL refraction over live frost':source.contained?'WebGL picture lens · Glisse optics':'WebGL artwork + CSS frost outside the picture',!!state.crystal,live);return;
        }
        state.webglFailed=true;removePicture(state);
    }
    // The artwork-only SVG fallback cannot composite the intervening layers.
    if(source?.layers?.length && !state.useNative) {
        removeOptics(state);status(state,'frost','CSS frost · layered backdrop');return;
    }
    if(source && (source.rasterKey || !source.contained) && !state.useNative) {
        removeOptics(state);status(state,'frost','CSS frost · outside the artwork');return;
    }
    try {
        const size=`${w}:${h}:${state.depth}:${state.squircle}:${state.packed}:${state.edgeContrast}:${state.radius}`;
        const tuning=[state.bend,state.zoom,state.dispersion,state.lensBlur,state.saturation].join(':');
        const cardKey=chrome==='card' && state.useNative && state.packed &&
            element.parentElement.parentElement?.dataset.neoCard==='Liquid' &&
            [size,tuning,state.finishKey,devicePixelRatio].join('|');
        const entry=cardKey && cardFilters.get(cardKey);
        if (entry) {
            if (state.cardFilter!==entry) {
                removeOptics(state);
                state.cardFilter=entry;
                state.registry=entry.registry;
                entry.refs++;
                clipSurface(state);
            }
        } else if (cardKey || state.cardFilter || state.finishFit!==state.finishKey || state.size!==size) {
            // Never edit a shared graph when just one card changes treatment.
            makeOptics(state,w,h,size,cardKey);
        }
        if (!entry && state.tuning!==tuning) {
            const mapTuning=[state.bend,state.zoom,state.dispersion].join(':');
            if(state.mapTuning!==mapTuning) {
                if (state.packed) {
                    const cardRim = chrome==='card' ? Math.max(state.radius,state.depth*h/2) : 0;
                    const map = packedMap(state.size+':'+mapTuning,state.fields,w,h,state.bend,state.zoom,cardRim);
                    attribute(state.filter.querySelector('[data-map]'),'href',map.url);
                    attribute(state.filter.querySelector('feDisplacementMap'),'scale',map.scale);
                    if (cardKey) {
                        // Retain the full displacement and Gaussian sampling margin.
                        const pad=Math.ceil(Math.abs(map.scale)/2+3*state.lensBlur)+2;
                        const x=Math.min(w/2,pad), y=Math.min(h/2,pad);
                        for (const [name,value] of Object.entries({x:-x,y:-y,width:w+2*x,height:h+2*y}))
                            attribute(state.filter,name,value);
                    }
                } else {
                    const pictures=rasterMaps(state.fields,w,h,state.bend,state.zoom,state.dispersion);
                    state.filter.querySelectorAll('[data-map]').forEach((node,k)=>attribute(node,'href',pictures[k]));
                }
                if (state.bandMap) attribute(state.bandMap,'href',state.filter.querySelector('[data-map]').getAttribute('href'));
                state.mapTuning=mapTuning;
            }
            state.filter.querySelector('[data-saturation]').setAttribute('values',state.saturation/100);
            state.filter.querySelector('[data-frost]').setAttribute('stdDeviation',state.lensBlur);
            const id=`neo-glass-lens-${state.id}-${++state.revision}`;
            state.filter.id=id; state.group?.setAttribute('filter',`url(#${id})`);
            state.tuning=tuning;
        }
        if(state.useNative) {
            const css=entry ? entry.css : `url("#${state.filter.id}")`+state.finish;
            if (cardKey && !entry) {
                state.cardFilter={key:cardKey,registry:state.registry,css,refs:1};
                cardFilters.set(cardKey,state.cardFilter);
            }
            setBackdrop(state,css);
            attribute(element,'data-glass-renderer','native-svg-backdrop');
            if (!cardKey) attribute(state.rim,'stroke-opacity',Math.min(1,rimLight(element)));
            status(state,'enhanced','Native SVG backdrop · browser-synchronised scrolling',!!state.crystal);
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
    const {createContentRefraction, drawsLens, createDrawnLens} = state.features;
    const paused=state.compoundVisible===false || document.hidden;
    if(paused && state.enhanced && !solid){
        releaseContent(state);
        attribute(state.element,'data-glass-renderer','paused');
        status(state,'enhanced','Compound lens · paused outside view');
        return;
    }
    if(!state.enhanced||solid||!source||source.offsetWidth*source.offsetHeight>maxLensArea){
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
        const geometry=shape?{d:shape}:{x:1,y:1,width:w-2,height:h-2,rx:state.control ? Math.max(0,state.radius-1) : (h-2)/2};
        state.rim=svg(shape?'path':'rect',{...geometry,fill:'none',stroke:'white','stroke-width':2,'data-rim':''});
        state.optics.append(state.rim);state.surface.append(state.optics);state.size=key;
        state.surface.style.clipPath=shape?`path('${shape}')`:'inset(0 round 999px)';
        state.surface.style.borderRadius=shape?'0':'999px';
    }
    attribute(state.rim,'stroke-opacity',(parseFloat(getComputedStyle(state.element).getPropertyValue('--glass-rim'))||0)/100);
    attribute(state.element,'data-glass-renderer',state.drawnContent?'webgl-content':'svg-content');
    status(state,'enhanced',state.drawnContent?'WebGL content lens · text and images':'SVG compound lens · live text, image and CSS layers');
}
export function mount(element, options={}, features) {
    if (mounted.has(element)) cleanup(mounted.get(element));
    const id=++nextId;
    const state={id,element,features,control:!!options.control,surface:element.querySelector('.neo-glass-surface'),size:'',tuning:'',revision:0,
        transparency:matchMedia('(prefers-reduced-transparency: reduce)'),contrast:matchMedia('(prefers-contrast: more)'),forced:matchMedia('(forced-colors: active)')};
    if (!state.surface) throw new Error('Glass surface missing');
    state.inDialog=state.control && !!element.closest('[data-neo-dialog=Liquid].neo-dialog-motion');
    if (state.inDialog && element.hasAttribute('data-dialog'))
        state.dialog=element.parentElement.parentElement;
    // Opening a floating panel already required layout for positioning and
    // focus. Read its box, corner and tint together before any face writes.
    // Native backdrop filters need no external source for this first paint.
    const panelGeometry = options.panel && element.hasAttribute('data-panel') &&
        options.renderer === 'auto' && nativeBackdrop() ? {
            box: lensBounds(state), corner: getComputedStyle(element.parentElement).borderTopLeftRadius,
            color: getComputedStyle(state.surface).color, source: null
        } : null;
    appearance(state,options);instances.set(id,state);mounted.set(element,id);
    if (options.interactive) state.releasePress = mountButtonPress(element.closest('button'), element);
    state.changed=()=>paint(state);
    state.task=createFrameTask(()=>{
        if (!element.isConnected || document.hidden) return;
        if (state.layoutDirty || state.inspector) {
            state.layoutDirty=false;
            return () => paint(state);
        }
        const box=lensBounds(state);
        const source=sourceFor(state,box);
        return () => render(state,{box,source});
    });
    if(features && !state.inspector && !state.selection && !options.surfaceOnly) {
        const {createSelectionOverlay, createSelection, bindSurface} = features;
        state.overlay=createSelectionOverlay(element,state.surface,bindSurface);
        state.selectionController=createSelection(element,state.overlay.paint,state.overlay.refreshLayout);
    }
    state.visibility=()=>paint(state);document.addEventListener('visibilitychange',state.visibility);
    // A changed label can move its siblings without changing their sizes.
    state.resize=new ResizeObserver(()=>{
        if (state.panel && element.parentElement?.parentElement?.hasAttribute('data-neo-resizing')) return;
        if (!state.selectionController && state.localBackdrop && !(state.control && state.useNative)) invalidateScene();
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
    if (!state.control) {
        state.theme=new MutationObserver(state.scroll);
        state.theme.observe(element.closest('[data-palette]') || document.documentElement,{attributes:true,attributeFilter:['data-palette','class']});
    }

    window.addEventListener('resize',state.scroll,{passive:true});
    for (const media of [state.transparency,state.contrast,state.forced]) media.addEventListener('change',state.changed);
    if (!detachObserver) {
        window.addEventListener('scroll',invalidateScene,{passive:true,capture:true});
        document.addEventListener('load',pictureLoaded,true);
        const sources=new ResizeObserver(invalidateScene);
        const observed=new Set();
        const refresh=()=>{
            const images=new Set(document.querySelectorAll('img[data-glass-backdrop]'));
            hasArtwork=images.size>0;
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
    // A CSS translation does not resize the lens. Native SVG travels with
    // the panel, but a picture lens needs the live screen crop during entry.
    if (!state.useNative && state.refract && hasArtwork && element.hasAttribute('data-dialog')) {
        const panel=element.closest('[data-neo-edge]');
        state.slide=panel?.getAnimations().find(a=>a.animationName==='neo-edge-enter');
    }
    paint(state, panelGeometry);return id;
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
    state.overlay?.destroy();
    releaseContent(state);
    state.task.destroy();document.removeEventListener('visibilitychange',state.visibility);
    state.intersection?.disconnect();state.resize.disconnect();state.theme?.disconnect();
    if(state.down) {
        for(const [name,handler]of [['pointerdown',state.down],['pointermove',state.move],['pointerup',state.up],['pointercancel',state.up],['lostpointercapture',state.up],['keydown',state.key]])state.element.removeEventListener(name,handler);
        if(state.grab && state.element.hasPointerCapture(state.grab.id))state.element.releasePointerCapture(state.grab.id);
        state.element.style.removeProperty('translate');delete state.element.dataset.dragging;
    }
    window.removeEventListener('resize',state.scroll);
    for(const media of [state.transparency,state.contrast,state.forced])media.removeEventListener('change',state.changed);
    removePicture(state);removeOptics(state);
    state.element.style.removeProperty('--active-left');state.element.style.removeProperty('--active-width');
    if (state.element.localName==='neo-material-face') {
        state.element.removeAttribute('data-rim-taper');
        state.element.removeAttribute('data-chroma');
        state.element.removeAttribute('data-live-backdrop');
        state.element.style.removeProperty('--neo-rim-radius');
    }
    state.element.removeAttribute('data-contrast-boost');
    state.element.dataset.glassMode='frost';delete state.element.dataset.glassReady;
    mounted.delete(state.element);
    instances.delete(id);if(!instances.size){detachObserver?.disconnect();detachObserver=null;}
}
