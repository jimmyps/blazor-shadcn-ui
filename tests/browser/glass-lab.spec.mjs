import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const url=new URL('/experiments/glass',process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179');
test('original glass routes and persistent provider',async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1200,height:840}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(18000);
    const button=name=>page.getByRole('button',{name,exact:true});
    try {
        await page.goto(url.href);
        await page.waitForSelector('.neo-glass-pill[data-glass-ready=true]');
        await page.getByRole('button',{name:/Enhanced glass/}).click();
        await page.waitForSelector('.landscape [data-glass-renderer=webgl-picture]');
        await page.waitForSelector('.neo-glass-pill[data-glass-mode=enhanced]');
        await page.locator('.glass-settings summary').click();
        await page.locator('#glass-quality').selectOption('standard');
        await page.locator('.glass-settings summary').click();
        await page.locator('.glass-header a[href$="/material"]').click();
        await page.waitForSelector('.lab-material-page');
        await button('Record visit').click();
        const cycle=button('Cycle material');
        await cycle.focus();
        for(const preset of ['Sculpted','Frosted','Liquid','Classic','Sculpted']) {
            await cycle.press('Space');
            await page.locator('.lab-material-page > output').filter({hasText:preset+' · Visits recorded: 1'}).waitFor();
            assert.equal(await cycle.evaluate(e=>e===document.activeElement),true);
            if (preset==='Liquid') await page.waitForSelector('neo-material-face[data-glass-ready=true]');
            if (preset==='Sculpted') assert.match(await cycle.evaluate(e=>getComputedStyle(e).backgroundImage),/gradient/);
        }
        await page.locator('#light-offset').fill('9');
        await page.locator('#light-shadow-intensity').fill('150');
        await page.locator('a[href$="/materials"]').click();
        await page.waitForSelector('.material-lab[data-preset=Sculpted]');
        await page.waitForFunction(()=>getComputedStyle(document.querySelector('.lab-composer')).getPropertyValue('--neo-offset')==='9px');
        assert.equal(await page.locator('#light-shadow-intensity').inputValue(),'150');
        await button('Liquid').click();
        await page.waitForSelector('.neo-glass-pill[data-glass-ready=true]');
        await page.locator('.lab-brand').click();
        await page.waitForSelector('.glass-settings');
        await page.locator('.glass-settings summary').click();
        await page.locator('a[href$="/lighting"]').click();
        await page.waitForSelector('.light-study');
        const shadow=()=>page.locator('.light-composer').evaluate(el=>getComputedStyle(el).boxShadow);
        const original=await shadow();
        await page.locator('#light-shadow-intensity').fill('0');
        const waitShadow = same => page.waitForFunction(([value, same]) =>
            (getComputedStyle(document.querySelector('.light-composer')).boxShadow === value) === same,
            [original, same]);
        await waitShadow(false);
        await page.locator('.light-reset').click();
        await waitShadow(true);
        await page.locator('#light-entry').fill('Hello again');
        await page.getByText('2 words').waitFor();
        assert.deepEqual(errors,[]);
    }finally{await browser.close()}
});
