// Compare the same mounted bars to both current Liquid and a forced fresh
// capture. Readbacks are deliberately excluded from the timing harness.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdir} from 'node:fs/promises';
import {webkit} from 'playwright';
import {attachRegion} from './materials-region.mjs';

const host = process.env.NEOUI_DEMO_URL;
const output = process.env.MATERIAL_IMAGES;
const bars = '[data-neo-chrome=appbar] > neo-material-face';

async function check(page, name, dark) {
    await page.locator('main > label select').selectOption(name);
    const view = page.locator(`[data-scenario="${name}"] .application-scroll`);
    await view.waitFor();
    await view.evaluate(async el=>{
        await document.fonts.ready;
        await Promise.all([...el.querySelectorAll('img')].map(i=>i.decode()));
    });
    await page.waitForFunction(({bars,n})=>{
        const faces = [...document.querySelectorAll(bars)];
        return faces.length===n && faces.every(f=>f.binding && f.dataset.glassRenderer==='webgl-picture');
    },{bars,n:name==='bars'?3:1});

    const capture = async label=>{
        if (output) await view.screenshot({path:`${output}/${dark?'dark':'light'}-${name}-${label}.png`});
    };
    const pause = async y=>view.evaluate(async (el,offset)=>{
        if (offset !== null) el.scrollTop = offset;
        for (let i=0;i<3;i++) await new Promise(requestAnimationFrame);
        if (offset !== null && el.scrollTop!==offset) throw Error('Scroll interrupted');
    },y);
    await pause(0);
    const read = () => view.locator(bars).evaluateAll(faces=>faces.map(f=>{
        const canvas = f.querySelector('canvas.neo-glass-webgl');
        if (!canvas || canvas.hidden || f.dataset.glassMode!=='enhanced') throw Error('Inactive lens');
        return canvas.toDataURL();
    }));
    const baseline = await read();
    assert.equal(baseline.length,name==='bars'?3:1);
    const compareArt = async label=>{
        const max = await page.evaluate(async ({baseline,bars})=>{
            return Promise.all([...document.querySelectorAll(bars)].map(async (face,i)=>{
                const canvas = face.querySelector('canvas.neo-glass-webgl');
                if (!canvas || canvas.hidden || face.dataset.glassMode!=='enhanced') throw Error('Inactive lens');
                if (canvas.toDataURL()===baseline[i]) return 0;
                const source = new Image();
                source.src = baseline[i];
                await source.decode();
                const orig = document.createElement('canvas');
                orig.width = source.width;
                orig.height = source.height;
                if (orig.width!==canvas.width || orig.height!==canvas.height) throw Error('Resize');
                orig.getContext('2d').drawImage(source,0,0);
                const pixels = c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data;
                const a = pixels(orig), b = pixels(canvas);
                let peak = 0, n = 0;
                for (let k=0;k<a.length;k++) {
                    peak = Math.max(peak,Math.abs(a[k]-b[k]));
                    if (Math.abs(a[k]-b[k])>2) n++;
                }
                return {peak,n};
            }));
        },{baseline,bars});
        console.log(label, max);
        return max.every(v=>v===0 || v.peak<=2);
    };
    const edge = await view.evaluate(el=>Math.round(el.querySelector('.store-summary').getBoundingClientRect().top-
        el.querySelector('[data-neo-chrome=appbar]').getBoundingClientRect().top));
    const {captions,bottom} = await view.evaluate(el=>{
        const bar = el.querySelector('[data-neo-chrome=appbar]').getBoundingClientRect();
        const bottom = el.scrollHeight-el.clientHeight;
        const captions = [...el.querySelectorAll(':scope > .store-feature')].map(item=>
            Math.round(item.getBoundingClientRect().top-bar.top)).filter(y=>y<=bottom);
        return {captions,bottom};
    });
    // The last rows cannot reach the top of a tall viewport. At the
    // physical end the lower toolbar still overlaps the last caption.
    assert.ok(captions.length>=1 && bottom>600,JSON.stringify({name,captions,bottom}));
    await capture('original');
    await pause(edge-30);
    await capture('current-boundary');
    await pause(edge+24);
    await capture('current-html');
    await pause(captions[0]);
    await capture('current-caption');
    await pause(bottom);
    await capture('current-end');
    await pause(0);
    await view.evaluate(attachRegion);
    await pause(null);
    const initial = await compareArt('initial');
    const differences = [];
    const stops = [edge-30,edge+24,600,captions[0]-24,...captions,bottom,
        captions[0]+8,captions[0],edge+24,edge-30,0];
    for (const y of stops) {
        await pause(y);
        if (y===edge+24 && differences.length===1) await capture('cached-html');
        if (y===edge-30 && !differences.length) await capture('boundary');
        if (y===captions[0] && differences.length===4) await capture('cached-caption');
        if (y===bottom) await capture('cached-end');
        const result = await page.evaluate(async ()=>{
            const {scene,faces} = window.storeTrial;
            const pixels = ()=>faces.map(face=>{
                const c = face.querySelector('canvas.neo-glass-webgl');
                if (!c || c.hidden || face.dataset.glassMode!=='enhanced') throw Error('Missing WebGL crop');
                return c.getContext('2d').getImageData(0,0,c.width,c.height).data;
            });
            const cached = pixels();
            const captures = scene.stats.captures;
            scene.invalidate();
            for (let i=0;i<3;i++) await new Promise(requestAnimationFrame);
            // getImageData unpremultiplies translucent rim pixels. One step
            // of visible red can become five in the raw data. Require identical
            // coverage, then compare the contribution over any common backdrop.
            let max = 0, raw = 0;
            pixels().forEach((data,j)=>{
                const old = cached[j];
                if (data.length!==old.length) throw Error('Lens resized');
                for (let i=0;i<data.length;i+=4) {
                    const alpha = data[i+3];
                    if (alpha!==old[i+3]) throw Error('Lens coverage changed');
                    for (let k=i;k<i+3;k++) {
                        if (data[k]===old[k]) continue;
                        raw = Math.max(raw,Math.abs(data[k]-old[k]));
                        max = Math.max(max,Math.abs(Math.round(data[k]*alpha/255)-Math.round(old[k]*alpha/255)));
                    }
                }
            });
            return {max,raw,fresh:scene.stats.captures-captures};
        });
        differences.push(result);
    }
    const reversal = await compareArt('reversal');
    await pause(captions[0]);
    const mark = await view.evaluate(async el=>{
        const {scene,faces} = window.storeTrial;
        const first = el.querySelector('.store-feature');
        const previous = scene.stats.captures;
        const lens = faces[0].querySelector('canvas.neo-glass-webgl');
        const old = lens.toDataURL();
        first.style.backgroundColor='rgb(199, 90, 174)';
        for (let i=0;i<3;i++) await new Promise(requestAnimationFrame);
        const {image,at} = scene.sample(faces[0].getBoundingClientRect());
        const y = (first.getBoundingClientRect().top-at.top)*image.height/at.height;
        const pixel = image.getContext('2d').getImageData(5,Math.ceil(y)+1,1,1).data;
        first.style.removeProperty('background-color');
        return {pixel:[...pixel],updated:scene.stats.captures>previous && old!==lens.toDataURL()};
    });
    assert.deepEqual(mark,{pixel:[199,90,174,255],updated:true});
    await pause(edge+24);
    const before = await read();
    const captures = await page.evaluate(()=>window.storeTrial.scene.stats.captures);
    await view.locator('.store-summary h2').evaluate(el=>{
        el.textContent='Updated overview';
        el.parentElement.style.backgroundColor='rgb(155, 108, 220)';
    });
    await pause(null);
    assert.ok(await page.evaluate(()=>window.storeTrial.scene.stats.captures)>captures,'Mutation left stale cache');
    assert.ok((await read())[0]!==before[0],'The visible lens missed the changed title');
    // Independent placement check. Locate the purple heading strip in the
    // source pixels and compare it to the real DOM on a short reversal.
    for (const offset of [0,7,3]) {
        await pause(edge+24+offset);
        const error = await view.evaluate(el=>{
            const {scene,faces} = window.storeTrial;
            const {image,at} = scene.sample(faces[0].getBoundingClientRect());
            const heading = el.querySelector('.store-summary h2').parentElement.getBoundingClientRect();
            const density = image.height/at.height;
            const x = Math.floor((heading.left+heading.width*.65-at.left)*density);
            const column = image.getContext('2d').getImageData(x,0,1,image.height).data;
            const expected = (heading.top-at.top)*density;
            for (let i=Math.floor(expected)-5; i<expected+6; i++) {
                if (Math.abs(column[i*4]-155)<=2 && Math.abs(column[i*4+1]-108)<=2 &&
                    Math.abs(column[i*4+2]-220)<=2) return Math.abs(i-expected);
            }
            throw Error('Heading missing from the regional capture');
        });
        assert.ok(error<=1,'Source alignment error in device pixels: '+error);
    }
    const released = await page.evaluate(()=>{
        const {scene} = window.storeTrial;
        window.storeTrial.dispose();
        return scene.stats;
    });
    assert.equal(released.pixels,0);
    assert.equal(released.misses,0);
    assert.ok(released.peakPixels<=4_500_000);
    await pause(0);
    const disposed = await compareArt('disposed');
    console.log({name,dark,edge,captions,bottom,differences});
    assert.ok(initial && reversal && disposed,'Original artwork mismatch');
    assert.ok(differences.every(d=>d.max<=2),JSON.stringify(differences));
    assert.ok(differences.every((d,i)=>d.fresh>=1 || stops[i]===0 || stops[i]===bottom),JSON.stringify(differences));
}

test('Store bar crops stay aligned after crossing, reversal, edit and disposal',{skip:!host},async t=>{
    if (output) await mkdir(output,{recursive:true});
    const browser = await webkit.launch({executablePath:webkit.executablePath()});
    try {
        for (const dark of [false,true]) {
            const page = await browser.newPage({viewport:{width:1100,height:760},deviceScaleFactor:dark?2:1,
                colorScheme:dark?'dark':'light'});
            const errors = [];
            page.setDefaultTimeout(90000);
            page.on('pageerror',e=>errors.push(e.message));
            await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(host).origin
                ? route.continue() : route.abort());
            await page.goto(new URL('/experiments/neoui/benchmark?preset=liquid&dark='+dark,host).href);
            for (const name of ['application','bars']) {
                await t.test(name+(dark?' dark 2×':' light 1×'),async()=>{
                    try { await check(page,name,dark); }
                    finally { await page.evaluate(()=>window.storeTrial?.dispose()); }
                });
            }
            assert.deepEqual(errors,[]);
            await page.close();
        }
    } finally { await browser.close(); }
});

test('Auto keeps store bars on WebGL through the last caption at phone width',{skip:!host},async()=>{
    const browser = await webkit.launch({executablePath:webkit.executablePath()});
    try {
        const page = await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3,
            isMobile:true,hasTouch:true});
        const errors = [];
        page.setDefaultTimeout(100000);
        page.on('pageerror',e=>errors.push(e.message));
        page.on('console',m=>{
            if (/Unhandled exception|Regional (capture|painter) unavailable/.test(m.text())) errors.push(m.text());
        });
        await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(host).origin
            ? route.continue() : route.abort());
        for (const name of ['application','bars']) {
            await page.goto(new URL('/experiments/neoui?demo='+name,host).href);
            const view = page.getByRole('region',{name:'Store preview'});
            const option = page.getByLabel('Regional capture (experimental)',{exact:true});
            await view.locator('.store-summary').waitFor();
            assert.equal(await option.isChecked(),true);
            await view.evaluate(el=>Promise.all([...el.querySelectorAll('img')].map(i=>i.decode())));
            await page.waitForFunction(selector=>document.querySelector(selector)?.dataset.glassRenderer==='webgl-picture',bars);
            await page.waitForFunction(()=>document.querySelector('studio-store-capture')?.capture?.scene);
            for (const enabled of [true,false]) {
                if (!enabled) {
                    await option.tap();
                    await view.locator('studio-store-capture').waitFor({state:'detached'});
                }
                await view.scrollIntoViewIfNeeded();
                const result = await view.evaluate(async (el,selector)=>{
                    const faces = ()=>[...el.querySelectorAll(selector)];
                    const bar = faces()[0].getBoundingClientRect();
                    const center = (bar.top+bar.bottom)/2;
                    const content = el.querySelectorAll(':scope > .store-art,:scope > .store-summary,:scope > .store-catalog,:scope > .store-feature');
                    const stops = [...content].map(item=>Math.round(item.getBoundingClientRect().top+
                        item.offsetHeight/2-center+el.scrollTop));
                    const bottom = el.scrollHeight-el.clientHeight;
                    const positions = [];
                    for (const offset of [0,...stops.filter(y=>y>0 && y<bottom),bottom,0]) {
                        el.scrollTop = offset;
                        for (let i=0;i<3;i++) await new Promise(requestAnimationFrame);
                        const active = faces().filter(f=>f.dataset.glassMode==='enhanced' &&
                            f.dataset.glassRenderer==='webgl-picture' && f.querySelector('canvas.neo-glass-webgl')?.hidden===false);
                        positions.push([el.scrollTop,active.length]);
                    }
                    return {positions,bottom,stats:el.querySelector('studio-store-capture')?.capture?.scene?.stats};
                },bars);
                console.log(name,{enabled,...result});
                assert.ok(result.bottom>600 && result.positions.length>=6);
                assert.equal(result.positions.at(-2)[0],result.bottom);
                assert.equal(result.positions.at(-1)[0],0);
                if (enabled) {
                    assert.equal(result.stats.misses,0);
                    assert.ok(result.positions.every(([,count])=>count===(name==='bars'?3:1)),JSON.stringify(result));
                } else assert.equal(result.stats,undefined);
            }
        }
        assert.deepEqual(errors,[]);
    } finally { await browser.close(); }
});

test('Auto leaves store text on CSS frost when WebGL 2 context creation fails',{skip:!host},async()=>{
    const browser = await webkit.launch({executablePath:webkit.executablePath()});
    try {
        const page = await browser.newPage({viewport:{width:960,height:750}});
        const errors = [];
        page.setDefaultTimeout(100000);
        page.on('pageerror',e=>errors.push(e.message));
        await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(host).origin
            ? route.continue() : route.abort());
        // A browser may expose WebGL2RenderingContext but refuse a context.
        await page.addInitScript(()=>{
            const get = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function(type,...args) {
                return type==='webgl2' ? null : get.call(this,type,...args);
            };
        });
        await page.goto(new URL('/experiments/neoui?demo=application',host).href);
        const view = page.getByRole('region',{name:'Store preview'});
        const face = view.locator(bars);
        await face.locator('[data-webgl-fallback]').waitFor({state:'attached'});
        await page.waitForFunction(()=>document.querySelector('studio-store-capture')?.capture?.faces.length===1);
        await view.evaluate(el=>{
            el.scrollTop += el.querySelector('.store-summary').getBoundingClientRect().top-
                el.querySelector('[data-neo-chrome=appbar]').getBoundingClientRect().top+24;
        });
        await page.waitForFunction(selector=>document.querySelector(selector)?.dataset.glassMode==='frost',bars);
        assert.equal(await face.locator('canvas.neo-glass-webgl').count(),0);
        assert.equal(await view.locator('studio-store-capture').evaluate(el=>!!el.capture.scene),false);
        assert.deepEqual(errors,[]);
    } finally { await browser.close(); }
});
