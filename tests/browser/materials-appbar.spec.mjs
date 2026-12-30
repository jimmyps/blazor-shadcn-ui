import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';

const url=new URL('/experiments/neoui?demo=application',process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179');
const wk=process.env.NEOUI_WEBKIT==='1';
async function visit(run) {
    const browser=wk ? await webkit.launch({executablePath:webkit.executablePath()}) : await chromium.launch({
        executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']
    });
    try {
        const page=await browser.newPage({viewport:{width:1500,height:900}});
        const errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        page.on('console',m=>{if (/Unhandled exception/i.test(m.text())) errors.push(m.text());});
        await page.route('https://**/*',r=>r.abort());
        await page.goto(url.href);
        const view=page.getByRole('region',{name:'Store preview'});
        const bar=view.locator('[data-neo-appbar]');
        const face=bar.locator('[data-neo-chrome=appbar] > neo-material-face');
        const button=name=>page.getByRole('button',{name,exact:true});
        const input=key=>page.locator('#studio-'+key);
        await face.locator('.neo-glass-surface').waitFor();
        await run({page,view,bar,face,button,input});
        assert.deepEqual(errors,[]);
    } finally { await browser.close(); }
}

test('AppBar profiles preserve the scroll crop, independent defaults and dark overrides',()=>
    visit(async ({page,view,bar,face,button,input})=>{
        const optics=()=>face.evaluate(el=>{
            const css=getComputedStyle(el);
            return ['--glass-tint','--neo-liquid-frost','--neo-liquid-rim-width','--neo-liquid-zoom','--lamp-on']
                .map(name=>css.getPropertyValue(name).trim());
        });
        // Check the shipped provider defaults independently of the Lab's inline styles.
        const defaults=()=>bar.evaluate(el=>{
            const header=el.cloneNode(false);
            header.removeAttribute('style');
            el.after(header);
            const css=getComputedStyle(header);
            const values=['tint','frost','rim-width','zoom','lighting']
                .map(key=>css.getPropertyValue('--neo-appbar-'+key).trim());
            header.remove();
            return values;
        });
        const css=()=>page.getByLabel('Theme CSS').inputValue();
        assert.equal(await bar.locator('neo-material-face').count(),1);
        assert.deepEqual(await optics(),['40%','6px','10px','110%','0']);
        assert.deepEqual(await defaults(),await optics());
        await page.waitForFunction(expected=>document.querySelector('[data-neo-chrome=appbar] neo-material-face')
            ?.dataset.glassRenderer===expected,wk?'webgl-picture':'native-svg-backdrop');
        const y=(await bar.boundingBox()).y;
        await view.evaluate(el=>el.scrollTop=99);
        await input('tint').fill('44');
        assert.equal((await bar.boundingBox()).y,y);
        assert.equal((await optics())[0],'44%');
        await button('Dark').click();
        assert.equal((await optics())[0],'58%');
        assert.deepEqual(await defaults(),await optics());
        await input('tint').fill('61');
        assert.match(await css(),/:root\.dark \[data-neo-appbar=Floating\] \{[^}]*--neo-appbar-tint: 61%;/);
        await button('Use light settings').click();
        assert.equal((await optics())[0],'44%');
        await button('Reset').click();
        assert.equal((await optics())[0],'58%');
        await button('Liquid').click();
        assert.deepEqual(await optics(),['65%','9px','8px','100%','0']);
        assert.deepEqual(await defaults(),await optics());
        await button('Light').click();
        assert.equal((await optics())[0],'55%');
        await input('height').fill('72');
        assert.equal((await bar.boundingBox()).height,72);
        await button('Standard').click();
        assert.equal(await face.count(),0);
        await input('fill').fill('#eaebfc');
        await input('border-width').fill('3');
        assert.equal(await bar.evaluate(el=>getComputedStyle(el).borderBottomWidth),'3px');
        assert.match(await css(),/--neo-appbar-fill: #eaebfc/);
        await button('Dark').click();
        await input('fill').fill('#202334');
        await button('Light').click();
        assert.equal(await input('fill').inputValue(),'#eaebfc');
        await button('Liquid').click();
        assert.equal((await bar.boundingBox()).height,72);
        await button('Floating').click();
        assert.equal(await view.evaluate(el=>el.scrollTop),99);
        assert.equal((await optics())[0],'44%');
        await button('Reset').click();
        assert.equal((await optics())[0],'40%');
    }));

test('AppBar playback reuses its WebGL texture and releases it on Standard',()=>
    visit(async ({page,view,bar,face,button,input})=>{
        await page.locator('summary').filter({hasText:'Refraction'}).click();
        await input('renderer').selectOption('1');
        const canvas=face.locator('canvas.neo-glass-webgl');
        await canvas.waitFor();
        const sample=()=>canvas.evaluate(el=>[Number(el.dataset.textureUploads),Number(el.dataset.draws)]);
        const start=await sample();
        const position=(await bar.boundingBox()).y;
        await button('Play').click();
        await page.waitForFunction(()=>document.querySelector('.application-scroll').scrollTop>50);
        await button('Pause').click();
        await page.waitForTimeout(250);
        const rest=await sample();
        assert.equal(rest[0],start[0]);
        assert.ok(rest[1]>start[1]);
        assert.equal((await bar.boundingBox()).y,position);
        await page.waitForTimeout(200);
        assert.deepEqual(await sample(),rest);
        await view.evaluate(el=>el.scrollTop=400);
        await page.waitForFunction(()=>document.querySelector('[data-neo-chrome=appbar] neo-material-face').dataset.glassMode==='frost');
        await button('Back to top').click();
        await canvas.waitFor();
        assert.equal((await sample())[0],start[0]);
        await input('renderer').selectOption('2');
        await canvas.waitFor({state:'detached'});
        await button('Standard').click();
        assert.equal(await bar.locator('neo-material-face').count(),0);
    }));

test('Application toolbar, navigation and dialogs work at phone width',()=>
    visit(async ({page,view,bar,button})=>{
        await page.setViewportSize({width:390,height:844});
        await page.emulateMedia({reducedMotion:'reduce'});
        const tabs=page.getByRole('navigation',{name:'Store tabs'});
        await tabs.waitFor();
        await tabs.getByRole('button',{name:'Prints',exact:true}).click();
        await view.locator('.store-catalog[data-compact=true]').waitFor();
        await button('Search prints').click();
        const field=page.getByRole('searchbox');
        await field.fill('quiet');
        await view.getByText('1 print',{exact:true}).waitFor();
        await view.locator('.print-row').click();
        const modal=page.getByRole('dialog');
        await modal.getByText('Quiet coast',{exact:true}).waitFor();
        await modal.getByRole('button',{name:'Feature print'}).click();
        await modal.waitFor({state:'detached'});
        assert.equal(await view.locator('.store-art').first().getAttribute('alt'),'Quiet coast');
        await button('Store profile').click();
        await page.getByRole('menuitem',{name:'Notifications'}).click();
        await modal.getByText('Notifications',{exact:true}).waitFor();
        await button('Done').click();
        await modal.waitFor({state:'detached'});
        await button('Store navigation').click();
        await modal.getByRole('button',{name:'Prints',exact:true}).click();
        await modal.waitFor({state:'detached'});
        assert.equal(await view.locator('.store-catalog').getAttribute('data-compact'),'true');
        assert.ok(await bar.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }));

test('Notifications uses the settled backdrop from the start of the zoom',()=>
    visit(async ({page,view,button})=>{
        await page.setViewportSize({width:1194,height:850});
        await page.emulateMedia({reducedMotion:'no-preference'});
        await page.addStyleTag({content:'.neo-dialog-motion[data-state=open] { animation-play-state:paused!important }'});
        const panel=page.getByRole('dialog');
        for(const renderer of (wk ? ['auto','css'] : ['auto','webgl','css'])) {
            await view.evaluate((el,mode)=>el.style.setProperty('--neo-liquid-dialog-renderer',mode),renderer);
            await button('Store profile').click();
            await page.getByRole('menuitem',{name:'Notifications'}).click();
            await panel.locator('[data-dialog][data-glass-ready]').waitFor();
            const sample=()=>panel.evaluate(el=>{
                const face=el.querySelector('[data-dialog]');
                const canvas=face.querySelector('canvas');
                return {
                    renderer:face.dataset.glassRenderer || face.dataset.glassMode,
                    filter:getComputedStyle(el).backdropFilter,
                    inner:getComputedStyle(face.querySelector('.neo-glass-surface')).backdropFilter,
                    width:canvas?.width, height:canvas?.height, uploads:canvas?.dataset.textureUploads
                };
            });
            const first=await sample();
            assert.equal(first.inner,'none');
            if(renderer==='css') {
                assert.equal(first.renderer,'frost');
                assert.match(first.filter,/blur\(14px\)/);
            } else if(!wk && renderer==='auto') {
                assert.equal(first.renderer,'native-svg-backdrop');
                assert.match(first.filter,/neo-glass-lens/);
            } else {
                assert.equal(first.renderer,'webgl-picture');
                assert.match(first.filter,/blur\(9px\)/);
                assert.ok(first.width>0 && first.height>0);
            }
            await panel.evaluate(el=>{
                el.previousElementSibling.getAnimations()[0].finish();
                const zoom=el.getAnimations()[0];
                zoom.currentTime=zoom.effect.getTiming().duration/3;
            });
            const opacity=await panel.evaluate(el=>Number(getComputedStyle(el).opacity));
            assert.ok(opacity>0 && opacity<1);
            assert.deepEqual(await sample(),first);
            if(first.renderer==='native-svg-backdrop') {
                const action=panel.locator('button [data-glass-renderer=native-svg-backdrop] .neo-glass-surface');
                const widths=await action.evaluate(el=>{
                    const id=getComputedStyle(el).backdropFilter.match(/#([\w-]+)/)[1];
                    const map=document.getElementById(id).querySelector('[data-map]');
                    return [Number(map.getAttribute('width')),el.offsetWidth];
                });
                assert.equal(widths[0],widths[1]);
            }
            await panel.evaluate(el=>el.getAnimations()[0].finish());
            await page.locator('[data-neo-dialog][data-neo-entering]').waitFor({state:'detached'});
            // The same filter returns to the face when opacity no longer
            // isolates its controls. There is no new lens or new texture.
            assert.deepEqual(await sample(),{...first,filter:'none',inner:first.filter});
            await button('Done').click();
            await panel.waitFor({state:'detached'});
        }
    }));
