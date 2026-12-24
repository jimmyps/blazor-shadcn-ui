import {createSelection, selectionItems} from './selection.js';
import {createGlassLens} from './glass-lens.js';
import {labelMap} from './packed.js';
function createLabelRefraction(bar, layer) {
    const overlay=document.createElement('span');overlay.className='neo-glass-label-overlay';overlay.setAttribute('aria-hidden','true');overlay.setAttribute('inert','');
    const plain=overlay.cloneNode(false);
    // The clip stays in bar coordinates. Only the inner strip is magnified,
    // around the moving lens center and the same midline as the resting row.
    const zoomed=document.createElement('span');
    zoomed.className='neo-glass-label-zoom';
    overlay.append(zoomed);
    const inkLens=createGlassLens(zoomed);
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
        const records=tabs.map(tab=>{
            const style=getComputedStyle(tab), r=tab.getBoundingClientRect();
            const left=(r.left-box.left)/scale, width=r.width/scale;
            const font=style.font || `${style.fontWeight} ${style.fontSize}/${style.lineHeight} ${style.fontFamily}`;
            const css=`left:${left}px;width:${width}px;font:${font};color:var(--copy-ink,${style.color});gap:${style.gap};`+
                `padding-inline:${style.paddingLeft} ${style.paddingRight};flex-direction:${style.flexDirection}`;
            return {tab,css};
        });
        const key=records.map(({tab,css})=>css+tab.innerHTML).join(';');
        if(layout===key)return;
        layout=key;
        zoomed.replaceChildren();
        plain.replaceChildren();
        for(const {tab,css} of records){
            const copy=document.createElement('span');
            copy.className='neo-glass-label-copy';
            copy.style.cssText=css;
            // Mirror ordinary icon and label content in the inert paint layer.
            // Never instantiate another interactive control or duplicate IDs.
            const children = layer === bar ? tab.querySelectorAll(':scope > :is(.neo-glass-icon,.neo-glass-label)') : tab.childNodes;
            for (const child of children) {
                if (child.nodeType === Node.TEXT_NODE) { copy.append(child.cloneNode()); continue; }
                if (!child.matches?.('span,svg,i,b,strong,em,small,img')) continue;
                const clone = child.cloneNode(true);
                clone.removeAttribute('id');
                clone.querySelectorAll('button,input,select,textarea,a,script,iframe,object,neo-material-face').forEach(n=>n.remove());
                clone.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
                copy.append(clone);
            }
            zoomed.append(copy);plain.append(copy.cloneNode(true));
        }
    };
    function deactivate() {
        if(!overlay.isConnected && !bar.hasAttribute('data-label-lensing'))return;
        delete bar.dataset.labelLensing;
        inkLens.hide();
        overlay.remove();plain.remove();
    }
    return {
        refreshLayout(){if(overlay.isConnected)sync();},
        update(amount,settings,pose){
            if(gone)return;
            if(amount<=.01 || !settings.refract){deactivate();return;}
            if(!overlay.isConnected){sync();layer.append(plain,overlay);}
            clipInk(pose);
            zoomed.style.transformOrigin=`${pose.x+pose.w/2}px 50%`;
            // Label magnification leaves the underlying bar's displacement map intact.
            const contentScale = pose.contentScale || pose.zoom;
            const scale=1+amount*(contentScale-1);
            zoomed.style.transform=`scale(${scale})`;
            // Filter before magnification. Map the moving rim back into the
            // strip's local coordinates around the same transform origin.
            if(settings.bend){
                const w=pose.w/scale, h=pose.h/scale;
                inkLens.draw(amount/scale,{
                    ...pose, w, h, x:pose.x+(pose.w-w)/2, y:pose.y+(pose.h-h)/2
                },settings,labelMap);
            } else inkLens.hide();
            if(!bar.hasAttribute('data-label-lensing'))bar.dataset.labelLensing='true';
        },
        destroy(){if(gone)return;gone=true;deactivate();inkLens.clear();}
    };
}

// One pose drives both the magnified ink and the sampled surface. Keep
// the native backdrop on the moving face, never on top of a filtered bar.
export function createSelectionOverlay(bar, surface, bindSurface, layer = bar) {
    const labels = createLabelRefraction(bar, layer);
    const lens = createGlassLens(surface);
    let binding, key;
    function paint(face, amount, settings, pose) {
        labels.update(amount, settings, pose);
        if (amount <= .01) {
            lens.hide();
            if (key) binding.update({...settings, adaptivePalette:null, lensBlur:0, selection:true, inspector:false, enhanced:false, statusId:null});
            key = null;
            face.removeAttribute('data-glass-renderer');
            return;
        }
        if (!binding) {
            binding = bindSurface(face);
            face.style.setProperty('--glass-tint','var(--selection-tint,0%)');
        }
        if (!settings.useNative || !settings.refract) {
            binding.release();
            key = null;
            if (settings.refract) lens.draw(amount, pose, settings);
            else lens.hide();
            const renderer = settings.refract ? 'svg-content' : 'frost';
            if (face.dataset.glassMode !== 'enhanced') face.dataset.glassMode = 'enhanced';
            if (face.dataset.glassRenderer !== renderer) face.dataset.glassRenderer = renderer;
            return;
        }
        lens.hide();
        // CSS transforms carry the native map through lift and stretch.
        const strength = settings.renderer ? 1 : amount;
        const next = [settings.renderer,settings.rimWidth,settings.bend,settings.zoom,
            settings.depth,settings.saturation,settings.dispersion,settings.lensBlur,
            settings.edgeContrast,settings.packed,strength,Math.round(pose.width),pose.height].join(':');
        if (next === key) return;
        key = next;
        binding.update({...settings, adaptivePalette:null, lensBlur:0, selection:true, inspector:false, enhanced:true, statusId:null,
            zoom:1+(settings.zoom-1)*strength, bend:settings.bend*strength});
    }
    return {
        paint,
        refreshLayout: labels.refreshLayout,
        destroy() {
            labels.destroy();
            lens.clear();
            binding?.destroy();
        }
    };
}

// Keep all decoration inside the custom element. Blazor owns the siblings,
// including every button and its selected state.
export function selectionFeatures(bar, layer, bindSurface) {
    const active = document.createElement('span');
    active.className = 'neo-glass-active';
    active.hidden = true;
    layer.append(active);
    return {
        createSelection: (_, paint, refreshLayout) => createSelection(bar, paint, refreshLayout),
        createSelectionOverlay: (_, surface) => createSelectionOverlay(bar, surface, bindSurface, layer),
        bindSurface,
        destroy: () => active.remove()
    };
}
