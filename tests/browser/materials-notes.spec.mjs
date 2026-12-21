import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';

const url=new URL('/experiments/glass/notes',process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179');
const output=process.env.MATERIAL_SCREENSHOTS;

test('Notes keeps the light on both portal levels, supports keyboard and touch and preserves drafts',async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined});
    try {
        for (const width of [1024,390]) {
            const touch=width<600;
            const page=await browser.newPage({viewport:{width,height:850},isMobile:touch,hasTouch:touch,deviceScaleFactor:touch?2:1});
            page.setDefaultTimeout(18000);
            const errors=[];
            page.on('pageerror',e=>errors.push(e.message));
            const role=(type,name)=>page.getByRole(type,{name,exact:true});
            const more=role('button','Note actions');
            const recent=role('menuitem','Recent Notes');
            const open=async()=>{
                await page.waitForSelector('.note-more[data-state=closed]');
                if(touch) { await more.tap(); await recent.tap(); }
                else { await more.press('Enter'); await recent.press('ArrowRight'); }
                await role('menuitem','Weekend plans').waitFor();
            };
            const shot=async suffix=>{
                if (!output) return;
                await mkdir(output,{recursive:true});
                await page.screenshot({path:output+'/notes-'+width+'-'+suffix+'.png'});
            };
            await page.goto(url.href);
            await page.waitForSelector('.note-app[data-preset=Liquid]');
            await open();
            const panels=page.locator('.note-popup[data-state=open] .note-menu');
            await page.waitForFunction(()=>document.querySelectorAll('.note-popup[data-state=open]').length===2);
            const layers=await panels.evaluateAll(els=>els.map(el=>{
                const {left,right}=el.getBoundingClientRect(), css=getComputedStyle(el);
                return {left,right,shadow:css.boxShadow,gradient:css.backgroundImage,blur:css.backdropFilter};
            }));
            assert.equal(layers.length,2);
            for(const layer of layers) {
                assert.ok(layer.left>=0 && layer.right<=width);
                assert.match(layer.gradient,/linear-gradient/);
                assert.match(layer.shadow,/inset/);
                assert.match(layer.blur,/blur/);
            }
            assert.notEqual(layers[0].shadow,layers[1].shadow);
            assert.ok(layers[1].right-layers[0].left<25);
            await shot('light');
            if(touch) await role('menuitem','Weekend plans').tap();
            else await role('menuitem','Weekend plans').press('Enter');
            await page.waitForFunction(()=>document.querySelector('.note-title').value==='Weekend plans');
            await more.waitFor();
            await page.locator('.note-popup[data-state=open]').waitFor({state:'hidden'});
            const editor=role('textbox','Note text');
            await editor.fill('Meet at the pier');
            await page.locator('.note-options summary').click();
            await role('checkbox','Dark mode').check();
            await page.locator('#note-tint').fill('62');
            await page.locator('#note-frost').fill('7');
            await page.locator('#light-angle').fill('135');
            await page.waitForSelector('.note-app[data-night=true]');
            await page.locator('.note-options summary').click();
            await open();
            await page.waitForFunction(()=>[...document.querySelectorAll('.note-popup[data-state=open] .note-menu')].every(el=>
                el.dataset.night==='true' && getComputedStyle(el).backgroundImage.includes('135deg') &&
                getComputedStyle(el).backdropFilter.includes('blur(7px)') &&
                getComputedStyle(el).backgroundColor.includes('0.62')));
            await shot('dark');
            await page.keyboard.press('Escape');
            await page.keyboard.press('Escape');
            await page.waitForFunction(()=>!document.querySelector('.note-popup[data-state=open]'));
            await page.locator('.note-options summary').click();
            await role('button','Reset surface').click();
            await page.waitForFunction(()=>getComputedStyle(document.querySelector('.note-strip')).backdropFilter.includes('blur(18px)'));
            assert.equal(await page.locator('#note-tint').inputValue(),'85');
            assert.equal(await page.locator('#light-angle').inputValue(),'340');
            assert.equal(await page.locator('#light-bevel').inputValue(),'9');
            assert.equal(await role('checkbox','Dark mode').isChecked(),true);
            await page.locator('.note-options summary').click();
            assert.equal(await editor.inputValue(),'Meet at the pier');
            await page.emulateMedia({forcedColors:'active'});
            assert.equal(await page.locator('.note-strip').evaluate(el=>getComputedStyle(el).backdropFilter),'none');
            await page.emulateMedia({forcedColors:'none'});
            await role('link','Back to Materials').click();
            await page.waitForSelector('.material-lab');
            await page.waitForSelector('.note-popup',{state:'detached'});
            await role('link','Notes playground').click();
            await more.waitFor();
            assert.deepEqual(errors,[]);
            await page.close();
        }
    } finally {await browser.close();}
});
