import {selectionItems} from './selection.js';
import {boxUnits,createLens,releaseUnusedLensCaches} from './upstream/lens.js';
// Browser-only adapter around Glisse's SVG DOM-content engine. No raster DOM
// screenshot: the browser paints text, SVG icons and CSS layers into the filter.
export function createContentRefraction(glass,content,{makeLens=createLens}={}) {
    const options={strength:.2,dispersion:4,depth:4,dome:0,splay:1,ink:false,blur:0,lightLifts:true,paintsLight:true};
    const lens=makeLens(glass,content,options);
    let fitted='',active=false,gone=false;
    let lastExponent,lastShine;
    return {
        update(amount,settings={}) {
            if(gone)return;
            if(amount<=.01){if(active){lens.setActive(false);active=false;}return;}
            const next={strength:.2*(settings.bend??1.7)/1.7,dispersion:4*(settings.dispersion??1.4)/1.4,depth:Math.max(1,8*(settings.depth??.55)),blur:settings.lensBlur??0};
            Object.assign(options,next);
            if(makeLens!==createLens)options.saturation=(settings.saturation??100)/100;
            const exponent=2+2*(settings.squircle??0);
            const shine=glass.closest('[data-palette]')?.dataset.palette==='dark'?'1':'-1';
            if(exponent!==lastExponent){
                glass.style.setProperty('--neoui-lens-exponent',String(exponent));lastExponent=exponent;
            }
            if(shine!==lastShine){glass.style.setProperty('--lg-lens-shine',shine);lastShine=shine;}
            const width=glass.offsetWidth;
            const key=[width,glass.offsetHeight,...Object.values(next),options.saturation,exponent,shine].join(':');
            if(!active){
                lens.update(amount);lens.setActive(true);active=true;fitted=key;
            } else if(key!==fitted){
                lens.refit(amount);fitted=key;
            } else lens.update(amount);
        },
        destroy(){if(gone)return;gone=true;lens.destroy();glass.style.removeProperty('--neoui-lens-exponent');glass.style.removeProperty('--lg-lens-shine');releaseUnusedLensCaches();}
    };
}
let nextSelection=0;
// The selection uses one two-channel displacement map for the entire drag.
// Ink and the painted WebGL bar share coordinates, with no canvas readback.
function selectionFilter() {
    function svg(name,attributes) {
        const node=document.createElementNS('http://www.w3.org/2000/svg',name);
        for(const [k,v] of Object.entries(attributes))node.setAttribute(k,v);
        return node;
    }
    const box=boxUnits(), units=box?'objectBoundingBox':'userSpaceOnUse';
    const root=svg('svg',{width:0,height:0,'aria-hidden':true});
    root.style.cssText='position:absolute;pointer-events:none';
    const id='neo-selection-'+(++nextSelection);
    const filter=svg('filter',{id,filterUnits:'objectBoundingBox',primitiveUnits:units,
        x:0,y:0,width:1,height:1,'color-interpolation-filters':'sRGB'});
    const image=svg('feImage',{preserveAspectRatio:'none',result:'lens'});
    const displacement=svg('feDisplacementMap',{in:'SourceGraphic',in2:'field',xChannelSelector:'R',yChannelSelector:'G'});
    filter.append(image,svg('feFlood',{'flood-color':'rgb(128,128,128)',result:'neutral'}),
        svg('feComposite',{in:'lens',in2:'neutral',operator:'over',result:'field'}),displacement);
    root.append(filter);
    document.body.append(root);
    let last,scale;
    return {
        box, url:`url("#${id}")`,
        place(map,amount,{x,y,w,h,barWidth,barHeight}) {
            if(map!==last){image.setAttribute('href',map.url);last=map;}
            const sx=box?barWidth:1,sy=box?barHeight:1;
            image.setAttribute('x',x/sx);image.setAttribute('y',y/sy);
            image.setAttribute('width',w/sx);image.setAttribute('height',h/sy);
            const reach=amount*map.scale;
            if(reach!==scale){displacement.setAttribute('scale',reach);scale=reach;}
        },
        destroy(){root.remove();}
    };
}
export function createLabelRefraction(bar,surface,makeMap) {
    const overlay=document.createElement('span');overlay.className='neo-glass-label-overlay';overlay.setAttribute('aria-hidden','true');overlay.setAttribute('inert','');
    // Clip independently of SVG filter placement. Even a delayed or offset
    // filter frame can only replace ink inside the current stretched face.
    const plain=overlay.cloneNode(false);
    let filter, map, fit;
    function clipInk({x,y,w,h,rx,barWidth:width,barHeight:height}) {
        const ry=h/2;
        const pill=`M${x+rx} ${y}H${x+w-rx}a${rx} ${ry} 0 0 1 0 ${h}H${x+rx}a${rx} ${ry} 0 0 1 0 ${-h}Z`;
        overlay.style.clipPath=`path("${pill}")`;
        plain.style.clipPath=`path(evenodd,"M0 0H${width}V${height}H0Z${pill}")`;
    }
    let layout='',gone=false;
    const sync=()=>{
        const tabs=selectionItems(bar),box=bar.getBoundingClientRect();
        const scale=box.width/(parseFloat(getComputedStyle(bar).width)||bar.offsetWidth)||1;
        const records=tabs.map(tab=>{const style=getComputedStyle(tab),r=tab.getBoundingClientRect(),geometry=[(r.left-box.left)/scale,(r.top-box.top)/scale,r.width/scale,r.height/scale].map(n=>Number(n.toFixed(3)));return {tab,style,geometry,key:[...geometry,tab.innerHTML,style.font,style.color,style.gap,style.padding].join('|')};});
        const key=records.map(r=>r.key).join(';');if(layout===key)return;layout=key;overlay.replaceChildren();plain.replaceChildren();
        for(const {tab,style,geometry:[left,top,width,height]}of records){
            const copy=document.createElement('span');copy.className='neo-glass-label-copy';
            copy.style.cssText=`left:${left}px;top:${top}px;width:${width}px;height:${height}px;font:${style.font};color:${style.color};gap:${style.gap};padding:${style.padding};flex-direction:${style.flexDirection}`;
            for(const child of tab.children)if(child.matches('.neo-glass-icon,.neo-glass-label')){const clone=child.cloneNode(true);clone.removeAttribute('id');clone.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));copy.append(clone);}
            overlay.append(copy);plain.append(copy.cloneNode(true));
        }
    };
    function deactivate() {
        if(!overlay.isConnected && !bar.hasAttribute('data-label-lensing'))return;
        surface.style.removeProperty('filter');
        delete bar.dataset.labelLensing;
        overlay.remove();plain.remove();
        fit=null;
    }
    return {
        refreshLayout(){if(overlay.isConnected)sync();},
        update(amount,settings,pose,native){
            if(gone)return;
            if(amount<=.01 || !settings.refract){deactivate();return;}
            if(!overlay.isConnected){sync();bar.append(plain,overlay);}
            filter ??= selectionFilter();
            // Keep the fitted shape throughout the lift, including across
            // unequal labels. Only the filter's placement moves every frame.
            const key=[pose.barWidth,pose.barHeight,settings.bend,settings.depth,settings.zoom].join(':');
            if(key!==fit){map=makeMap(pose,settings,filter.box);fit=key;}
            filter.place(map,amount,pose);
            clipInk(pose);
            if(overlay.style.filter!==filter.url)overlay.style.filter=filter.url;
            const barFilter=native?'':filter.url;
            if(surface.style.filter!==barFilter)surface.style.filter=barFilter;
            if(!bar.hasAttribute('data-label-lensing'))bar.dataset.labelLensing='true';
        },
        destroy(){if(gone)return;gone=true;deactivate();filter?.destroy();}
    };
}
