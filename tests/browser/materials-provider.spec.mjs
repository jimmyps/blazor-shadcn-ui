import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium, webkit} from 'playwright';

const base = process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179';
const wk = process.env.NEOUI_WEBKIT === '1';
const launch = () => wk ? webkit.launch({executablePath:webkit.executablePath()}) :
    chromium.launch({executablePath:process.env.CHROMIUM || undefined, args:['--enable-unsafe-swiftshader']});

test('ordinary gallery controls follow the theme, preserve state and release Liquid', async () => {
    const browser = await launch();
    try {
        const page = await browser.newPage({viewport:{width:1360,height:900}});
        page.setDefaultTimeout(30000);
        await page.route(/^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com)\//,r=>r.abort());
        const errors = [], requests = [];
        page.on('pageerror', e=>errors.push(e.message));
        page.on('request', r=>{ if (r.url().includes('/NeoUI.Blazor/glass/')) requests.push(r.url()); });
        const button = name => page.getByRole('button',{name,exact:true}).first();
        async function open() {
            // Use the existing local copy in the offline test environment.
            await page.evaluate(async () => { window.FloatingUIDOM ??= await import('/_content/NeoUI.Demo.Shared/glass/vendor/floating-dom.js'); });
            await button('Change theme').click();
            await page.getByText('Styles & Layout',{exact:true}).click();
        }
        const choose = async name => {
            const option = page.getByRole('group',{name:'Material',exact:true}).getByRole('button',{name,exact:true});
            await option.click();
            await page.getByRole('group',{name:'Material',exact:true}).getByRole('button',{name,pressed:true,exact:true}).waitFor();
        };
        await page.goto(base+'/components/button');
        const target = button('Destructive');
        await target.waitFor();
        await open();
        assert.deepEqual(requests,[]);
        // Server prerender is replaced during hydration. The open popover proves interactivity.
        await target.evaluate(el=>window.initialButton=el);
        assert.equal(await target.getAttribute('data-neo-material'),null);
        for (const mode of ['Sculpted','Frosted']) {
            await choose(mode);
            await page.waitForFunction(([button, mode])=>button.dataset.neoMaterial===mode,[await target.elementHandle(),mode]);
            assert.equal(await target.locator('neo-material-face').count(),0);
        }
        assert(!requests.some(url=>url.endsWith('.js')));
        await choose('Liquid');
        const face = target.locator('neo-material-face[data-glass-ready]');
        await face.waitFor();
        assert.equal(await face.getAttribute('data-glass-mode'),wk?'frost':'enhanced');
        assert(await target.evaluate(el=>window.initialButton===el));
        assert(await button('Default Disabled').isDisabled());
        assert.equal(await target.locator('neo-material-face[inert][aria-hidden=true]').count(),1);
        assert.equal(await page.evaluate(()=>localStorage.getItem('neoMaterial')),'Liquid');
        const mode = page.getByLabel('Toggle dark mode').first();
        const lamp = () => face.evaluate(el=>getComputedStyle(el.firstElementChild,'::before').opacity);
        const profile = () => face.evaluate(el=>{
            const css = getComputedStyle(el);
            return ['tint','rim','rim-width','frost','press-intensity'].map(k=>css.getPropertyValue('--neo-liquid-'+k).trim());
        });
        const overlayTints = () => face.evaluate(el=>{
            const css = getComputedStyle(el);
            return ['panel','dialog'].map(k=>css.getPropertyValue('--neo-liquid-'+k+'-tint').trim());
        });
        assert.deepEqual(await overlayTints(),['80%','80%']);
        assert.deepEqual(await profile(),['35%','35%','10px','4px','72%']);
        assert.equal(await lamp(),'0');
        await mode.click();
        await page.waitForSelector('html.dark');
        assert.deepEqual(await overlayTints(),['80%','80%']);
        assert.deepEqual(await profile(),['58%','32%','10px','4px','30%']);
        assert.equal(await lamp(),'0');
        await mode.click();
        await page.waitForSelector('html:not(.dark)');
        assert.equal(await lamp(),'0');
        await page.keyboard.press('Escape');
        await page.goto(base+'/components/toggle');
        const basic = page.locator('div:has(> p:text("Pressed:")) > button[aria-pressed]').first();
        await basic.locator('[data-glass-ready]').waitFor();
        await basic.press('Space');
        await page.getByText('Pressed: True',{exact:true}).waitFor();
        assert.equal(await basic.getAttribute('aria-pressed'),'true');
        assert.equal(await basic.evaluate(el=>getComputedStyle(el).getPropertyValue('--glass-tint').trim()),'70%');
        assert(await basic.evaluate(el=>el===document.activeElement));
        await open();
        await choose('Classic');
        await page.waitForFunction(()=>!document.querySelector('neo-material-face,filter[id^="neo-glass-lens"]'));
        assert.equal(await basic.getAttribute('aria-pressed'),'true');
        await choose('Liquid');
        await basic.locator('[data-glass-ready]').waitFor();
        assert.equal(await basic.locator('.neo-glass-surface').count(),1);
        assert.deepEqual(errors,[]);
    } finally { await browser.close(); }
});

test('light values, partial dark overrides and subtree motion compose without remounts', async () => {
    const browser = await launch();
    try {
        const page = await browser.newPage({viewport:{width:1360,height:900}});
        page.setDefaultTimeout(30000);
        await page.route(/^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com)\//,r=>r.abort());
        await page.addInitScript(()=>localStorage.setItem('neoMaterial','Liquid'));
        await page.goto(base+'/components/button');
        const target = page.locator('button[data-neo-variant=Secondary]').first();
        await target.locator('[data-glass-ready]').waitFor();
        await page.addStyleTag({content:`
            :root { --neo-liquid-lighting:0; --neo-liquid-tint:43%; --neo-liquid-rim-width:6px; --neo-liquid-press-mouse-grow:10; }
            :root.dark { --neo-liquid-lighting:1; --neo-liquid-rim-width:0px; }
            .quiet-zone { --neo-liquid-press-mouse-grow:0; --neo-liquid-tint:23%; }`});
        const values = () => target.evaluate(el => {
            const surface = el.querySelector('.neo-glass-surface');
            return [getComputedStyle(el).getPropertyValue('--glass-tint').trim(),
                getComputedStyle(surface,'::before').opacity, surface.parentElement.dataset.glassMode];
        });
        await target.evaluate(el=>window.originalFace=el.firstElementChild);
        await page.evaluate(()=>document.documentElement.classList.add('dark'));
        await target.locator('[data-glass-mode=frost]').waitFor();
        assert.deepEqual(await values(),['43%','1','frost']);
        await page.evaluate(()=>document.documentElement.classList.remove('dark'));
        if (!wk) await target.locator('[data-glass-mode=enhanced]').waitFor();
        assert.deepEqual(await values(),['43%','0',wk?'frost':'enhanced']);
        await target.evaluate(el=>el.parentElement.classList.add('quiet-zone'));
        assert.equal((await values())[0],'23%');
        const other = page.locator('button[data-neo-variant=Default]').filter({hasText:'Small'}).first();
        assert.equal(await other.evaluate(el=>getComputedStyle(el).getPropertyValue('--neo-liquid-press-mouse-grow').trim()),'10');
        const hold = async button => {
            await button.focus();
            await page.keyboard.down('Space');
            await button.locator('[data-pressed]').waitFor();
            if (button === other) await page.waitForFunction(el=>el.style.getPropertyValue('--press-transform').includes('scale'),await button.elementHandle());
            else await page.waitForTimeout(320);
            const pose = await button.evaluate(el=>el.style.getPropertyValue('--press-transform'));
            await page.keyboard.up('Space');
            return pose;
        };
        assert.equal(await hold(target),'');
        assert.match(await hold(other),/scale/);
        assert(await target.evaluate(el=>el.firstElementChild===window.originalFace));
        if (!wk) {
            await target.evaluate(el=>el.parentElement.style.setProperty('--neo-liquid-renderer','css'));
            await target.locator('[data-glass-mode=frost]').waitFor();
            await target.evaluate(el=>el.parentElement.style.removeProperty('--neo-liquid-renderer'));
            await target.locator('[data-glass-mode=enhanced]').waitFor();
            await page.emulateMedia({forcedColors:'active'});
            await target.locator('[data-glass-mode=solid]').waitFor({state:'attached'});
        }
    } finally { await browser.close(); }
});

test('unmodified galleries use a single face per eligible bar, including optional selection',async()=>{
    const browser = await launch();
    try {
        const page = await browser.newPage({viewport:{width:1280,height:900}});
        await page.route('https://**/*',r=>r.abort());
        await page.addInitScript(()=>localStorage.setItem('neoMaterial','Liquid'));
        await page.goto(base+'/components/bottom-nav');
        const bar = page.locator('[data-neo-selection=nav][data-selection-ready]').first();
        await bar.waitFor();
        assert.equal(await bar.locator('neo-material-face').count(),1);
        await bar.getByRole('button',{name:'Search'}).click();
        await bar.locator('[aria-label=Search][aria-current=page]').waitFor();
        await page.goto(base+'/components/toggle-group');
        const group = page.locator('[data-neo-selection=segments][data-selection-ready]').first();
        await group.waitFor();
        assert.equal(await group.locator('neo-material-face').count(),1);
        assert.equal(await page.locator('[data-neo-selection=segments]').count(),1);
        const first = group.getByRole('radio').first();
        await first.click();
        await group.locator('.neo-glass-active').waitFor({state:'hidden'});
        await first.click();
        await group.locator('.neo-glass-active').waitFor();
        assert.equal(await first.getAttribute('aria-checked'),'true');
        assert.equal(await group.evaluate(el=>getComputedStyle(el).getPropertyValue('--neo-liquid-adaptive-contrast').trim()),'0');
    } finally { await browser.close(); }
});

test('SelectionIndicator yields to Liquid segments and tabs and resumes on a live material change', async () => {
    const browser = await launch();
    try {
        const page = await browser.newPage({viewport:{width:1360,height:960}});
        await page.route('https://**/*',r=>r.abort());
        const errors = [];
        page.on('pageerror',e=>errors.push(e.message));
        await page.goto(base+'/components/selection-indicator');
        const group = page.locator('[role=group]:has(> button[role=radio]):has(> [data-selection-indicator])').first();
        const indicator = group.locator(':scope > [data-selection-indicator]');
        const tabs = page.locator('[role=tablist] > [data-selection-indicator]').first();
        await group.scrollIntoViewIfNeeded();
        await page.waitForFunction(el=>el.style.opacity==='1',await indicator.elementHandle());
        await page.evaluate(async()=>{window.FloatingUIDOM ??= await import('/_content/NeoUI.Demo.Shared/glass/vendor/floating-dom.js');});
        await page.getByRole('button',{name:'Change theme',exact:true}).first().click();
        await page.getByText('Styles & Layout',{exact:true}).click();
        const select = name => page.getByRole('group',{name:'Material',exact:true}).getByRole('button',{name,exact:true}).click();
        for (const restore of ['Frosted','Classic']) {
            await select('Liquid');
            await group.locator('.neo-glass-active').waitFor();
            await indicator.waitFor({state:'hidden'});
            assert.equal(await indicator.evaluate(el=>el.hidden),true);
            await page.locator('[role=tablist][data-neo-selection=tabs] .neo-glass-active').first().waitFor();
            assert.equal(await tabs.evaluate(el=>getComputedStyle(el).display),'none');
            const index = restore==='Frosted' ? 2 : 1;
            const next = group.getByRole('radio').nth(index);
            await next.evaluate(el=>el.click());
            await page.waitForFunction(el=>el.getAttribute('aria-checked')==='true',await next.elementHandle());
            assert.equal(await indicator.evaluate(el=>el.style.opacity),'0');
            await select(restore);
            await tabs.waitFor();
            assert.equal(await page.locator('[role=tablist] .neo-glass-active').count(),0);
            await indicator.waitFor();
            await page.waitForFunction(el=>el.style.opacity==='1' &&
                el.offsetLeft===el.parentElement.querySelector('[aria-checked=true]').offsetLeft,await indicator.elementHandle());
            assert.equal(await group.locator('.neo-glass-active').count(),0);
        }
        assert.deepEqual(errors,[]);
    } finally { await browser.close(); }
});
