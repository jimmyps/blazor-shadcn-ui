// Run from the repo against the pre-change picture module. Exercise the real
// shader + canvas copy, separately from Blazor, page layout and cold compilation.
import { chromium, webkit } from 'playwright';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const path='src/NeoUI.Blazor/wwwroot/glass/picture.js';
const current=await readFile(new URL('../../'+path,import.meta.url),'utf8');
const before=execFileSync('git',['show',(process.env.NEOUI_BASE || '28698e1')+':'+path],{encoding:'utf8'});
const width=before.replace('depth=options.depth*short/2','depth=options.depth*height/2');
assert.notEqual(width,before);
const engines=process.env.NEOUI_WEBKIT==='1'?[webkit]:[chromium];
const rounds=Number(process.env.MATERIAL_ROUNDS || 9);
const frames=Number(process.env.MATERIAL_FRAMES || 36);
const focus=process.env.MATERIAL_CASE;
assert(!focus || ['portrait','bar'].includes(focus));
assert(Number.isInteger(rounds) && rounds>=3 && Number.isInteger(frames) && frames>=10);
const dpr=Number(process.env.MATERIAL_DPR || 1);
for (const engine of engines) {
    const browser=await engine.launch(engine===webkit?{executablePath:webkit.executablePath()}:
        {executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
    try {
        const page=await browser.newPage({viewport:{width:700,height:540},deviceScaleFactor:dpr});
        await page.route('http://lens.test/**',r=>{
            const key=new URL(r.request().url()).pathname.slice(1);
            return r.fulfill(key ? {body:{before,width,current}[key],contentType:'text/javascript'} :
                {body:'<!doctype html><body style="margin:0">',contentType:'text/html'});
        });
        await page.goto('http://lens.test/');
        const info=await page.evaluate(async()=>{
            const image=document.createElement('canvas');
            image.width=840;image.height=680;
            const ctx=image.getContext('2d');
            for(let i=0;i<840;i+=8) {
                ctx.fillStyle='hsl('+i+' 70% 55%)';
                ctx.fillRect(i,0,8,680);
            }
            const host=document.body.appendChild(document.createElement('div'));
            window.runs=[];
            for(const name of ['before','width','current']){
                const {createPictureLens}=await import('/'+name);
                const surface=host.appendChild(document.createElement('div'));
                surface.style.position='absolute';
                const lens=createPictureLens(surface,image,()=>{throw Error('Lost context')});
                if(!lens)throw Error('WebGL 2 unavailable');
                window.runs.push({name,lens,surface});
            }
            const gl=document.createElement('canvas').getContext('webgl2');
            const ext=gl.getExtension('WEBGL_debug_renderer_info');
            return ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
        });
        console.log(JSON.stringify({browser:browser.version(),info,frames,rounds,dpr}));
        for(const [kind,w,h,band] of [['bar',420,60,6],['portrait',204,320,12]]) {
            if(focus && focus!==kind)continue;
            const samples=await page.evaluate(async({kind,w,h,band,frames,rounds})=>{
                const rows=[], raf=()=>new Promise(requestAnimationFrame);
                const options={control:true,renderer:'webgl',radius:kind==='bar'?30:24,depth:2*band/h,
                    edgeContrast:1,bend:1.7,dispersion:0,zoom:1.29,lensBlur:4,saturation:120,squircle:0};
                const source={box:{left:54,top:0,width:w,height:h},at:{left:0,top:0,width:840,height:680},rasterKey:'grid'};
                function draw(lens){
                    source.box.top=(source.box.top+3)%310;
                    if(!lens.draw(options,source)) throw Error('No WebGL draw');
                }
                // x/y only change the sampled crop. Synchronize at block boundaries,
                // never on a production frame. Rotate order to reduce warmup bias.
                const flush=lens=>lens.canvas.getContext('2d').getImageData(1,1,1,1);
                for(const {lens} of runs){for(let i=0;i<10;i++)draw(lens);flush(lens);}
                for(let block=0;block<rounds;block++){
                    for(let j=0;j<3;j++){
                        const {name,lens,surface}=runs[(block+(block%2?2-j:j))%3];
                        for(const item of runs)item.surface.hidden=item.surface!==surface;
                        source.box.top=0;
                        for(let i=0;i<4;i++)draw(lens);
                        flush(lens);
                        const start=performance.now();
                        for(let i=0;i<frames;i++)draw(lens);
                        flush(lens);
                        const ms=(performance.now()-start)/frames;
                        const intervals=[];
                        if(block<3){
                            await raf();
                            let prev=await raf();
                            for(let i=0;i<frames;i++){
                                draw(lens);
                                const now=await raf();
                                intervals.push(now-prev);
                                prev=now;
                            }
                        }
                        const {draws,textureUploads}=lens.canvas.dataset;
                        for(let i=0;i<10;i++)lens.draw(options,source);
                        if(lens.canvas.dataset.draws!==draws || textureUploads!=='1')throw Error('Unexpected redraw or upload');
                        rows.push({name,ms,intervals,draws,textureUploads});
                    }
                }
                return rows;
            },{kind,w,h,band,frames,rounds});
            const quantile=(values,p)=>+values.sort((a,b)=>a-b)[Math.floor(values.length*p)].toFixed(3);
            for(const name of ['before','width','current']){
                const rows=samples.filter(r=>r.name===name),ms=rows.map(r=>r.ms);
                const times=rows.flatMap(r=>r.intervals);
                assert.equal(+rows.at(-1).draws,(focus || kind==='bar'?1:2)*(10+rounds*(4+frames)+3*frames));
                console.log(JSON.stringify({kind,name,ms:quantile(ms,.5),p50:quantile(times,.5),p95:quantile(times,.95),
                    draws:rows.at(-1).draws,uploads:rows.at(-1).textureUploads,batches:ms.map(v=>+v.toFixed(2))}));
            }
        }
        await page.evaluate(()=>runs.forEach(r=>r.lens.destroy()));
    } finally {await browser.close();}
}
