// Point NEOUI_DEMO_URL at either published demo host.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';

let browser;
before(async () => {
    browser = await (process.env.NEOUI_BROWSER_ENGINE === 'webkit' ? webkit.launch() :
        chromium.launch({executablePath:process.env.CHROMIUM, args:['--enable-unsafe-swiftshader']}));
});
after(async () => browser?.close());

for (const mode of ['blazor', 'browser']) {
    test('Liquid ' + mode + ' keyboard, selected option and focus across repeated opens', async () => {
        const page = await browser.newPage({viewport:{width:1100,height:820}});
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const url = process.env.NEOUI_DEMO_URL ?? 'http://localhost:5000';
        try {
            const origin = new URL(url).origin;
            await page.route('**/*', route => new URL(route.request().url()).origin === origin
                ? route.continue() : route.abort());
            await page.goto(url+'/experiments/neoui/benchmark?preset=liquid&interaction='+mode,{timeout:90000});
            await page.locator('[data-host][data-interaction]').waitFor({timeout:90000});
            await page.locator('.store-bar [data-glass-renderer]').first().waitFor();
            const profile = page.getByRole('button',{name:'Store profile'});
            await profile.click();
            await page.waitForFunction(()=>document.activeElement?.closest('[role=menu]'));
            // First-open dismissal without waiting for a second keyboard-ready signal.
            await page.keyboard.press('Escape');
            await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Store profile');
            await page.locator('main > label select').selectOption('settings');
            const trigger = page.locator('.store-settings [role=combobox]');
            const list = page.locator('[role=listbox]');
            await trigger.waitFor();
            // Count imperative listbox focus calls independently of focus events.
            // Calling focus on an already focused element can still force layout.
            await list.evaluate(el=>{
                const focus = el.focus.bind(el);
                el.focusCalls = 0;
                el.focus = options => { el.focusCalls++; focus(options); };
            });
            await page.waitForFunction(()=>document.querySelector('[role=listbox]')?.getAttribute('aria-hidden')==='true');
            const active = async text => page.waitForFunction(expected=>{
                const list = document.activeElement;
                const item = document.getElementById(list?.getAttribute('aria-activedescendant'));
                return list?.role==='listbox' && list.contains(item) && item.textContent.trim()===expected;
            },text);
            for (const commit of [false,true]) {
                await trigger.click();
                await active('Weekly');
                const [anchor,popup] = await Promise.all([trigger.boundingBox(),list.boundingBox()]);
                assert.ok(Math.abs(anchor.width-popup.width)<2,'listbox matches the trigger');
                const calls = await list.evaluate(el=>el.focusCalls);
                await page.keyboard.press('End');
                await active('Off');
                await page.keyboard.press('Home');
                await active('Daily');
                // Hover shares the keyboard cursor. It must neither commit a
                // choice nor leave a second row highlighted on a mounted list.
                for (const text of ['Weekly','Daily']) {
                    await page.getByRole('option',{name:text,exact:true}).hover();
                    await active(text);
                    assert.deepEqual(await list.locator('[role=option][data-focused=true]').allTextContents()
                        .then(values=>values.map(value=>value.trim())),[text]);
                    assert.equal(await page.locator('[data-schedule]').getAttribute('data-schedule'),'Weekly');
                }
                assert.equal(await list.evaluate(el=>el.focusCalls),calls,'navigation keeps listbox focus');
                await page.keyboard.press(commit?'Enter':'Escape');
                await list.waitFor({state:'hidden'});
                await page.waitForFunction(()=>document.activeElement?.role==='combobox');
                const expected = commit?'Daily':'Weekly';
                await page.waitForFunction(value=>document.querySelector('[data-schedule]')?.dataset.schedule===value,expected);
                assert.equal((await trigger.innerText()).trim(),expected);
            }
            await trigger.click();
            await active('Daily');
            await page.locator('#store-name').click();
            await list.waitFor({state:'hidden'});
            assert.equal(await page.evaluate(()=>document.activeElement.id),'store-name');
            assert.deepEqual(errors,[]);
        } finally { await page.close(); }
    });
}
