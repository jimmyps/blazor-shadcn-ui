// Two independently moving regions: sticky artwork and the journal below it.
// Measure only the demo's copy, never the glass itself or arbitrary page DOM.
import { drawField } from './paper.js';

let revision=0;
function drawText(ctx,element,origin) {
    const style=getComputedStyle(element);
    ctx.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
    ctx.letterSpacing=style.letterSpacing;
    ctx.fillStyle=style.color;
    ctx.textBaseline='middle';
    const range=document.createRange();
    for (const node of element.childNodes) {
        if (node.nodeType!==Node.TEXT_NODE) continue;
        for (const match of node.data.matchAll(/\S+/gu)) {
            range.setStart(node,match.index);
            range.setEnd(node,match.index+match[0].length);
            const rect=range.getBoundingClientRect();
            ctx.fillText(match[0],rect.left-origin.left,rect.top-origin.top+rect.height/2);
        }
    }
}

function drawArt(ctx,image,origin) {
    if (!image.naturalWidth) return;
    const rect=image.getBoundingClientRect();
    const scale=Math.max(rect.width/image.naturalWidth,rect.height/image.naturalHeight);
    const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
    ctx.save();
    ctx.translate(rect.left-origin.left,rect.top-origin.top);
    ctx.beginPath();
    ctx.roundRect(0,0,rect.width,rect.height,28);
    ctx.clip();
    ctx.filter=getComputedStyle(image).filter;
    ctx.drawImage(image,(rect.width-w)/2,(rect.height-h)/2,w,h);
    ctx.restore();
}

export function createMaterialsScene(root,wake) {
    const scene=root.querySelector('.lab-scene'),studies=root.querySelector('.lab-studies');
    const foot=root.querySelector('.lab-foot'),field=studies.querySelector('textarea');
    const regions=[
        {start:scene,end:scene,copy:root.querySelectorAll('.lab-title span,.lab-title h1,.trip-output')},
        {start:studies,end:foot,copy:root.querySelectorAll('.lab-studies h2,.lab-composer span,.lab-foot h2,.lab-foot p,.lab-foot a')}
    ];
    const events=new AbortController(),{signal}=events;
    const invalidate=()=>{
        for(const region of regions) region.key=null;
        wake();
    };
    const changes=new MutationObserver(invalidate);
    const resize=new ResizeObserver(invalidate);
    for(const region of regions) {
        region.image=region.start.querySelector('img');
        region.image.addEventListener('load',invalidate,{signal});
        resize.observe(region.start);
        resize.observe(region.end);
        for(const el of region.copy)changes.observe(el,{characterData:true,childList:true,subtree:true});
    }
    changes.observe(root,{attributeFilter:['data-palette']});
    field.addEventListener('input',invalidate,{signal});
    field.addEventListener('scroll',invalidate,{signal});
    document.fonts.addEventListener('loadingdone',invalidate,{signal});

    function sample(box) {
        for (const region of regions) {
            const rect=region.start.getBoundingClientRect();
            if (box.bottom<=rect.top || box.right<=rect.left || box.left>=rect.right) continue;
            const end=region.end===foot ? foot.getBoundingClientRect() : rect;
            if (box.top>=end.bottom) continue;
            const pad=region.end===foot ? 32 : 0;
            const at={left:rect.left-pad,top:rect.top-pad,right:rect.right+pad,bottom:end.bottom+pad,
                width:rect.width+2*pad,height:end.bottom-rect.top+2*pad};
            if (!at.width || !at.height || at.width*at.height>1600000 || Math.max(at.width,at.height)>4096) return null;
            const image=region.canvas ??= document.createElement('canvas');
            if (!region.key) {
                image.width=Math.ceil(at.width);
                image.height=Math.ceil(at.height);
                const ctx=image.getContext('2d');
                if (!ctx) return null;
                ctx.fillStyle=getComputedStyle(root).backgroundColor;
                ctx.fillRect(0,0,image.width,image.height);
                drawArt(ctx,region.image,at);
                for(const el of region.copy)drawText(ctx,el,at);
                if (region.end===foot) drawField(ctx,field,at);
                region.key='materials:'+ ++revision;
            }
            const contained=box.left>=at.left && box.right<=at.right && box.top>=at.top && box.bottom<=at.bottom;
            return {image,at,box,contained,rasterKey:region.key};
        }
        return null;
    }
    return {
        sample,
        destroy() {
            events.abort();
            changes.disconnect();
            resize.disconnect();
            for(const region of regions) {
                if(region.canvas)region.canvas.width=region.canvas.height=0;
                region.canvas=null;
            }
        }
    };
}
