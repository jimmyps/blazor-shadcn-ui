import { createSpring } from './spring.js';
// Plain-browser adaptation of Glisse segments.tsx's slide/lift choreography.
// MIT, Copyright (c) 2026 Kelvin Zhang. Full notice: ./GLISSE-LICENSE.txt.
// Links still activate through their normal click and Blazor event handler.
export function createSelection(bar, paintLens) {
    const face=bar.querySelector('.neo-glass-active');
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const quiet=matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
    let tabs=[],chosen=null,gesture=null,gone=false,releaseTimer=0,clickTimer=0,suppress=false,initial=true,key='',lastPaint='',x=0,width=0,lift=0,settings={};
    let height=44, growX=27, growY=20, rim=0, color='';
    const draw=()=>{
        if(gone)return;
        const amount=Math.max(0,Math.min(1,lift));
        const enabled=settings.enhanced&&!quiet.matches&&!reduced.matches;
        const raised=enabled?amount:0;
        const paintKey=[x,width,raised,settings.enhanced,settings.bend,settings.depth,settings.dispersion,settings.zoom,settings.saturation,settings.lensBlur,color,rim,height,growX,growY].join(':');
        if(paintKey===lastPaint)return;lastPaint=paintKey;
        face.style.width=`${width}px`;
        face.style.transform=`translateX(${x}px) scale(${1+growX/Math.max(width,1)*raised},${1+growY/height*raised})`;
        face.style.setProperty('--selection-lift',String(raised));
        face.style.setProperty('--glass-rim',`${rim*raised}%`);
        bar.toggleAttribute('data-selection-lifted',raised>.01);
        paintLens(face,raised,settings);
    };
    const slide=createSpring(0,1024,58.9,value=>{x=value;},draw);
    const widen=createSpring(0,1024,58.9,value=>{width=value;},draw);
    const rise=createSpring(0,676,47.8,value=>{lift=value;},draw);
    const target=(tab,instant=false)=>{
        if(!tab)return;
        slide.set(tab.offsetLeft,instant||reduced.matches);widen.set(tab.offsetWidth,instant||reduced.matches);
    };
    const pulse=()=>{
        clearTimeout(releaseTimer);
        if(!settings.enhanced||quiet.matches||reduced.matches)return;
        rise.set(1);releaseTimer=setTimeout(()=>rise.set(0),140);
    };
    const refresh=()=>{
        const style=getComputedStyle(bar);
        const number=(name,fallback)=>parseFloat(style.getPropertyValue(name))||fallback;
        height=face.offsetHeight||44;
        growX=number('--selection-grow-x',27);growY=number('--selection-grow-y',20);
        rim=number('--glass-rim',0);color=style.color;
        tabs=[...bar.querySelectorAll(':scope > a[href]')];
        const active=tabs.find(tab=>tab.getAttribute('aria-current')==='location');
        const next=active?[active.offsetLeft,active.offsetWidth,active.getAttribute('href')].join(':'):'';
        if(next!==key){const changed=chosen&&chosen!==active;key=next;chosen=active;if(!gesture){target(active,initial);if(changed)pulse();}}
        if(!settings.enhanced||quiet.matches||reduced.matches){rise.set(0,true);}
        initial=false;draw();
    };
    const hit=event=>event.target.closest?.('a[href]');
    const down=event=>{
        const tab=hit(event);
        if(!settings.enhanced||quiet.matches||reduced.matches||!tab||!bar.contains(tab)||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
        clearTimeout(releaseTimer);gesture={id:event.pointerId,start:event.clientX,y:event.clientY,anchor:tab.offsetLeft,moved:false,scale:bar.getBoundingClientRect().width/bar.offsetWidth};
        target(tab);rise.set(1);
    };
    const move=event=>{
        if(event.pointerId!==gesture?.id)return;
        // Leave vertical touch scrolling to the browser until a horizontal drag wins.
        if(!gesture.moved&&Math.abs(event.clientY-gesture.y)>Math.abs(event.clientX-gesture.start)+6){cancel();return;}
        if(Math.abs(event.clientX-gesture.start)>6&&!gesture.moved){gesture.moved=true;bar.setPointerCapture(event.pointerId);}
        if(!gesture.moved)return;
        const point=Math.max(tabs[0].offsetLeft,Math.min(tabs.at(-1).offsetLeft,gesture.anchor+(event.clientX-gesture.start)/gesture.scale));
        slide.tune(2500,94);slide.set(point);
        const nearest=tabs.reduce((a,b)=>Math.abs(b.offsetLeft-point)<Math.abs(a.offsetLeft-point)?b:a);
        widen.set(nearest.offsetWidth);
    };
    const release=()=>{const old=gesture;gesture=null;if(old&&bar.hasPointerCapture(old.id))bar.releasePointerCapture(old.id);slide.tune(1024,58.9);return old;};
    const cancel=event=>{if(event&&gesture&&event.pointerId!==gesture.id)return;release();target(chosen);rise.set(0);};
    const up=event=>{
        if(event.pointerId!==gesture?.id)return;
        const old=release();
        if(old.moved){
            const point=Math.max(tabs[0].offsetLeft,Math.min(tabs.at(-1).offsetLeft,old.anchor+(event.clientX-old.start)/old.scale));
            const tab=tabs.reduce((a,b)=>Math.abs(b.offsetLeft-point)<Math.abs(a.offsetLeft-point)?b:a);
            suppress=true;clearTimeout(clickTimer);clickTimer=setTimeout(()=>suppress=false,80);
            target(tab);tab.click();
        }
        rise.set(0);
    };
    const click=event=>{if(suppress&&event.isTrusted){event.preventDefault();event.stopImmediatePropagation();suppress=false;}};
    const lost=event=>{if(event.target===bar&&gesture)cancel();};
    const dragstart=event=>{if(settings.enhanced)event.preventDefault();};
    const change=()=>{if(reduced.matches||quiet.matches)cancel();refresh();};
    for(const [name,handler]of [['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',cancel],['lostpointercapture',lost]])bar.addEventListener(name,handler);
    bar.addEventListener('click',click,true);bar.addEventListener('dragstart',dragstart);reduced.addEventListener('change',change);quiet.addEventListener('change',change);
    bar.dataset.selectionReady='true';
    return {
        update(options){settings=options;refresh();},
        destroy(){
            if(gone)return;gone=true;release();clearTimeout(releaseTimer);clearTimeout(clickTimer);slide.stop();widen.stop();rise.stop();
            for(const [name,handler]of [['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',cancel],['lostpointercapture',lost]])bar.removeEventListener(name,handler);
            bar.removeEventListener('click',click,true);bar.removeEventListener('dragstart',dragstart);reduced.removeEventListener('change',change);quiet.removeEventListener('change',change);
            for(const prop of ['width','transform','--selection-lift','--glass-rim','--glass-tint'])face.style.removeProperty(prop);
            delete bar.dataset.selectionReady;delete bar.dataset.selectionLifted;
        }
    };
}
