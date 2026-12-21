import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';

const url=new URL('/experiments/glass/materials',process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179');
const output=process.env.MATERIAL_SCREENSHOTS;

test('material presets, browser portals, live optics and disposal',async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1320,height:920}});
    page.setDefaultTimeout(16000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const trigger=name=>page.locator('[data-popup="'+name+'"]');
    const shot=async name=>{
        if (!output) return;
        await mkdir(output,{recursive:true});
        await page.waitForTimeout(350);
        await page.screenshot({path:output+'/'+name+'.png'});
    };
    async function choose(name) {
        await page.locator('.lab-presets').getByRole('button',{name,exact:true}).click();
        await page.waitForSelector('[data-preset="'+name+'"].material-lab');
        if(name==='Liquid')await page.waitForSelector('.neo-glass-pill[data-glass-ready=true]');
        else await page.waitForFunction(()=>!document.querySelector('.neo-glass-pill[data-glass-ready]'));
    }
    try {
        await page.goto(url.href,{timeout:30000});
        await page.waitForSelector('.neo-glass-pill[data-glass-ready=true]');
        await shot('Liquid');
        // Check the painted layers. Slider values still update if the layout stylesheet is missing.
        const face=trigger('trip-select').locator('.neo-glass-surface');
        const light=page.getByRole('checkbox',{name:'Lighting enabled'});
        const paint=()=>face.evaluate(el=>{
            const bevel=getComputedStyle(el,'::before');
            return bevel.content==='none' ? null : [bevel.backgroundImage,bevel.boxShadow];
        });
        assert.equal(await paint(),null);
        await light.check();
        await page.waitForSelector('.material-lab[data-neo-lit=true]');
        const [wash,shadow]=await paint();
        assert.match(wash,/linear-gradient/);
        assert.match(shadow,/inset/);
        await page.locator('#light-angle').fill('135');
        await page.waitForFunction(()=>getComputedStyle(document.querySelector('.material-trigger .neo-glass-surface'),'::before').backgroundImage.includes('135deg'));
        assert.notEqual((await paint())[1],shadow);
        await page.locator('.light-reset').click();
        await page.waitForSelector('.material-lab[data-neo-lit=false]');
        assert.equal(await paint(),null);
        await page.getByText('More optics',{exact:true}).click();
        const rim=page.getByRole('slider',{name:'Rim',exact:true});
        const originalRim=await rim.inputValue();
        const highlights=await face.evaluate(el=>getComputedStyle(el).boxShadow);
        await rim.fill('0');
        await page.waitForFunction(()=>[...document.querySelectorAll('.material-trigger .neo-glass-surface')].every(el=>
            getComputedStyle(el).getPropertyValue('--glass-rim').trim()==='0%'));
        assert.notEqual(await face.evaluate(el=>getComputedStyle(el).boxShadow),highlights);
        assert.equal(await page.locator('.material-trigger [data-rim]:visible').count(),0);
        await rim.fill(originalRim);
        await page.getByText('More optics',{exact:true}).click();
        for(const name of ['trip-select','trip-menu','trip-details']) {
            const t=trigger(name);
            await t.focus();
            await t.press('Enter');
            await page.waitForSelector('.material-flight');
            await page.keyboard.press('Escape');
            await page.waitForFunction(name=>document.activeElement.dataset.popup===name &&
                document.activeElement.getAttribute('aria-expanded')==='false',name);
            await page.waitForSelector('.material-flight',{state:'detached'});
            console.log(name,'interrupted and focus restored');
        }
        await trigger('trip-select').click();
        await page.getByRole('option',{name:'East Pier'}).click();
        await page.locator('.trip-output').filter({hasText:'East Pier'}).waitFor();
        await trigger('trip-menu').click();
        await page.getByRole('menuitem',{name:'Bookmark'}).click();
        await page.locator('.trip-output').filter({hasText:'Saved'}).waitFor();
        await trigger('trip-details').click();
        await page.getByRole('checkbox',{name:'Bookmark this stop'}).waitFor();
        await shot('Guide');
        await page.keyboard.press('Escape');
        const notes=page.getByRole('textbox',{name:'Trip notes'});
        await notes.fill('Meet at the pier');
        for(const name of ['Classic','Sculpted','Frosted','Liquid']) {
            await choose(name);
            assert.equal(await notes.inputValue(),'Meet at the pier');
            assert.match(await page.locator('.trip-output').innerText(),/Saved.*East Pier/);
            if(name!=='Liquid') assert.equal(await page.locator('.neo-glass-webgl,filter[id^=neo-glass-lens]').count(),0);
            if(name==='Sculpted') {
                await page.getByRole('slider',{name:'Bevel size'}).fill('12');
                await page.waitForFunction(()=>getComputedStyle(document.querySelector('.lab-composer')).getPropertyValue('--neo-bevel')==='12px');
            }
            if (name!=='Liquid') await shot(name);
        }
        await page.getByLabel('Quality').selectOption('advanced');
        await page.waitForFunction(()=>document.querySelectorAll('feDisplacementMap').length>=18);
        await page.getByLabel('Quality').selectOption('standard');
        await page.waitForFunction(()=>document.querySelectorAll('feDisplacementMap').length<=4);
        await page.getByRole('button',{name:'Dark mode'}).click();
        await page.waitForSelector('[data-palette=dark]');
        await shot('Dark');
        await page.emulateMedia({reducedMotion:'reduce'});
        await trigger('trip-details').click();
        await page.waitForSelector('.trip-details[data-state=open]');
        await page.waitForTimeout(100);
        assert.equal(await page.locator('.material-flight').count(),0);
        await page.keyboard.press('Escape');
        await page.setViewportSize({width:390,height:844});
        await page.evaluate(()=>window.scrollTo(0,0));
        await shot('Mobile');
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        await page.getByRole('link',{name:'Notes',exact:true}).click();
        await page.waitForSelector('a[href$="#notes"][aria-current=location]');
        await page.waitForURL("**/experiments/glass/materials#notes");
        await page.emulateMedia({forcedColors:'active'});
        await page.waitForSelector('.neo-glass-pill[data-glass-mode=solid]');
        await page.emulateMedia({forcedColors:'none'});
        await page.waitForSelector('.neo-glass-pill[data-glass-mode=enhanced]');
        await page.locator('.lab-foot a').click();
        await page.waitForURL('**/components/select');
        await page.waitForSelector('filter[id^=neo-glass-lens],.material-flight,.neo-glass-webgl',{state:'detached'});
        await page.goBack();
        await page.waitForSelector('.neo-glass-pill[data-glass-ready=true]');
        assert.equal(await page.locator('.neo-glass-pill').count(),1);
        assert.deepEqual(errors,[]);
    } finally {await browser.close()}
});
