import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium, webkit} from 'playwright';

const url = new URL('/experiments/glass/interactions/?demo=selection',
    process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179');
const wk = process.env.NEOUI_WEBKIT === '1';
const launch = () => wk ? webkit.launch({executablePath:webkit.executablePath()}) :
    chromium.launch({executablePath:process.env.CHROMIUM || undefined, args:['--enable-unsafe-swiftshader']});

test('surface bindings preserve borrowed DOM and release only their own resources', async () => {
    const browser = await launch();
    try {
        const page = await browser.newPage();
        await page.goto(url.href);
        await page.waitForSelector('.stop-nav[data-selection-ready]');
        const result = await page.evaluate(async () => {
            const {createGlassSurface} = await import('/_content/NeoUI.Demo.Shared/glass/surface.js');
            const calls = [];
            const renderer = {
                mount() { calls.push('mount'); return 0; },
                update(id) { calls.push('update '+id); },
                refresh(id) { calls.push('refresh '+id); },
                cleanup(id) { calls.push('cleanup '+id); }
            };
            const host = document.createElement('button');
            host.textContent = 'Action';
            document.body.append(host);
            host.focus();
            const binding = createGlassSurface(host,renderer);
            const layer = host.querySelector('.neo-glass-surface');
            const inert = layer.inert && layer.getAttribute('aria-hidden') === 'true';
            binding.update({});
            binding.update({});
            binding.refresh();
            binding.release();
            binding.update({});
            binding.destroy();
            binding.destroy();
            binding.update({});
            const removed = !layer.isConnected && document.activeElement === host;
            host.append(layer);
            createGlassSurface(host,renderer).destroy();
            return {inert, removed, borrowed:layer.isConnected, calls};
        });
        assert.deepEqual(result, {inert:true, removed:true, borrowed:true,
            calls:['mount','update 0','refresh 0','cleanup 0','mount','cleanup 0']});
    } finally { await browser.close(); }
});

test('a moving lens reuses one map, skips identical writes and restores the source', async () => {
    const browser = await launch();
    try {
        const page = await browser.newPage();
        await page.goto(url.href);
        await page.waitForSelector('.stop-nav[data-selection-ready]');
        const result = await page.evaluate(async () => {
            const {createGlassLens} = await import('/_content/NeoUI.Demo.Shared/glass/glass-lens.js');
            const {selectionMap} = await import('/_content/NeoUI.Demo.Shared/glass/packed.js');
            const source = document.createElement('div');
            source.style.filter = 'brightness(0.9)';
            const original = source.style.filter;
            document.body.append(source);
            const lens = createGlassLens(source);
            const filters = () => document.querySelectorAll('filter[id^=neo-selection-]');
            let fits = 0;
            const fit = (...args) => { fits++; return selectionMap(...args); };
            const pose = {barWidth:200,barHeight:54,width:94,height:44,zoom:1.12,x:5,y:5,w:94,h:44};
            const settings = {depth:.6,bend:1.4};
            const draw = () => lens.draw(1,pose,settings,fit);
            draw();
            const first = filters()[0];
            const observer = new MutationObserver(()=>{});
            observer.observe(first,{attributes:true,subtree:true});
            draw();
            const idleWrites = observer.takeRecords().length;
            for (let i=0;i<60;i++) {
                pose.x++;
                pose.w += .25;
                pose.width += .1; // crossing unequal tabs
                pose.contentScale = 1 + i/200;
                draw();
            }
            const dragFits = fits;
            const uploads = observer.takeRecords().filter(r=>r.attributeName==='href').length;
            observer.disconnect();
            settings.bend = 1.8;
            draw();
            const sameFilter = first === filters()[0] && filters().length === 1;
            lens.hide();
            const restored = source.style.filter === original;
            draw();
            source.style.filter = 'blur(2px)';
            lens.clear();
            lens.clear();
            const otherStyle = source.style.filter;
            const fallback = createGlassLens(source);
            fallback.draw(1,pose,settings,()=>{throw new Error('Canvas blocked');});
            return {idleWrites,dragFits,uploads,fits,sameFilter,restored,otherStyle,
                fallback:source.style.filter,remaining:filters().length};
        });
        assert.deepEqual(result, {idleWrites:0,dragFits:1,uploads:0,fits:2,sameFilter:true,
            restored:true,otherStyle:'blur(2px)',fallback:'blur(2px)',remaining:0});
    } finally { await browser.close(); }
});
