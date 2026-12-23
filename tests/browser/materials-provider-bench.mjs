// Run against both releases with the same browser, viewport and software GPU.
// A real down/up brackets a repeatable stream of one pointer move per frame.
import {chromium, webkit} from 'playwright';
import assert from 'node:assert/strict';

const frames = Number(process.env.MATERIAL_FRAMES || 90);
assert(Number.isInteger(frames) && frames >= 30);
const base = process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179';
for (const engine of process.env.NEOUI_WEBKIT === '1' ? [webkit] : [chromium, webkit]) {
    const browser = await engine.launch(engine === webkit
        ? {executablePath:webkit.executablePath()}
        : {executablePath:process.env.CHROMIUM || undefined, args:['--enable-unsafe-swiftshader']});
    try {
        const page = await browser.newPage({viewport:{width:1260,height:840}});
        for (const [name, query, selector] of [
            ['Button','','.press-scene button:nth-child(2)'], ['Toggle','?demo=controls','.camera-heart']
        ]) {
            await page.goto(base+'/experiments/glass/interactions/'+query);
            const target = page.locator(selector);
            await target.locator('[data-glass-ready]').waitFor();
            await page.waitForTimeout(700);
            const r = await target.boundingBox();
            await page.mouse.move(r.x+r.width/2,r.y+r.height/2);
            await target.evaluate(el=>el.addEventListener('pointerdown',e=>window.contactId=e.pointerId,{once:true}));
            await page.mouse.down();
            await target.locator('[data-pressed]').waitFor();
            const data = await target.evaluate(async (el, frames) => {
                const face=el.querySelector('[data-glass-ready]'), surface=face.firstElementChild;
                const rect=el.getBoundingClientRect();
                const box=Element.prototype.getBoundingClientRect;
                let reads=0, writes=0;
                Element.prototype.getBoundingClientRect=function() {
                    if (el.contains(this)) reads++;
                    return box.call(this);
                };
                const stats=()=>[surface.style.backdropFilter, ...Array.from(surface.querySelectorAll('canvas'),
                    c=>[c.dataset.textureUploads,c.dataset.draws])];
                const observer=new MutationObserver(records=>writes+=records.length);
                const times=[];
                let start, last, changed=false;
                for(let i=0;i<=frames+12;i++) {
                    const now=await new Promise(requestAnimationFrame);
                    if(i===12) {
                        reads=0;
                        start=stats();
                        observer.observe(surface,{subtree:true,childList:true,attributes:true});
                    }
                    if(i>12) times.push(now-last);
                    last=now;
                    window.dispatchEvent(new PointerEvent('pointermove',{
                        pointerId:window.contactId,isPrimary:true,pointerType:'mouse',buttons:1,
                        clientX:rect.left+rect.width*(.5+.35*Math.sin(i*.15)),clientY:rect.top+rect.height*.5
                    }));
                    changed ||= el.style.getPropertyValue('--press-transform').includes('scale');
                }
                observer.disconnect();
                Element.prototype.getBoundingClientRect=box;
                times.sort((a,b)=>a-b);
                return {renderer:face.dataset.glassRenderer, changed, reads, writes,
                    stable:JSON.stringify(start)===JSON.stringify(stats()),
                    frames,p50:+times[Math.floor(frames*.5)].toFixed(2),p95:+times[Math.floor(frames*.95)].toFixed(2)};
            },frames);
            await page.mouse.move(2,2);
            await page.mouse.up();
            await page.waitForFunction(el=>!el.style.getPropertyValue('--press-transform'),await target.elementHandle());
            const idle = await target.evaluate(async el=>{
                let writes=0;
                const observer=new MutationObserver(records=>writes+=records.length);
                observer.observe(el,{attributes:true,subtree:true,childList:true});
                await new Promise(resolve=>setTimeout(resolve,500));
                observer.disconnect();
                return writes;
            });
            console.log(JSON.stringify({engine:engine.name(),name,...data,idle}));
            assert(data.changed && data.stable && data.reads===0 && data.writes===0 && idle===0);
        }
    } finally { await browser.close(); }
}
