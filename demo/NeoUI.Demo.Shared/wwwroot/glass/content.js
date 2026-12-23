import {createLens,releaseUnusedLensCaches} from './upstream/lens.js';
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
