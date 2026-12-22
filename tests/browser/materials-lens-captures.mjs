// Run once against each release, with a different MATERIAL_SCREENSHOTS directory.
// Keep browser versions, viewport, device scale and pointer positions identical.
import {chromium, webkit} from 'playwright';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';

const dir = process.env.MATERIAL_SCREENSHOTS;
if (!dir) throw new Error('Set MATERIAL_SCREENSHOTS to a directory for this build.');
await mkdir(dir, {recursive:true});
const wk = process.env.NEOUI_WEBKIT === '1';
const url = new URL('/experiments/glass/interactions/', process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179');
const browser = wk ? await webkit.launch({executablePath:webkit.executablePath()}) :
    await chromium.launch({executablePath:process.env.CHROMIUM || undefined, args:['--enable-unsafe-swiftshader']});

try {
    const page = await browser.newPage({viewport:{width:1240,height:850}, deviceScaleFactor:1.5});
    const errors = [];
    page.on('pageerror', e=>errors.push(e.message));
    // The spring scheduler can take more frames on a busy software renderer.
    // Wait for the pose and CSS color transition to settle before reading pixels.
    const settle = async () => {
        // A busy WebKit process may pause past the spring clock's inactivity
        // threshold. Require three consecutive idle animation frames.
        await page.evaluate(()=>{ window.idleFrames = 0; });
        await page.waitForFunction(()=>{
            const busy = window.isSpringing() || document.getAnimations().some(a=>
                a.playState==='running' && a.effect.getTiming().iterations!==Infinity);
            window.idleFrames = busy ? 0 : window.idleFrames + 1;
            return window.idleFrames >= 3;
        });
    };
    const studies = {
        selection: [['nav','.stop-nav',.36,.55], ['segment','.view-switch',.25,.66]],
        controls: [['grid','.grid-switch',.33,.66], ['slider','.exposure-rail',.52,.67]]
    };
    for (const [demo, controls] of Object.entries(studies)) {
        await page.goto(url.href+'?demo='+demo);
        await page.waitForSelector(demo==='selection' ? '.stop-nav[data-selection-ready]' :
            '[data-controls-ready] .camera-heart [data-glass-ready]');
        await page.evaluate(async()=>{
            await document.fonts.ready;
            window.isSpringing = (await import('/_content/NeoUI.Demo.Shared/glass/spring.js')).springing;
        });
        for (const palette of ['light','dark']) {
            if (palette==='dark') await page.locator('.lab-palette').click();
            await page.waitForSelector('.interaction-lab[data-palette='+palette+']');
            await page.waitForTimeout(600);
            for (const [name,selector,from,to] of controls) {
                const bar = page.locator(selector);
                const box = await bar.boundingBox();
                const move = fraction=>page.mouse.move(box.x+fraction*box.width,box.y+box.height/2);
                await move(from);
                await page.mouse.down();
                await move(to);
                await bar.locator('.neo-glass-active[data-glass-renderer], [style*="neo-selection-"]').first().waitFor();
                await settle();
                const clip = {x:Math.floor(box.x-22),y:Math.floor(box.y-18),
                    width:Math.ceil(box.width+44),height:Math.ceil(box.height+36)};
                const file = (wk?'wk':'chr')+'-'+palette+'-'+name+'.png';
                await page.screenshot({path:dir+'/'+file,clip});
                await page.mouse.up();
                await settle();
            }
        }
    }
    assert.deepEqual(errors,[]);
} finally { await browser.close(); }
