// Compare two adapters on the same browser and machine. Dispatch one motion
// sample per animation frame after pickup. This measures browser frame spacing,
// not end-to-end touch latency or hardware energy usage.
import {chromium, webkit} from 'playwright';
import assert from 'node:assert/strict';

const host = process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179';
const wk = process.env.NEOUI_WEBKIT === '1';
const browser = wk ? await webkit.launch({executablePath:webkit.executablePath()}) :
    await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
try {
    const page = await browser.newPage({viewport:{width:1240,height:850}});
    await page.route('https://**/*',r=>r.abort());
    for (const raw of [true,false]) {
        const scope = raw ? '.camera' : '.studio-fields';
        await page.goto(host+(raw ? '/experiments/glass/interactions/?demo=controls' : '/experiments/neoui?demo=fields'));
        await page.waitForSelector(raw ? '[data-controls-ready] .camera-heart [data-glass-ready]' : 'neo-field-face[data-ready]');
        for (const type of ['switch','slider']) {
            const field = page.locator(scope).getByRole(type).first();
            const box = await field.boundingBox();
            const x = box.x+box.width*.6, y = box.y+box.height/2;
            await field.evaluate(el=>el.addEventListener('pointerdown',e=>window.testPointer=e.pointerId,{once:true}));
            await page.mouse.move(x,y);
            await page.mouse.down();
            await page.mouse.move(x-12,y);
            await page.waitForSelector(scope+' [style*="neo-selection-"]');
            await page.waitForTimeout(650);
            const result = await field.evaluate(async (el,{type,x,y})=>{
                const frame = ()=>new Promise(requestAnimationFrame);
                const times = [];
                const maps = () => [...document.querySelectorAll('filter[id^=neo-selection-] feImage')];
                const ids = maps();
                let uploads = 0;
                const observer = new MutationObserver(records=>uploads+=records.length);
                for (const image of ids) observer.observe(image,{attributeFilter:['href']});
                let prev = await frame();
                for (let i=0;i<90;i++) {
                    const dx = Math.sin(i*.18);
                    if (type==='slider') {
                        el.value = Math.round(50+30*dx);
                        el.dispatchEvent(new Event('input',{bubbles:true}));
                    } else {
                        el.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,buttons:1,pointerId:window.testPointer,
                            isPrimary:true,clientX:x-12+12*dx,clientY:y}));
                    }
                    const now = await frame();
                    times.push(now-prev);
                    prev = now;
                }
                observer.disconnect();
                times.sort((a,b)=>a-b);
                return {p50:times[45],p95:times[85],uploads,stable:ids.length>0 && ids.length===maps().length && ids.every(im=>im.isConnected)};
            },{type,x,y});
            await page.mouse.up();
            console.log(wk?'WebKit':'Chromium',raw?'raw':'provider',type,JSON.stringify(result));
            assert.equal(result.uploads,0);
            assert.equal(result.stable,true);
        }
    }
} finally {await browser.close();}
