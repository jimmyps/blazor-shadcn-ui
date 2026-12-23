// Capture the same controls on the original lab and the integrated build.
// Compare the two MATERIAL_SCREENSHOTS folders with diff -qr.
import {chromium, webkit} from 'playwright';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';

const dir = process.env.MATERIAL_SCREENSHOTS;
if (!dir) throw new Error('Set MATERIAL_SCREENSHOTS to a directory for this build.');
await mkdir(dir, {recursive:true});
const base = process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179';
for (const [engine,key] of [[chromium,'cr'],[webkit,'wk']]) {
    const browser = await engine.launch(engine === webkit
        ? {executablePath:webkit.executablePath()}
        : {executablePath:process.env.CHROMIUM || undefined, args:['--enable-unsafe-swiftshader']});
    try {
        const page = await browser.newPage({viewport:{width:1260,height:840},deviceScaleFactor:1.5});
        const errors = [];
        page.on('pageerror', e=>errors.push(e.message));
        for (const [query, selector, name] of [
            ['','.press-scene button:nth-child(2)','button'], ['?demo=controls','.camera-heart','toggle']
        ]) {
            await page.goto(base+'/experiments/glass/interactions/'+query);
            const target = page.locator(selector);
            await target.locator('[data-glass-ready]').waitFor();
            await page.evaluate(()=>document.fonts.ready);
            for (const mode of ['light','dark']) {
                if (mode==='dark') await page.locator('.lab-palette').click();
                await page.locator('.interaction-lab[data-palette='+mode+']').waitFor();
                await page.mouse.move(2,2);
                await page.waitForTimeout(780);
                const r = await target.boundingBox();
                const clip = {x:Math.floor(r.x)-12,y:Math.floor(r.y)-12,width:Math.ceil(r.width)+24,height:Math.ceil(r.height)+24};
                const take = phase=>page.screenshot({clip,path:dir+'/'+[key,name,mode,phase].join('-')+'.png'});
                await take('rest');
                await page.mouse.move(r.x+r.width/2,r.y+r.height/2);
                await page.mouse.down();
                await page.mouse.move(r.x+r.width*.78,r.y+r.height*.45);
                await target.locator('[data-pressed]').waitFor();
                // Wait for the pose, including the last spring frame on busy WebKit runs.
                await page.waitForFunction(el=>{
                    const pose=el.style.getPropertyValue('--press-transform');
                    window.samePose = pose && pose===window.lastPose ? window.samePose+1 : 0;
                    window.lastPose=pose;
                    return window.samePose>=5;
                },await target.elementHandle());
                await take('drag');
                await page.mouse.move(2,2);
                await page.mouse.up();
                await page.waitForFunction(el=>!el.style.getPropertyValue('--press-transform'),await target.elementHandle());
            }
        }
        assert.deepEqual(errors,[]);
    } finally { await browser.close(); }
}
