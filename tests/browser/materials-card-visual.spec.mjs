// Compare two served builds using the actual material element, theme and local artwork.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium,webkit} from 'playwright';

const hosts=[process.env.NEOUI_BASE_URL,process.env.NEOUI_DEMO_URL];
const wk=process.env.NEOUI_WEBKIT==='1';
const viewport={width:408,height:276};

async function capture(browser,host,dark) {
    const page=await browser.newPage({viewport,deviceScaleFactor:dark?2:1,colorScheme:dark?'dark':'light'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    try {
        await page.route('**/card-fixture',r=>r.fulfill({contentType:'text/html',body:`<!doctype html>
            <html class="${dark?'dark':''}" data-palette="${dark?'dark':'light'}">
            <link rel="stylesheet" href="/_content/NeoUI.Blazor/glass/material.css">
            <style>
            body {margin:0;--card:${dark?'#182024':'#fff'}}
            section {position:relative;height:276px;overflow:hidden}
            img {position:absolute;width:100%;height:100%;object-fit:cover}
            main {position:relative;height:100%;overflow:hidden}
            article {width:365px;height:151px;margin:16px auto}
            </style><body><section><img data-glass-backdrop="local"
              src="/_content/NeoUI.Demo.Shared/studio/stillwater.svg"><main></main></section></body></html>`}));
        await page.goto(new URL('/card-fixture',host).href);
        await page.evaluate(async()=>{
            await document.querySelector('img').decode();
            await import('/_content/NeoUI.Blazor/glass/material.js');
            document.querySelector('main').innerHTML=('<article data-neo-card="Liquid">'+
                '<div data-neo-chrome="card" data-neo-material="Liquid"><neo-material-face></neo-material-face></div></article>').repeat(3);
        });
        const expected=wk?'webgl-picture':'native-svg-backdrop';
        await page.waitForFunction(engine=>document.querySelectorAll('[data-glass-renderer="'+engine+'"]').length>=2,expected);
        const frames=[];
        for (const y of [0,7,18,100,86,0]) {
            if (frames.length) await page.evaluate(async y=>{
                const view=document.querySelector('main');
                view.scrollTop=y;
                await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
                if (view.scrollTop!==y) throw Error('Scroll interrupted');
            },y);
            assert.equal(await page.locator('neo-material-face').first().getAttribute('data-glass-renderer'),expected);
            frames.push(await page.screenshot());
        }
        assert.deepEqual(errors,[]);
        return frames;
    } finally { await page.close(); }
}

test('Liquid card capture, clipping, reversal and return match the reference build',
    {skip:!hosts.every(Boolean)},async()=>{
    const browser=wk ? await webkit.launch() : await chromium.launch({
        executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
    try {
        const diff=await browser.newPage();
        for (const dark of [false,true]) {
            const before=await capture(browser,hosts[0],dark);
            const after=await capture(browser,hosts[1],dark);
            for (let i=0;i<before.length;i++) {
                if (before[i].equals(after[i])) continue;
                const max=await diff.evaluate(async pair=>{
                    const [a,b]=await Promise.all(pair.map(async src=>{
                        const image=new Image();
                        image.src='data:image/png;base64,'+src;
                        await image.decode();
                        const c=document.createElement('canvas');
                        c.width=image.width;
                        c.height=image.height;
                        const ctx=c.getContext('2d');
                        ctx.drawImage(image,0,0);
                        return ctx.getImageData(0,0,c.width,c.height).data;
                    }));
                    if (a.length!==b.length) throw Error('Screenshot dimensions changed');
                    let max=0;
                    for (let i=0;i<a.length;i++) max=Math.max(max,Math.abs(a[i]-b[i]));
                    return max;
                },[before[i],after[i]].map(f=>f.toString('base64')));
                assert.ok(max<=2,`dark=${dark} frame=${i} maximum channel error=${max}`);
            }
        }
    } finally { await browser.close(); }
});
