import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';

const url=new URL('/experiments/glass/notes',process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179');
const output=process.env.MATERIAL_SCREENSHOTS;

test('Notes keeps the Liquid rim on both portal levels without a lamp, supports keyboard and touch and preserves drafts',async()=>{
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
            await page.waitForSelector('.note-app[data-neo-lit=false] .note-search[style*="--neo-edge-filter"]');
            await open();
            const panels=page.locator('.note-popup[data-state=open] .note-menu');
            await page.waitForFunction(()=>document.querySelectorAll('.note-popup[data-state=open]').length===2);
            await page.waitForFunction(()=>document.querySelectorAll('.note-popup[data-state=open] .note-menu[style*="--neo-edge-filter"]').length===2);
            const layers=await panels.evaluateAll(els=>els.map(el=>{
                const {left,right}=el.getBoundingClientRect(), css=getComputedStyle(el);
                return {left,right,shadow:css.boxShadow,gradient:css.backgroundImage,blur:css.backdropFilter};
            }));
            assert.equal(layers.length,2);
            for(const layer of layers) {
                assert.ok(layer.left>=0 && layer.right<=width);
                assert.equal(layer.gradient,'none');
                assert.match(layer.shadow,/inset/);
                assert.match(layer.blur,/blur\(12px\).*neo-edge-/);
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
            const lamp=role('checkbox','Lighting enabled');
            assert.equal(await lamp.isChecked(),false);
            assert.equal(await page.locator('#note-tint').inputValue(),'26');
            await lamp.check();
            await page.waitForFunction(()=>getComputedStyle(document.querySelector('.note-strip')).backgroundImage.includes('340deg'));
            await lamp.uncheck();
            await role('checkbox','Dark mode').check();
            await page.waitForSelector('.note-app[data-night=true][data-neo-lit=true]');
            await page.waitForSelector('filter[id^=neo-edge-]',{state:'detached'});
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
            await page.waitForFunction(()=>getComputedStyle(document.querySelector('.note-strip')).backdropFilter.includes('blur(12px)'));
            assert.equal(await page.locator('#note-tint').inputValue(),'26');
            assert.equal(await page.locator('#light-angle').inputValue(),'340');
            assert.equal(await page.locator('#light-bevel').inputValue(),'9');
            assert.equal(await role('checkbox','Dark mode').isChecked(),true);
            await role('checkbox','Dark mode').uncheck();
            await page.waitForSelector('.note-app[data-night=false][data-neo-lit=false]');
            assert.equal(await lamp.isChecked(),false);
            await page.locator('.note-options summary').click();
            assert.equal(await editor.inputValue(),'Meet at the pier');
            await page.emulateMedia({forcedColors:'active'});
            assert.equal(await page.locator('.note-strip').evaluate(el=>getComputedStyle(el).backdropFilter),'none');
            await page.emulateMedia({forcedColors:'none'});
            await role('link','Back to Materials').click();
            await page.waitForSelector('.material-lab');
            await page.waitForSelector('.note-popup',{state:'detached'});
            await page.waitForSelector('filter[id^=neo-edge-]',{state:'detached'});
            await role('link','Notes playground').click();
            await more.waitFor();
            assert.deepEqual(errors,[]);
            await page.close();
        }
    } finally {await browser.close();}
});

test('Notes keeps its white rim without SVG and honors reduced transparency',async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined});
    try {
        const page=await browser.newPage({viewport:{width:390,height:844}});
        await page.addInitScript(()=>{
            const supports=CSS.supports.bind(CSS);
            CSS.supports=(...args)=>!String(args[1]).includes('neo-glass-native-probe') && supports(...args);
        });
        await page.goto(url.href);
        await page.waitForSelector('.note-more[data-state=closed]');
        await page.getByRole('button',{name:'Note actions'}).press('Enter');
        await page.getByRole('menuitem',{name:'Recent Notes'}).waitFor();
        const surfaces=page.locator('.app-glass:visible');
        const paint=()=>surfaces.evaluateAll(els=>els.map(el=>{
            const css=getComputedStyle(el);
            return [css.boxShadow,css.backdropFilter];
        }));
        const unlit=await paint();
        assert.equal(unlit.length,3);
        for (const [shadow,filter] of unlit) {
            assert.match(shadow,/inset/);
            assert.ok(filter.includes("blur(12px)"));
            assert.doesNotMatch(filter,/url/);
        }
        const cdp=await page.context().newCDPSession(page);
        await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-transparency',value:'reduce'}]});
        assert.deepEqual(await paint(),unlit.map(()=>['none','none']));
    } finally { await browser.close(); }
});
