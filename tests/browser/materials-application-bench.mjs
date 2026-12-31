// Run against a Release demo. stdout is JSON, progress goes to stderr.
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { attachRegion } from './materials-region.mjs';

const host = process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179';
const previous = process.env.NEOUI_BASE_URL;
const regionOnly = process.env.MATERIAL_REGION === 'only';
const regional = regionOnly || process.env.MATERIAL_REGION === '1';
const fullScroll = process.env.MATERIAL_FULL_SCROLL === '1';
if (fullScroll) assert(regional && !previous,'Use the same build with MATERIAL_REGION=1 for full-range comparisons');
const lenses = regional && !!previous && !regionOnly;
const themes = lenses ? ['Luma','Previous','Liquid','PreviousRegional','Regional'] :
    regionOnly ? ['Regional'] :
    regional ? ['Luma','Liquid','Regional'] :
    previous ? ['Luma','Previous','Liquid'] : ['Luma','Liquid'];
const wk = process.env.NEOUI_WEBKIT === '1';
const rounds = Number(process.env.MATERIAL_ROUNDS || 2);
const steps = Number(process.env.MATERIAL_STEPS || 24);
const dark = process.env.MATERIAL_DARK === '1';
const cssCards = process.env.MATERIAL_CARD_CSS === '1';
const webglCards = process.env.MATERIAL_CARD_WEBGL === '1';
assert(!(cssCards && webglCards));
const viewport = {width:1100, height:760};
const workloads = {
    application: '.application-scroll',
    bars: '.application-scroll',
    dashboard: '.card-workspace',
    settings: '.card-workspace',
    forms: '.studio-form-scroll',
    table: '.order-list',
    writing: '.card-workspace',
    dialogs: null
};
const cases = process.env.MATERIAL_CASE?.split(',') || (regional ? ['application','bars'] : Object.keys(workloads));
if (regional) assert(wk && (!previous || lenses) && cases.every(name=>['application','bars'].includes(name)));
assert(cases.every(name => Object.hasOwn(workloads,name)));
assert(Number.isInteger(rounds) && rounds > 0 && Number.isInteger(steps) && steps >= 4);

const browser = wk ? await webkit.launch({executablePath:webkit.executablePath()})
    : await chromium.launch({executablePath:process.env.CHROMIUM || undefined, args:['--enable-unsafe-swiftshader']});
const samples = [];

async function run(theme, round) {
    const page = await browser.newPage({viewport, colorScheme: dark ? 'dark' : 'light', reducedMotion:'no-preference'});
    const errors = [];
    page.setDefaultTimeout(90000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (/Unhandled exception|Failed to compute position/i.test(m.text())) errors.push(m.text()); });
    try {
        const url = new URL('/experiments/neoui/benchmark',theme.startsWith('Previous') ? previous : host);
        const preset = theme === 'Luma' ? 'Luma' : 'Liquid';
        const trial = theme.endsWith('Regional');
        url.searchParams.set('preset',preset.toLowerCase());
        url.searchParams.set('dark',String(dark));
        await page.route('**/*', route => new URL(route.request().url()).origin === url.origin
            ? route.continue() : route.abort());
        await page.goto(url.href);
        // Stack the calendar below the fields so the form has actual scrollable content.
        await page.addStyleTag({content:'.studio-scene[data-scenario=forms]{width:580px}'});
        const liquid = preset === 'Liquid';
        if (liquid && (cssCards || webglCards)) {
            // Diagnostic only. Leave the controls inside each card on their usual renderer.
            await page.addStyleTag({content:`.studio-scene{--neo-liquid-card-renderer:${webglCards?'webgl':'css'}}`});
        }
        const scene = page.locator(`.studio-scene[data-variant="${preset}"][data-material="${liquid?'Liquid':'Classic'}"]`);
        await scene.waitFor();
        for (const name of cases) {
            console.error(round,theme,name);
            await page.locator('main > label select').selectOption(name);
            await page.locator(`[data-scenario="${name}"]`).waitFor();
            if (name === 'table') {
                await scene.locator('nav [role=combobox]').click();
                await page.getByRole('option',{name:'100', exact:true}).click();
                await scene.locator('tbody tr').nth(99).waitFor({state:'attached'});
                assert.equal(await scene.locator('tbody tr').count(),100);
                assert.equal(await scene.locator('tbody neo-material-face').count(),0);
            }
            if (name === 'writing') await scene.locator('.ql-editor').waitFor();
            if (liquid) await scene.locator('neo-material-face').first().waitFor({state:'attached'});
            await scene.evaluate(async el => {
                await document.fonts.ready;
                await Promise.all([...el.querySelectorAll('img')].filter(i=>i.loading!=='lazy').map(i=>i.decode()));
            });
            await page.waitForTimeout(450);
            if (regional && liquid) {
                await page.waitForFunction(n=>{
                    const bars = [...document.querySelectorAll('[data-neo-chrome=appbar] > neo-material-face')];
                    return bars.length === n && bars.every(f=>f.binding && f.dataset.glassRenderer === 'webgl-picture');
                }, name === 'bars' ? 3 : 1);
                if (trial) await scene.locator('.application-scroll').evaluate(attachRegion);
                await page.waitForTimeout(450);
            }
            const result = await scene.evaluate(measure,{selector:workloads[name],steps,name,regional,lenses,fullScroll});
            if (lenses && liquid) {
                assert.equal(result.copies.count,result.tracking.draws);
                assert.equal(result.tracking.idleDraws+result.tracking.idleUploads,0);
                if (theme === 'Regional') assert.equal(result.copies.newOutputs,0);
            }
            if (trial) {
                await page.evaluate(()=>window.storeTrial.dispose());
                assert.equal(result.tracking.switches,0);
                assert.equal(result.tracking.idleDraws+result.tracking.idleUploads,0);
                assert(result.tracking.draws > 0);
                if (fullScroll) {
                    assert(result.region.peakPixels<=4_500_000 && result.region.evictions>0,JSON.stringify(result.region));
                    assert.equal(result.copies.newOutputs,0);
                    assert.equal(result.copies.count,result.tracking.draws);
                }
                assert(result.region.hits > 0 && result.region.misses === 0, JSON.stringify(result.region));
            }
            assert.equal(result.faces > 0,liquid);
            if (liquid && cssCards) {
                assert.ok(result.cards.every(mode=>mode === 'css'), 'Card renderer override did not apply');
            }
            if (liquid && webglCards && ['dashboard','settings'].includes(name)) {
                assert.equal(await scene.locator('[data-neo-chrome=card] canvas.neo-glass-webgl').count(),name==='dashboard'?6:3);
            }
            assert.deepEqual(errors,[]);
            const sample = {round,theme,name,...result};
            samples.push(sample);
            console.error(name,theme,result.travel,result.faces,JSON.stringify(result.renderers),JSON.stringify(summary(sample)),JSON.stringify(result.copies));
        }
    } finally { await page.close(); }
}

// Executed in-page. No Playwright round trips or geometry reads in the frame loop.
async function measure(root,{selector,steps,name,regional,lenses,fullScroll}) {
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const delay = ms => new Promise(resolve => setTimeout(resolve,ms));
    const faces = () => document.querySelectorAll('neo-material-face').length;
    const baseline = faces();
    function optics() {
        const renderers = {};
        for (const el of root.querySelectorAll('[data-glass-renderer]')) {
            const key = el.dataset.glassRenderer;
            renderers[key] = (renderers[key] || 0) + 1;
        }
        const cards = [...root.querySelectorAll('[data-neo-card] > [data-neo-chrome=card]')]
            .map(el=>getComputedStyle(el).getPropertyValue('--neo-liquid-renderer').trim());
        return {renderers,cards};
    }
    const until = async predicate => {
        const start = performance.now();
        while (!predicate()) {
            if (performance.now()-start > 10000) throw Error(name+' update timed out');
            await frame();
        }
    };
    if (!selector) {
        const click = label => {
            const button = [...document.querySelectorAll('button')].find(b=>b.textContent.trim()===label);
            if (!button) throw Error('Missing '+label);
            button.click();
        };
        const open = [], close = [];
        for (let i=0; i<4; i++) {
            await frame();
            const start = performance.now();
            click('Edit album');
            await until(()=>document.querySelector('#dialog-name'));
            const mounted = performance.now();
            await delay(500);
            const exit = performance.now();
            click('Save changes');
            await until(()=>!document.querySelector('#dialog-name'));
            const removed = performance.now();
            await delay(250);
            if (faces()!==baseline) throw Error('Dialog face count did not recover');
            if (i) { open.push(mounted-start); close.push(removed-exit); }
        }
        return {faces:baseline, ...optics(), open, close};
    }
    const action = [];
    if (name === 'settings' || name === 'table') {
        // Measure a real state change, including Blazor work, through the next animation
        // callback. This is a synthetic dispatch metric, not physical input-to-display time.
        for (let i=0;i<8;i++) {
            const forward = i%2 === 0;
            const button = name === 'settings' ? root.querySelector('#store-orders')
                : [...root.querySelectorAll('nav button')].find(b=>b.textContent.trim()===(forward?'Next':'Previous'));
            await frame();
            const start = performance.now();
            button.click();
            await until(()=>name === 'settings'
                ? root.querySelector('.store-actions [role=status]').textContent.trim()===(forward?'Unsaved changes':'Demo only')
                : root.querySelector('tbody td').textContent.trim()===(forward?'1148':'1048'));
            await frame();
            if (i>=2) action.push(performance.now()-start);
            await delay(250);
        }
    }
    // Diagnostic only, in both builds. Time synchronous Canvas 2D copies,
    // including any waits for the preceding draws. Ignore Sidebar copies,
    // rasterization of the source and any other canvas work.
    function observeCopies() {
        const prototype = CanvasRenderingContext2D.prototype;
        const draw = prototype.drawImage;
        const outputs = new Set(bars.map(bar=>bar.querySelector('canvas.neo-glass-webgl')).filter(Boolean));
        const sample = {count:0,ms:0,newOutputs:0,stageResizes:0,crops:0};
        const sizes = new WeakMap();
        prototype.drawImage = function(...args) {
            const stage = args[0], canvas = this.canvas;
            if (!canvas.classList.contains('neo-glass-webgl')) return draw.apply(this,args);
            const start = performance.now();
            const result = draw.apply(this,args);
            const ms = performance.now()-start;
            // New canvases are appended after copying. Match them when the
            // call stack completes, before the next animation frame.
            const size = stage.width+'x'+stage.height;
            queueMicrotask(()=>{
                if (!bars.some(bar=>bar.contains(canvas))) return;
                if (!outputs.has(canvas)) { sample.newOutputs++; outputs.add(canvas); }
                if (sizes.has(stage) && sizes.get(stage)!==size) sample.stageResizes++;
                sizes.set(stage,size);
                if (args.length===9) sample.crops++;
                sample.count++;
                sample.ms+=ms;
            });
            return result;
        };
        return ()=>{ prototype.drawImage=draw; return sample; };
    }
    const view = root.querySelector(selector);
    if (name === 'application') {
        const sidebar = view.querySelector('.store-sidebar').getBoundingClientRect();
        const title = view.querySelector('.store-summary h2').getBoundingClientRect();
        if (title.left <= sidebar.right) throw Error(`Heading at ${title.left} under Sidebar ending at ${sidebar.right}`);
    }
    view.scrollTop = 0;
    const travel = fullScroll ? view.scrollHeight-view.clientHeight : ({dashboard:120,settings:100,writing:100,forms:200})[name] ?? 600;
    if (fullScroll && travel<=600) throw Error('Full range did not reach the captions');
    if (view.scrollHeight-view.clientHeight < travel) throw Error('Insufficient scroll range: '+(view.scrollHeight-view.clientHeight)+' in '+selector);
    const delta = (before,after) => [0,1].map(k=>after.reduce((sum,v,i)=>sum+v[k]-before[i][k],0));
    // Equal work per theme. Warm the actual path, then record a forward and return sweep.
    async function sweep(n) {
        const gaps = [];
        let last = await frame();
        for (let i=1; i<=2*n; i++) {
            view.scrollTop = Math.round(travel*(1-Math.abs(1-i/n)));
            const now = await frame();
            gaps.push(now-last);
            last = now;
            if (i===n && Math.abs(view.scrollTop-travel)>1) throw Error('Scroll interrupted');
        }
        return gaps;
    }
    await sweep(5);
    await delay(300);
    const warmed = optics();
    const canvases = [...root.querySelectorAll('canvas.neo-glass-webgl')];
    const counters = () => canvases.map(c=>[+(c.dataset.draws||0),+(c.dataset.textureUploads||0)]);
    // Source changes can replace the canvas. Count completed updates on each
    // horizontal bar across replacements, without reading layout in the sweep.
    const bars = regional ? [...view.querySelectorAll('[data-neo-chrome=appbar] > neo-material-face')] : [];
    const totals = {draws:0,uploads:0,switches:0};
    const seen = new WeakMap();
    const count = canvas => {
        if (!canvas?.matches?.('canvas.neo-glass-webgl')) return;
        const prev = seen.get(canvas) || [0,0];
        const next = [Number(canvas.dataset.draws||0), Number(canvas.dataset.textureUploads||0)];
        totals.draws += next[0]-prev[0];
        totals.uploads += next[1]-prev[1];
        seen.set(canvas,next);
    };
    const watch = new MutationObserver(records=>{
        for (const record of records) {
            if (record.attributeName === 'data-glass-mode') totals.switches++;
            else if (record.type === 'attributes') count(record.target);
            else record.addedNodes.forEach(count);
        }
    });
    for (const bar of bars) {
        bar.querySelectorAll('canvas').forEach(count);
        watch.observe(bar,{childList:true,subtree:true,attributeFilter:['data-glass-mode','data-draws','data-texture-uploads']});
    }
    totals.draws = totals.uploads = 0;
    const stats = window.storeTrial?.scene.stats;
    const before = {...stats};
    const start = counters();
    const probe = (lenses || fullScroll) && bars.length ? observeCopies() : null;
    const gaps = await sweep(steps);
    await delay(400);
    if (fullScroll && (view.scrollTop!==0 || view.scrollHeight-view.clientHeight!==travel))
        throw Error('Full sweep missed the start or the scroll range changed');
    const rest = counters();
    const moving = {...totals};
    const copies = probe?.();
    await delay(500);
    const idle = counters();
    const stable = canvases.length > 0 && canvases.every(c=>c.isConnected) &&
        root.querySelectorAll('canvas.neo-glass-webgl').length===canvases.length;
    watch.disconnect();
    const tracking = bars.length ? {faces:bars.length,...moving,idleDraws:totals.draws-moving.draws,
        idleUploads:totals.uploads-moving.uploads} : undefined;
    const region = stats && Object.fromEntries(Object.entries(stats).map(([k,v])=>[k,k==='pixels' || k==='peakPixels' ? v : v-before[k]]));
    return {faces:baseline, ...warmed, travel, gaps, action, canvases:canvases.length, region, tracking, copies,
        drawsAndUploads:stable ? delta(start,rest) : null, idleDrawsAndUploads:stable ? delta(rest,idle) : null};
}

function percentile(values,q) {
    return +[...values].sort((a,b)=>a-b)[Math.ceil(q*values.length)-1].toFixed(1);
}
function summary({gaps,open,close,action}) {
    if (!gaps?.length) return {mountMs:percentile(open,.5),removeMs:percentile(close,.5)};
    return {medianMs:percentile(gaps,.5),p95Ms:percentile(gaps,.95),
        overBudgetPct:+(100*gaps.filter(ms=>Math.round(ms*10)>167).length/gaps.length).toFixed(1),
        actionMs:action.length ? percentile(action,.5) : undefined};
}
function compare(name) {
    const rows = samples.filter(s=>s.name===name);
    if (fullScroll) {
        // The Classic toolbar and the Liquid bar can have different heights.
        // Compare the complete range in each preset, with identical Liquid geometry.
        for (const luma of [true,false]) {
            const same = rows.filter(r=>(r.theme==='Luma')===luma);
            assert.ok(new Set(same.map(r=>r.travel)).size<=1,'Inconsistent travel in '+name);
        }
    }
    const report = {};
    for (const theme of themes) {
        const group = rows.filter(s=>s.theme===theme);
        const pool = key => group.flatMap(s=>s[key] || []);
        report[theme] = summary({gaps:pool('gaps'),open:pool('open'),close:pool('close'),action:pool('action')});
    }
    return report;
}
try {
    for (let i=0;i<rounds;i++) {
        for (const theme of i%2 ? [...themes].reverse() : themes) await run(theme,i+1);
    }
    const comparison = Object.fromEntries(cases.map(name=>[name,compare(name)]));
    console.log(JSON.stringify({engine:wk?'webkit':'chromium',version:browser.version(),viewport,dark,cssCards,webglCards,steps,rounds,fullScroll,comparison,samples}));
} finally { await browser.close(); }
