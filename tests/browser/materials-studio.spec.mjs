import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium, webkit} from 'playwright';

const url = new URL('/experiments/neoui', process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179');
const wk = process.env.NEOUI_WEBKIT === '1';

test('component lab scopes NeoUI controls, palettes and per-material overrides', async () => {
    const browser = wk ? await webkit.launch({executablePath:webkit.executablePath()}) :
        await chromium.launch({executablePath:process.env.CHROMIUM || undefined, args:['--enable-unsafe-swiftshader']});
    try {
        const page = await browser.newPage({viewport:{width:1280,height:900}});
        await page.route(/^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com)\//,r=>r.abort());
        const errors = [];
        page.on('pageerror',e=>errors.push(e.message));
        const button = name => page.getByRole('button',{name,exact:true});
        const favorite = pressed => page.getByRole('button',{name:'Favorite',pressed}).waitFor();
        const scene = title => page.getByRole('heading',{name:title,exact:true}).waitFor();
        const token = (name,value) => page.waitForFunction(([name,value]) => {
            const buttons = document.querySelectorAll('.studio-scene button');
            return buttons.length === 4 && [...buttons].every(b=>getComputedStyle(b).getPropertyValue('--neo-'+name).trim() === value);
        },[name,value]);
        const faces = selectors => page.waitForFunction(s=>document.querySelectorAll('.studio-scene neo-material-face'+s).length === 4, selectors);
        const engine = name => faces('[data-glass-renderer="'+name+'"]');
        const mode = async name => {
            await button(name).click();
            await page.locator('.neo-studio[data-palette='+name.toLowerCase()+']').waitFor();
        };
        const choose = async name => {
            await button(name).click();
            await page.waitForFunction(name=>[...document.querySelectorAll('.studio-control')].every(b=>
                (b.dataset.neoMaterial || 'Classic') === name),name);
        };
        const initialRenderer = wk ? 'webgl-picture' : 'native-svg-backdrop';
        await page.goto(url.href);
        await engine(initialRenderer);
        const stored = () => page.evaluate(()=>localStorage.getItem('neoMaterial'));
        const original = await stored();
        await button('Favorite').press('Space');
        await favorite(true);
        await button('Next scene').click();
        await scene('Quiet coast');
        await favorite(false);
        await button('Previous scene').click();
        await scene('Stillwater');
        await favorite(true);
        await button('Play').click();
        await button('Pause').waitFor();
        await scene('Quiet coast');
        await button('Pause').click();
        await button('Play').waitFor();
        await button('Stillwater').click();
        await favorite(true);

        const tint = page.getByRole('slider',{name:'Tint',exact:true});
        await tint.fill('43');
        await token('liquid-tint','43%');
        await mode('Dark');
        await token('liquid-tint','58%');
        await token('liquid-lighting','1');
        await button('Use light value for Tint').click();
        await token('liquid-tint','43%');
        await tint.fill('33');
        await token('liquid-tint','33%');
        await page.locator('.studio-code summary').click();
        const code = page.getByRole('textbox',{name:'Theme CSS'});
        assert.match(await code.inputValue(),/:root \{[^}]*--neo-liquid-tint: 43%;[^}]*\}\s*:root.dark \{[^}]*--neo-liquid-tint: 33%;/);
        await button('Use light settings').click();
        await token('liquid-lighting','0');
        assert.doesNotMatch(await code.inputValue(),/:root.dark/);
        await mode('Light');
        await tint.fill('51');
        await token('liquid-tint','51%');
        await mode('Dark');
        await token('liquid-tint','51%');
        await button('Reset').click();
        await token('liquid-tint','58%');
        await mode('Light');
        await token('liquid-tint','51%');

        await choose('Frosted');
        await tint.fill('72');
        await token('frosted-tint','72%');
        await choose('Sculpted');
        await page.getByLabel('Lighting enabled').uncheck();
        await token('sculpted-lighting','0');
        await choose('Classic');
        assert.equal(await page.locator('neo-material-face').count(),0);
        await choose('Frosted');
        await token('frosted-tint','72%');
        await choose('Liquid');
        await favorite(true);
        await token('liquid-tint','51%');
        await engine(initialRenderer);
        await page.getByText('Refraction',{exact:true}).click();
        const renderer = page.getByRole('combobox',{name:'Renderer'});
        await renderer.selectOption({label:'CSS only'});
        await faces('[data-glass-mode=frost]');
        await page.getByLabel('CSS fallback frost').fill('17');
        await token('liquid-fallback-frost','17px');
        await renderer.selectOption({label:'WebGL 2'});
        await engine('webgl-picture');
        await page.setViewportSize({width:390,height:844});
        await button('Afterglow').click();
        await scene('Afterglow');
        await engine('webgl-picture');
        assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
        assert.equal(await stored(),original);
        await page.getByRole('link',{name:'Raw experiments'}).click();
        await page.locator('.neo-glass-pill[data-glass-ready=true]').waitFor();
        assert.equal(await page.locator('.studio-scene').count(),0);
        assert.deepEqual(errors,[]);
    } finally {
        await browser.close();
    }
});
