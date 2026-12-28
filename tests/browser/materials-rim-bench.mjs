// Compare the full compositor path, including the CSS rim. No demo server needed.
// Alternate the order of warmed baseline and candidate pages in one browser.
import {chromium, webkit} from 'playwright';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const root = new URL('../../',import.meta.url);
const tint = process.env.MATERIAL_TINT === '1';
const adaptive = tint || process.env.MATERIAL_ADAPTIVE === '1';
const base = process.env.NEOUI_BASE || (tint ? 'bf5a45e' : adaptive ? '4910002' : 'bd58f28');
const frames = Number(process.env.MATERIAL_FRAMES || 60);
const rounds = Number(process.env.MATERIAL_ROUNDS || 4);
const task = process.env.MATERIAL_CASE || 'scroll';
assert(['scroll','press'].includes(task) && Number.isInteger(frames) && frames>=30 && Number.isInteger(rounds) && rounds>=1);
const wk = process.env.NEOUI_WEBKIT === '1';
const engine = wk ? webkit : chromium;
const dpr = Number(process.env.MATERIAL_DPR || 1);
const browser = await engine.launch(wk ? {executablePath:webkit.executablePath()} :
    {executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
const html = `<!doctype html><link rel="stylesheet" href="/material.css">
<style>
body {margin:0} img {display:block;width:100%;height:1100px;object-fit:cover}
main {position:fixed;top:40px;left:40px;display:grid;gap:22px;grid-template-columns:320px 56px}
button,section {border-radius:99px;border:0;height:56px}
article {border-radius:26px;width:240px;height:156px}
</style>
<img data-glass-backdrop src="/coast.svg" alt="">
<main>
<section data-neo-chrome="bar" data-neo-material="Liquid"><neo-material-face></neo-material-face></section>
<button data-neo-material="Liquid"><neo-material-face></neo-material-face><span class="neo-material-label">+</span></button>
<article data-neo-chrome="card" data-neo-material="Liquid"><neo-material-face></neo-material-face></article>
</main>
<script type="module" src="/material.js"></script>`;
const stats = {before:[],current:[]};
try {
    console.log(JSON.stringify({base,adaptive,tint,engine:engine.name(),version:browser.version(),task,frames,rounds,dpr}));
    for (let i=0;i<rounds;i++) for (const name of i%2 ? ['current','before'] : ['before','current']) {
        const page = await browser.newPage({viewport:{width:520,height:400},deviceScaleFactor:dpr});
        await page.route('http://rim.test/**',route=>{
            const key = new URL(route.request().url()).pathname.slice(1);
            if (!key) {
                const dark=i%2===1;
                const enabled=tint || (adaptive && name==='current');
                const contrast=tint && name==='current' ? '75%' : '0%';
                const flags=`--neo-liquid-adaptive-rim:${+enabled};--neo-liquid-card-adaptive-rim:${+enabled};--neo-liquid-tint-contrast:${contrast};--neo-liquid-card-tint-contrast:${contrast}`;
                const css=adaptive ? `:root{--background:${dark?'#131517':'#fff'};--neo-liquid-rim:30%;--neo-liquid-rim-light:1.6;--neo-liquid-rim-width:10px;${flags}}` : `:root{${flags}}`;
                const fixture=(adaptive ? html.replace('<link',`<html class="${dark?'dark':'light'}"><link`) : html).replace('<style>','<style>'+css);
                return route.fulfill({body:fixture,contentType:'text/html'});
            }
            if (key==='coast.svg') return route.fulfill({body:readFileSync(new URL(
                'demo/NeoUI.Demo.Shared/wwwroot/studio/coast.svg',root)), contentType:'image/svg+xml'});
            if (!/^[\w-]+\.(css|js)$/.test(key)) return route.fulfill({status:404});
            const file = 'src/NeoUI.Blazor/wwwroot/glass/'+key;
            const body = name==='current' ? readFileSync(new URL(file,root)) :
                execFileSync('git',['show',base+':'+file],{cwd:root});
            return route.fulfill({body,contentType:key.endsWith('.css')?'text/css':'text/javascript'});
        });
        await page.goto('http://rim.test/');
        const renderer = wk ? 'webgl-picture' : 'native-svg-backdrop';
        await page.waitForFunction(r=>document.querySelectorAll('[data-glass-renderer="'+r+'"]').length===3,renderer);
        if (adaptive) assert.equal(await page.locator('[data-chroma]').count(),(tint || name==='current')?3:0);
        if (task==='press') {
            const button=page.locator('button');
            const {x,y,width,height}=await button.boundingBox();
            await button.evaluate(el=>el.addEventListener('pointerdown',e=>window.contact=e.pointerId,{once:true}));
            await page.mouse.move(x+width/2,y+height/2);
            await page.mouse.down();
            await button.locator('[data-pressed]').waitFor();
        }
        const data = await page.evaluate(async ({frames,task})=>{
            const tick = ()=>new Promise(requestAnimationFrame);
            const counts = ()=>[...document.querySelectorAll('canvas')].reduce(([d,u],c)=>
                [d+Number(c.dataset.draws),u+Number(c.dataset.textureUploads)],[0,0]);
            const button=document.querySelector('button');
            const rect=button.getBoundingClientRect();
            const move = task==='scroll' ? i=>scrollTo(0,Math.round(280-270*Math.cos(i*.05))) :
                i=>window.dispatchEvent(new PointerEvent('pointermove',{
                    pointerId:window.contact,isPrimary:true,buttons:1,pointerType:'mouse',
                    clientX:rect.x+rect.width*(.5+.45*Math.sin(i*.15)),clientY:rect.y+rect.height/2
                }));
            for(let i=0;i<24;i++){move(i);await tick();}
            const [d,u]=counts(),times=[];
            let last=await tick();
            for(let i=24;i<24+frames;i++){
                move(i);
                const now=await tick();
                times.push(now-last);
                last=now;
            }
            for(let i=0;i<5;i++) await tick();
            const [end,uploads]=counts();
            await new Promise(resolve=>setTimeout(resolve,300));
            return {times,draws:end-d,uploads:uploads-u,idle:counts()[0]-end,
                stretched:!!button.style.getPropertyValue('--press-transform')};
        },{frames,task});
        if (task==='press') {
            assert(data.stretched);
            await page.mouse.up();
        }
        assert.equal(data.idle,0);
        assert.equal(data.uploads,0);
        assert(wk && task==='scroll' ? data.draws>0 : data.draws===0);
        stats[name].push(data);
        await page.close();
    }
    for (const [name,rows] of Object.entries(stats)) {
        const times=rows.flatMap(row=>row.times).sort((a,b)=>a-b);
        const quantile=p=>+times[Math.floor(times.length*p)].toFixed(2);
        console.log(JSON.stringify({name,p50:quantile(.5),p95:quantile(.95),
            fps:+(1000*times.length/times.reduce((a,b)=>a+b)).toFixed(1),
            over20ms:times.filter(t=>t>20).length,draws:rows.map(r=>r.draws),uploads:0,idle:0}));
    }
} finally {await browser.close();}
