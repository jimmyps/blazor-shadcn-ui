// Run against the demo server. Uses its shipped face, CSS and actual composited
// pixels, not a JS reimplementation of the filter or a canvas readback from GL.
import { chromium, webkit } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const matched = process.env.NEOUI_MATCH_OPTICS === '1';
const base = process.env.MATERIAL_SCREENSHOTS || 'refraction-results';
const out = join(base,matched?'candidate':'baseline');
const wk = process.env.NEOUI_WEBKIT === '1';
const host = process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179';
const browser = wk ? await webkit.launch({executablePath:webkit.executablePath()}) : await chromium.launch({
    executablePath:process.env.CHROMIUM || undefined, args:['--enable-unsafe-swiftshader']
});
const shapes = [
    {name:'circle',w:64,h:64,r:32,band:8},
    {name:'pill',w:204,h:60,r:30,band:6},
    {name:'panel',w:204,h:128,r:24,band:12},
    {name:'portrait',w:128,h:204,r:24,band:12}
];
const profiles = {
    identity:{zoom:100,bend:0},
    isolated:{zoom:100},
    standard:{zoom:129},
    lift:{zoom:100,bend:300,width:14},
    wide:{zoom:100,bend:300,width:18}
};
const size=244;
const results=[];
try {
    await mkdir(out,{recursive:true});
    console.log('Trace columns: shape.axis:peak:interior:crossings:asymmetry (CSS px)');
    const page = await browser.newPage({viewport:{width:size*shapes.length,height:size},deviceScaleFactor:1});
    page.setDefaultTimeout(15000);
    // Isolate the shipped renderer from the application layout. The image and
    // the lens share a local coordinate system, with no transforms or scrolling.
    await page.route('**/optics-fixture',r=>r.fulfill({contentType:'text/html',body:`<!doctype html>
        <link rel="stylesheet" href="/_content/NeoUI.Blazor/glass/material.css">
        <style>body{margin:0;display:flex}section{position:relative}
        img{display:block} [data-neo-chrome]{position:absolute}</style>
        <body></body>`}));
    // Optional in-browser experiment only. Undo the height/short-side
    // conversion and use the same quartic Snell profile as packed.js.
    // Quartic lens based on Glisse (c) 2026 Kelvin Zhang. MIT notice in
    // src/NeoUI.Blazor/wwwroot/glass/GLISSE-LICENSE.txt.
    // No server files, theme values or production shaders are modified.
    if(matched) await page.route('**/glass/picture.js',async route=>{
        const response=await route.fetch();
        const source=await response.text();
        const depth='depth=options.depth*short/2';
        const curve='float pull = bend * (1.0 - sqrt((2.0 - x) * x));';
        assert.ok(source.includes(depth) && source.includes(curve),'Review the candidate against the current shader');
        const body=source.replace(depth,'depth=options.depth*height/2').replace(curve,`
          float t = 1.0 - max(0.004, x);
          float h = sqrt(sqrt(1.0 - t*t*t*t));
          float slope = (t*t*t)/(h*h*h);
          // tan(incident - transmitted), index 1.5. Normalize to the
          // sampled peak used by the SVG map. No extra texture samples.
          float transmitted = slope * inversesqrt(2.25 + 1.25*slope*slope);
          float pull = bend * (slope - transmitted) / (1.0 + slope * transmitted)
                     * (0.6 + h) / 0.9852;`);
        await route.fulfill({response,body});
    });
    await page.goto(host+'/optics-fixture');
    await page.evaluate(()=>import('/_content/NeoUI.Blazor/glass/material.js').then(()=>true));
    async function render(engine,profile,pattern) {
        await page.evaluate(async ({shapes,size,engine,profile,pattern})=>{
            const canvas=document.createElement('canvas');
            canvas.width=canvas.height=size;
            const ctx=canvas.getContext('2d');
            if (pattern==='scene') {
                ctx.fillStyle='#eceff3';ctx.fillRect(0,0,size,size);
                ctx.fillStyle='#b4c1d2';
                for(let i=2;i<size;i+=16) {
                    ctx.fillRect(i,0,1,size);ctx.fillRect(0,i,size,1);
                }
                const gradient=ctx.createLinearGradient(0,0,size,0);
                ['#00939b','#1167ca','#592abb','#df2862','#fa952b'].forEach((c,i)=>gradient.addColorStop(i/4,c));
                ctx.fillStyle=gradient;ctx.fillRect(0,size/2,size,24);
            } else {
                // 1 grey level per CSS pixel. Measure both axes separately so
                // the daylight saturation pass cannot change encoded positions.
                for(let i=0;i<size;i++) {
                    ctx.fillStyle='rgb('+[i,i,i].join(',')+')';
                    if(pattern==='x')ctx.fillRect(i,0,1,size);
                    else ctx.fillRect(0,i,size,1);
                }
            }
            const url=canvas.toDataURL();
            const tiles=shapes.map(({w,h,r,band})=>{
                const scene=document.createElement('section');
                const image=new Image();
                image.dataset.glassBackdrop='local';
                image.src=url;
                scene.append(image);
                const holder=document.createElement('div');
                holder.dataset.neoChrome='probe';
                holder.dataset.neoMaterial='Liquid';
                holder.style.cssText=`left:${(size-w)/2}px;top:${(size-h)/2}px;width:${w}px;height:${h}px;border-radius:${r}px;
                    --neo-liquid-lighting:0;--neo-liquid-crystal-rim:0;--neo-liquid-tint:0%;--neo-liquid-frost:0px;
                    --neo-liquid-saturation:100%;--neo-liquid-renderer:${engine};--neo-liquid-rim-width:${profile.width??band}px;
                    --neo-liquid-zoom:${profile.zoom}%;--neo-liquid-bend:${profile.bend??170}%;--neo-liquid-depth:${profile.depth??55}%;`;
                holder.append(document.createElement('neo-material-face'));
                scene.append(holder);
                return scene;
            });
            await Promise.all(tiles.map(tile=>tile.firstChild.decode()));
            document.body.replaceChildren(...tiles);
        },{shapes,size,engine,profile,pattern});
        const expected=engine==='auto'?'native-svg-backdrop':'webgl-picture';
        await page.waitForFunction(({expected,n})=>document.querySelectorAll(
            'neo-material-face[data-glass-mode=enhanced][data-glass-renderer="'+expected+'"]').length===n,
            {expected,n:shapes.length});
        await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
        return page.screenshot();
    }
    for (const engine of (wk||matched)?['webgl']:['auto','webgl']) {
        const id=wk?'webkit-webgl':engine==='auto'?'chromium-svg':'chromium-webgl';
        for (const [name,profile] of Object.entries(profiles)) {
            const samples=[];
            for (const axis of ['x','y']) {
                const png=await render(engine,profile,axis);
                const scans=await page.evaluate(async ({base64,shapes,size,axis})=>{
                    const image=new Image();
                    image.src='data:image/png;base64,'+base64;
                    await image.decode();
                    const canvas=document.createElement('canvas');
                    canvas.width=image.width;canvas.height=image.height;
                    const ctx=canvas.getContext('2d');
                    ctx.drawImage(image,0,0);
                    return shapes.map(({w,h},index)=>{
                        const data=ctx.getImageData(index*size,0,size,size).data;
                        const length=axis==='x'?w:h;
                        const sample=(i,j)=>data[(axis==='x'?j*size+i:i*size+j)*4+1];
                        // The uncovered ramp is a color-management and scale check.
                        const trace=Array.from({length},(_,i)=>{
                            const p=i+(size-length)/2;
                            const original=sample(p,1);
                            if(Math.abs(original-p)>1)throw new Error('Unexpected baseline level');
                            return sample(p,size/2)-original;
                        });
                        return trace;
                    });
                },{base64:png.toString('base64'),shapes,size,axis});
                scans.forEach((trace,i)=>{
                    const shape=shapes[i],band=profile.width??shape.band;
                    const half=trace.length/2;
                    const inward=trace.slice(0,half).map((v,j)=>(v-trace.at(-1-j))/2);
                    const plateau=inward.slice(band);
                    const peak=Math.max(...inward.slice(0,band));
                    const cross=inward.filter((v,j)=>j+.5+v>half).length;
                    const inner=Math.max(...plateau.map(Math.abs));
                    const asymmetry=Math.max(...inward.map((v,j)=>Math.abs(trace[j]+trace.at(-1-j))));
                    samples.push({shape:shape.name,axis,peak,inner,cross,asymmetry,trace});
                    if(name==='identity')assert.ok(Math.max(...trace.map(Math.abs))<=1,'Identity calibration failed');
                    if(name==='isolated')assert.ok(peak>1 && inner<=1,'Missing bend or displaced center');
                });
            }
            const scene=await render(engine,profile,'scene');
            await writeFile(join(out,id+'-'+name+'.png'),scene);
            // Check the color itself. A highlight or extrapolated displacement
            // alone is insufficient evidence of a visible return at the rim.
            const returnRows=await page.evaluate(async ({base64,size,diameter})=>{
                const image=new Image();
                image.src='data:image/png;base64,'+base64;
                await image.decode();
                const ctx=document.createElement('canvas').getContext('2d');
                ctx.drawImage(image,0,0);
                const data=ctx.getImageData(size/2,(size-diameter)/2,1,diameter/4).data;
                return Array.from({length:diameter/4},(_,i)=>i).filter(i=>data[4*i+2]-data[4*i+1]>40);
            },{base64:scene.toString('base64'),size,diameter:shapes[0].h});
            results.push({id,name,returnRows,samples});
            console.log(id,name,'return rows',returnRows,samples.map(s=>[s.shape+'.'+s.axis,s.peak,s.inner,s.cross,s.asymmetry].join(':')).join(' '));
        }
    }
    await writeFile(join(out,wk?'webkit.json':'chromium.json'),JSON.stringify({
        browser:browser.version(),shapes,profiles,results
    },null,2));
    // Compare signed offsets, including both ends of each scan. This measures
    // agreement with our SVG path, independently of how strong either looks.
    if (matched || wk) {
        const baseline = JSON.parse(await readFile(join(base,'baseline','chromium.json'),'utf8'));
        assert.deepEqual(baseline.shapes,shapes);
        assert.deepEqual(baseline.profiles,profiles);
        for (const {name,samples} of results) {
            const svg=baseline.results.find(r=>r.id==='chromium-svg' && r.name===name);
            const errors=samples.flatMap(({shape,axis,trace})=>{
                const {w,h,band}=shapes.find(s=>s.name===shape);
                const width=Math.min(profiles[name].width??band,.29*Math.min(w,h));
                const ref=svg.samples.find(s=>s.shape===shape && s.axis===axis);
                return trace.flatMap((v,i)=>Math.min(i,trace.length-1-i)+.5<width ? [Math.abs(v-ref.trace[i])] : []);
            });
            const mean=errors.reduce((a,b)=>a+b,0)/errors.length;
            console.log(name,errors.length,'samples vs SVG, mean absolute error',mean.toFixed(3),'px, max',Math.max(...errors),'px');
        }
    }
} finally {await browser.close();}
