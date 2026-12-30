// Measure the compact Liquid Sheet or Drawer against the same scene on an optional
// second build. Supply NEOUI_DEMO_URL, NEOUI_BASE_URL and MATERIAL_ROUNDS.
import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';

const kind = process.env.MATERIAL_CASE || 'sheet';
assert(['sheet','drawer'].includes(kind));
const viewport = kind==='sheet' ? {width:1120,height:810} : {width:390,height:720};
const rounds = Number(process.env.MATERIAL_ROUNDS || 10);
assert(Number.isInteger(rounds) && rounds>0);
const builds = {current:process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179'};
if (process.env.NEOUI_BASE_URL) builds.baseline=process.env.NEOUI_BASE_URL;
const browser = process.env.NEOUI_WEBKIT==='1'
    ? await webkit.launch({executablePath:webkit.executablePath()})
    : await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});

async function prepare(host) {
    const page = await browser.newPage({viewport,reducedMotion:'no-preference'});
    await page.goto(new URL('/experiments/neoui?demo=sheets',host).href);
    await page.locator('.dialog-launch [data-glass-ready]').first().waitFor();
    if (kind==='drawer') {
        await page.getByRole('button',{name:'Drawer',exact:true}).evaluate(el=>el.click());
        await page.locator('#studio-snap-index').evaluate(el=>{
            el.value='1';
            el.dispatchEvent(new Event('change',{bubbles:true}));
        });
    }
    // Share a warmed picture with the launcher even on native SVG browsers.
    await page.locator('#studio-renderer').evaluate(el=>{
        el.value=[...el.options].find(o=>o.text==='WebGL 2').value;
        el.dispatchEvent(new Event('change',{bubbles:true}));
    });
    await page.locator('.studio-scene').evaluate(scene=>{
        scene.style.setProperty('--neo-liquid-renderer','webgl');
        scene.style.setProperty('--neo-liquid-card-renderer','webgl');
    });
    await page.locator('.dialog-launch [data-neo-chrome=card] canvas').first().waitFor();
    return page;
}

async function measure(page) {
    await page.bringToFront();
    return page.evaluate(async kind=>{
        const frame = ()=>new Promise(requestAnimationFrame);
        const face = await new Promise((resolve,reject)=>{
            const observer = new MutationObserver(()=>{
                const el=document.querySelector(`[data-neo-modal=${kind}] [data-dialog]`);
                if (el) { clearTimeout(timeout); observer.disconnect(); resolve(el); }
            });
            const timeout=setTimeout(()=>{
                observer.disconnect();
                reject(Error(kind+' failed to mount'));
            },10000);
            observer.observe(document.body,{childList:true,subtree:true});
            [...document.querySelectorAll('.dialog-launch button')].find(b=>b.textContent.trim()==='Open '+kind).click();
        });
        const panel=face.closest('[data-neo-modal]');
        const start=performance.now();
        const elapsed=()=>performance.now()-start;
        let first, end, lastDraw=0, quiet=0;
        panel.addEventListener('animationend',e=>{
            if (e.target===panel && e.animationName==='neo-edge-enter') end=elapsed();
        });
        // animationend queues a final crop. An already enhanced canvas
        // can still be showing the preceding position at that event.
        const draws = new MutationObserver(()=>{ lastDraw=elapsed(); quiet=0; });
        draws.observe(face,{subtree:true,attributeFilter:['data-draws']});
        while (quiet<2) {
            await frame();
            if (elapsed()>10000) throw Error(kind+' failed to settle: '+face.dataset.glassMode);
            if (face.dataset.glassRenderer==='webgl-picture' && face.dataset.glassMode==='enhanced')
                first ??= elapsed();
            if (end && first) quiet++;
        }
        draws.disconnect();
        const canvas=face.querySelector('canvas');
        const result={first, end, settled:Math.max(first,end,lastDraw), draws:Number(canvas.dataset.draws),
            uploads:Number(canvas.dataset.textureUploads), duringEntry:first<end};
        [...panel.querySelectorAll('button')].find(b=>b.textContent.trim()==='Cancel').click();
        while (face.isConnected) {
            if (elapsed()>15000) throw Error(kind+' failed to close');
            await frame();
        }
        await frame();
        return result;
    },kind);
}

try {
    const pages={}, rows={};
    for (const [name,host] of Object.entries(builds)) {
        pages[name]=await prepare(host);
        await measure(pages[name]);
        rows[name]=[];
    }
    for (let i=0;i<rounds;i++) {
        const order=Object.keys(pages);
        for (const name of i%2 ? order.reverse() : order) {
            const sample=await measure(pages[name]);
            rows[name].push(sample);
            console.log(JSON.stringify({kind,name,round:i+1,...sample}));
        }
    }
    for (const [name,samples] of Object.entries(rows)) {
        const median=key=>{
            const sorted=samples.map(s=>s[key]).sort((a,b)=>a-b);
            return (sorted[Math.floor((rounds-1)/2)]+sorted[Math.floor(rounds/2)])/2;
        };
        console.log(JSON.stringify({kind,name,rounds,firstMs:median('first'),settledMs:median('settled'),
            duringEntry:samples.filter(s=>s.duringEntry).length,draws:median('draws'),uploads:median('uploads')}));
    }
} finally { await browser.close(); }
