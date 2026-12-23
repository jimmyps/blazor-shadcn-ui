// Adapter for the demo's explicitly marked editor. Draw only visible paper
// and text, never arbitrary DOM, controls, overlay content or screen captures.
import {createFrameTask} from '../../NeoUI.Blazor/glass/frames.js';
import {createPictureLens} from '../../NeoUI.Blazor/glass/picture.js';

const pages=new WeakMap();
let revision=0;
export function drawField(ctx,field,origin) {
    const box=field.getBoundingClientRect(),style=getComputedStyle(field);
    const height=parseFloat(style.lineHeight),width=field.clientWidth;
    ctx.save();
    ctx.translate(box.left-origin.left,box.top-origin.top);
    ctx.beginPath();ctx.rect(0,0,width,field.clientHeight);ctx.clip();
    if (field.dataset.paper && field.dataset.paper!=='Plain') {
        ctx.fillStyle=style.getPropertyValue('--line').trim();
        for(let y=31;y<box.height;y+=32)ctx.fillRect(0,y,width,1);
        if(field.dataset.paper==='Grid')for(let x=31;x<width;x+=32)ctx.fillRect(x,0,1,box.height);
    }
    ctx.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
    ctx.letterSpacing=style.letterSpacing;
    ctx.textBaseline='middle';
    ctx.fillStyle=style.color;
    let y=height/2-field.scrollTop;
    const write=text=>{
        if(y>=-height)ctx.fillText(text,-field.scrollLeft,y);
        y+=height;
    };
    if (field instanceof HTMLTextAreaElement) {
        for(const paragraph of field.value.split('\n')) {
            let line='';
            for(const word of paragraph.match(/\S+\s*|\s+/gu)??[]) {
                if(line && ctx.measureText(line+word.trimEnd()).width>width) {write(line);line='';}
                line+=word;
            }
            write(line);
            if (y>box.height+height) break;
        }
    } else write(field.value??field.textContent.trim());
    ctx.restore();
}

function paperScene(page) {
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    const clients=new Set(),app=page.closest('.note-app');
    const fields=[...page.querySelectorAll('.note-meta,.note-title,.note-body')];
    const events=new AbortController(),{signal}=events;
    let dirty=true,rasterKey,supported=false,layout;
    const task=createFrameTask(()=>{
        if (!page.isConnected || !ctx) return;
        const at=page.getBoundingClientRect(), pad=24;
        const width=Math.ceil(at.width)+2*pad,height=Math.ceil(at.height)+2*pad;
        const area={left:at.left-pad,top:at.top-pad,width,height};
        // Bound memory and layout work. Unsupported documents keep native frost.
        if (dirty) {
            supported=width*height<=1600000 && height<=4096 && !page.querySelector('.note-results')
                && fields.every(f=>!f.value || f.value.length<=16000);
            if (supported) {
                if(canvas.width!==width)canvas.width=width;
                if(canvas.height!==height)canvas.height=height;
                ctx.fillStyle=getComputedStyle(app).backgroundColor;
                ctx.fillRect(0,0,width,height);
                for(const field of fields)drawField(ctx,field,area);
                rasterKey='paper:'+ ++revision;
                layout=[page,...fields].map(el=>[el.clientWidth,el.clientHeight]).join();
            }
            dirty=false;
        }
        const jobs=[];
        for(const client of clients) {
            // Measure the final portal, never the animated glass transform.
            const {face}=client,frame=face.closest('.note-frame') ?? face;
            const box=frame.getBoundingClientRect();
            const hidden=!box.width || !box.height || box.bottom<=0 || box.top>=innerHeight ||
                face.closest('[inert],.note-popup[data-state=closed]');
            if (hidden || !supported || box.width*box.height>180000 || face.scrollHeight>face.clientHeight+1) {
                jobs.push(()=>client.pause());continue;
            }
            const css=getComputedStyle(face),short=Math.min(box.width,box.height);
            const radius=Math.min(short/2,parseFloat(getComputedStyle(frame).borderTopLeftRadius));
            // Zero width leaves a uniform frost sample and just the CSS glint.
            const options={radius,edgeContrast:Number(client.marker.getAttribute('contrast')),depth:2*client.marker.rimWidth(radius)/short,bend:1.35,zoom:1,
                dispersion:0,squircle:0,saturation:135,lensBlur:parseFloat(css.getPropertyValue('--note-frost'))||0};
            jobs.push(()=>client.paint(canvas,options,{box,at:area,rasterKey}));
        }
        return ()=>jobs.forEach(job=>job());
    });
    const invalidate=()=>{dirty=true;task.wake();};
    const resize=new ResizeObserver(()=>{
        if(layout!==[page,...fields].map(el=>[el.clientWidth,el.clientHeight]).join())invalidate();
    });
    for(const field of [page,...fields])resize.observe(field);
    const changes=new MutationObserver(invalidate);
    changes.observe(page,{attributes:true,childList:true,attributeFilter:['data-entry']});
    changes.observe(fields[0],{childList:true,subtree:true,characterData:true});
    changes.observe(fields[2],{attributes:true,attributeFilter:['data-paper','data-length']});
    const palette=new MutationObserver(records=>records.some(r=>r.attributeName==='data-night')?invalidate():task.wake());
    palette.observe(app,{attributes:true,attributeFilter:['data-night','style']});
    page.addEventListener('input',invalidate,{signal});
    for (const field of fields)field.addEventListener('scroll',invalidate,{signal,passive:true});
    window.addEventListener('scroll',task.wake,{signal,passive:true});
    window.addEventListener('resize',invalidate,{signal});
    document.addEventListener('visibilitychange',task.wake,{signal});
    document.fonts?.addEventListener('loadingdone',invalidate,{signal});
    return {
        wake:task.wake,
        add(client){clients.add(client);task.wake();},
        remove(client) {
            clients.delete(client);
            if (clients.size) return;
            task.destroy();events.abort();resize.disconnect();changes.disconnect();palette.disconnect();
            canvas.width=canvas.height=0;
            pages.delete(page);
        }
    };
}

export function attachPaperEdge(marker,page,report) {
    if(!page?.matches('.note-app [data-glass-paper]'))return;
    const scene=pages.get(page)??paperScene(page);
    pages.set(page,scene);
    const face=marker.parentElement;
    let lens,failed=false;
    function fallback(){
        failed=true;
        lens?.destroy();lens=null;
        report('CSS rim');
    }
    const client={
        face,marker,
        pause(){
            const canvas=lens?.canvas;
            lens?.destroy();lens=null;report('CSS rim');
            return canvas;
        },
        paint(canvas,settings,source){
            if(!marker.isConnected)return;
            if(failed){report('CSS rim');return;}
            lens??=createPictureLens(marker,canvas,fallback);
            if(!lens?.draw(settings,source)){fallback();return;}
            lens.canvas.hidden=false;
            report('WebGL 2');
        }
    };
    const resize=new ResizeObserver(scene.wake);
    resize.observe(face);
    const menu=face.closest('.note-popup');
    const state=new MutationObserver(scene.wake);
    state.observe(marker,{attributes:true,attributeFilter:['rim-width','contrast']});
    if(menu)state.observe(menu,{attributes:true,attributeFilter:['data-state','style']});
    const visible=new IntersectionObserver(scene.wake);
    visible.observe(face);
    scene.add(client);
    return {
        pause:client.pause,
        destroy(){
            resize.disconnect();state.disconnect();visible.disconnect();
            scene.remove(client);lens?.destroy();
        }
    };
}
