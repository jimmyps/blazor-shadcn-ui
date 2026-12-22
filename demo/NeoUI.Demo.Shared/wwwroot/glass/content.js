import {selectionItems} from './selection.js';
import {createLens,releaseUnusedLensCaches} from './upstream/lens.js';
// Browser-only adapter around Glisse's SVG DOM-content engine. No raster DOM
// screenshot: the browser paints text, SVG icons and CSS layers into the filter.
export function createContentRefraction(glass,content,{ink=false,makeLens=createLens}={}) {
    const options={strength:.2,dispersion:4,depth:4,dome:0,splay:1,ink,blur:0,lightLifts:true,paintsLight:true};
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
            // The spring changes tab width every frame. The SVG placement already
            // scales the fitted map to the live box; fit again on the next lift.
            const width=ink?0:glass.offsetWidth;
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
export function createLabelRefraction(bar,glass) {
    const overlay=document.createElement('span');overlay.className='neo-glass-label-overlay';overlay.setAttribute('aria-hidden','true');overlay.setAttribute('inert','');
    const optical=createContentRefraction(glass,overlay,{ink:true});
    let layout='',gone=false;
    const sync=()=>{
        const tabs=selectionItems(bar),box=bar.getBoundingClientRect();
        const scale=box.width/(parseFloat(getComputedStyle(bar).width)||bar.offsetWidth)||1;
        const records=tabs.map(tab=>{const style=getComputedStyle(tab),r=tab.getBoundingClientRect(),geometry=[(r.left-box.left)/scale,(r.top-box.top)/scale,r.width/scale,r.height/scale].map(n=>Number(n.toFixed(3)));return {tab,style,geometry,key:[...geometry,tab.innerHTML,style.font,style.color,style.gap,style.padding].join('|')};});
        const key=records.map(r=>r.key).join(';');if(layout===key)return;layout=key;overlay.replaceChildren();
        for(const {tab,style,geometry:[left,top,width,height]}of records){
            const copy=document.createElement('span');copy.className='neo-glass-label-copy';
            copy.style.cssText=`left:${left+16}px;top:${top+16}px;width:${width}px;height:${height}px;font:${style.font};color:${style.color};gap:${style.gap};padding:${style.padding};flex-direction:${style.flexDirection}`;
            for(const child of tab.children)if(child.matches('.neo-glass-icon,.neo-glass-label')){const clone=child.cloneNode(true);clone.removeAttribute('id');clone.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));copy.append(clone);}
            overlay.append(copy);
        }
    };
    return {
        refreshLayout(){if(overlay.isConnected)sync();},
        update(amount,settings){
            if(gone)return;
            if(amount>.01){
                if(!overlay.isConnected){sync();bar.append(overlay);}
                optical.update(amount,settings);
                if(!bar.hasAttribute('data-label-lensing'))bar.dataset.labelLensing='true';
            }
            else {optical.update(0,settings);delete bar.dataset.labelLensing;overlay.remove();}
        },
        destroy(){if(gone)return;gone=true;optical.destroy();overlay.remove();delete bar.dataset.labelLensing;}
    };
}
