// Run the same unmodified demo routes on both Interactive Server and WebAssembly.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium, webkit} from 'playwright';

const baseURL = process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179';
const interactions = '/experiments/glass/interactions/';
const wk = process.env.NEOUI_WEBKIT === '1';
async function exercise(run) {
    const browser = wk ? await webkit.launch({executablePath:webkit.executablePath()}) : await chromium.launch({
        executablePath:process.env.CHROMIUM || undefined, args:['--enable-unsafe-swiftshader']
    });
    try {
        const page = await browser.newPage({baseURL,viewport:{width:1280,height:880}});
        const errors = [];
        page.on('pageerror', error=>errors.push(error.message));
        page.setDefaultTimeout(20000);
        await run(page);
        assert.deepEqual(errors,[]);
        assert.equal(await page.locator('#blazor-error-ui:visible').count(),0);
    } finally { await browser.close(); }
}

// Trigger the provider without moving focus or sending a dismissing pointerdown.
async function preset(page, name) {
    await page.getByRole('group',{name:'App material'}).getByRole('button',{name,exact:true})
        .evaluate(button=>button.click());
    await page.waitForSelector('.glass-demo[data-preset="'+name+'"]');
}

test('field focus, bound value and open portal survive changes of material', ()=>exercise(async page=>{
    await page.goto('/experiments/glass/materials');
    await page.waitForSelector('.neo-glass-pill[data-glass-ready]');
    const notes = page.getByRole('textbox',{name:'Trip notes'});
    await notes.fill('At the pier');
    await notes.evaluate(el=>el.setSelectionRange(3,6));
    for (const name of ['Classic','Sculpted','Frosted','Liquid']) {
        await preset(page,name);
        assert.deepEqual(await notes.evaluate(el=>[el===document.activeElement,el.value,el.selectionStart,el.selectionEnd]),
            [true,'At the pier',3,6]);
    }
    await page.waitForSelector('.neo-glass-pill[data-glass-ready]');
    const trigger = page.locator('[data-popup=trip-details]');
    await trigger.press('Enter');
    const panel = page.locator('.material-popup.trip-details');
    await panel.locator('[data-material-face=panel][data-glass-ready]').waitFor();
    const bookmark = panel.getByRole('checkbox');
    await bookmark.check();
    await bookmark.focus();
    for (const name of ['Frosted','Liquid']) {
        await preset(page,name);
        await page.waitForSelector('.material-popup.trip-details[data-preset="'+name+'"]');
        await panel.locator('[data-material-face=panel][data-glass-ready]').waitFor({
            state:name==='Liquid'?'attached':'detached'
        });
        assert.equal(await bookmark.evaluate(el=>el===document.activeElement && el.checked),true);
    }
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.activeElement.dataset.popup==='trip-details');
    await page.locator('.trip-output').filter({hasText:'Saved'}).waitFor();
}));

async function delayImport(page, asset) {
    let release;
    const gate = new Promise(resolve=>release=resolve);
    await page.route(asset, async route=>{
        await gate;
        await route.continue();
    });
    const requested = page.waitForRequest(asset);
    return {requested,release};
}

test('navigation during an outstanding import skips the stale mount and remounts once', ()=>exercise(async page=>{
    const asset = /\/glass\/controls(?:\.[\w-]+)?\.js(?:\?.*)?$/;
    const {requested,release} = await delayImport(page,asset);
    await page.goto(interactions+'?demo=controls',{waitUntil:'domcontentloaded'});
    await requested;
    await page.evaluate(()=>{
        const old = document.querySelector('.controls-study');
        window.staleMounts = 0;
        new MutationObserver(()=>window.staleMounts++).observe(old,{attributeFilter:['data-controls-ready']});
    });
    const tab = name=>page.getByRole('link',{name,exact:true});
    await tab('Selection').click();
    await page.waitForSelector('.controls-study',{state:'detached'});
    release();
    await page.waitForSelector('.stop-nav[data-selection-ready]');
    await page.waitForSelector('.view-switch[data-selection-ready]');
    await tab('Controls').click();
    await page.waitForSelector('[data-controls-ready] .camera-switch[aria-checked]');
    assert.equal(await page.evaluate(()=>window.staleMounts),0);
    const grid = page.getByRole('switch',{name:'Grid'});
    const before = await grid.getAttribute('aria-checked');
    await grid.press('Space');
    await page.waitForFunction(value=>document.querySelector('.camera-switch').getAttribute('aria-checked')!==value,before);
    await tab('Buttons').click();
    await page.waitForSelector('.press-scene [data-glass-ready]');
    assert.equal(await page.locator('filter[id^=neo-selection-]').count(),0);
}));

test('changing material during a captured switch drag drops the preview without committing', ()=>exercise(async page=>{
    await page.goto(interactions+'?demo=controls');
    const grid = page.locator('[data-controls-ready] .camera-switch[aria-checked]');
    await grid.waitFor();
    const box = await grid.boundingBox();
    const y = box.y + box.height/2;
    await page.mouse.move(box.x+21,y);
    await page.mouse.down();
    await page.mouse.move(box.x+48,y);
    await page.waitForSelector('.grid-switch[data-preview=true]');
    await preset(page,'Frosted');
    await page.waitForSelector('.grid-switch[data-preview]',{state:'detached'});
    await page.mouse.up();
    await preset(page,'Liquid');
    await page.waitForSelector('.camera-heart [data-glass-ready]');
    assert.equal(await grid.getAttribute('aria-checked'),'false');
    await grid.click();
    await page.waitForSelector('.camera-switch[aria-checked=true]');
}));

const optics = /\/glass\/glass(?:\.[\w-]+)?\.js(?:\?.*)?$/;

test('only the latest preset mounts on both bars after a delayed import', ()=>exercise(async page=>{
    const {requested,release} = await delayImport(page,optics);
    await page.goto(interactions+'?demo=selection',{waitUntil:'domcontentloaded'});
    await requested;
    await preset(page,'Classic');
    await preset(page,'Liquid');
    await preset(page,'Frosted');
    await page.evaluate(()=>{
        window.modes = [];
        const observer = new MutationObserver(records=>{
            for (const record of records) window.modes.push(record.oldValue,record.target.dataset.glassMode);
        });
        for (const bar of document.querySelectorAll('.selection-study .neo-glass-pill'))
            observer.observe(bar,{attributeFilter:['data-glass-mode'],attributeOldValue:true});
    });
    release();
    const both = mode=>page.waitForFunction(expected=>
        document.querySelectorAll('.selection-study .neo-glass-pill[data-selection-ready][data-glass-mode='+expected+']').length===2,mode);
    await both('frost');
    assert.equal(await page.evaluate(()=>window.modes.includes('enhanced')),false);
    await preset(page,'Liquid');
    await both('enhanced');
}));

test('a failed optics import keeps keyboard selection and navigation usable', ()=>exercise(async page=>{
    await page.route(optics,route=>route.abort());
    const failed = page.waitForEvent('requestfailed',request=>optics.test(request.url()));
    await page.goto(interactions+'?demo=selection');
    await failed;
    await page.locator('.view-switch [data-neo-state-ready=true]').waitFor({state:'attached'});
    await page.getByRole('radio',{name:'List',exact:true}).press('ArrowRight');
    await page.waitForSelector('.trip-route[data-view=map]');
    await page.getByRole('link',{name:'Island',exact:true}).press('Enter');
    await page.waitForSelector('.stop-nav a[aria-current=location][href*="stop=island"]');
    assert.equal(await page.locator('[data-selection-ready]').count(),0);
}));
