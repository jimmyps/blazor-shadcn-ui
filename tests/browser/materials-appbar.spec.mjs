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
        const bar=view.locator('header[data-neo-appbar]');
        const face=bar.locator('[data-neo-chrome=appbar] > neo-material-face');
        const button=name=>page.getByRole('button',{name,exact:true});
        const input=key=>page.locator('#studio-'+key);
        await face.locator('.neo-glass-surface').waitFor({timeout:60000});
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
        assert.deepEqual(await optics(),['40%','6px','14px','110%','0']);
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
        // Picture-only mode still falls back when the artwork leaves the bar.
        await input('regional').uncheck();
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
        await view.locator('.store-results .print-row').click();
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

test('Sidebar hover follows the Lab palette and stays distinct from selection',()=>
    visit(async ({page,view,button})=>{
        await page.emulateMedia({reducedMotion:'reduce'});
        await button('Sidebar').click();
        const side=view.locator('aside[data-neo-sidebar]');
        const prints=side.getByRole('button',{name:'Prints',exact:true});
        for(const mode of ['Light','Dark']) {
            await page.evaluate(dark=>document.documentElement.classList.toggle('dark',dark),mode==='Light');
            await button(mode).click();
            for(const treatment of ['Floating','Liquid','Standard']) {
                await button(treatment).click();
                await view.locator('aside[data-neo-sidebar="'+treatment+'"]').waitFor();
                await prints.hover();
                const paint=await prints.evaluate(el=>{
                    const css=getComputedStyle(el);
                    const active=el.closest('aside').querySelector('[data-active=true]');
                    const sample=document.createElement('span');
                    sample.style.backgroundColor='color-mix(in srgb,var(--foreground) 8%,transparent)';
                    el.append(sample);
                    const expected=getComputedStyle(sample).backgroundColor;
                    sample.remove();
                    return {hover:css.backgroundColor,expected,ink:css.color,
                        foreground:getComputedStyle(el.closest('.neo-studio')).color,
                        selected:getComputedStyle(active).backgroundColor};
                });
                assert.equal(paint.hover,paint.expected);
                assert.equal(paint.ink,paint.foreground);
                assert.notEqual(paint.hover,paint.selected);
            }
        }
    }));

test('Sidebar treatments, rail and palettes are independent of AppBar and scroll position',()=>
    visit(async ({page,view,button,input,face})=>{
        const side=view.locator('aside[data-neo-sidebar]');
        const lens=side.locator('neo-material-face');
        const tint=el=>el.evaluate(node=>getComputedStyle(node).getPropertyValue('--glass-tint').trim());
        const theme=()=>page.getByLabel('Theme CSS').inputValue();
        const shipped=()=>side.evaluate(el=>{
            const copy=el.cloneNode(false);
            copy.removeAttribute('style');
            el.after(copy);
            const value=getComputedStyle(copy).getPropertyValue('--neo-sidebar-tint').trim();
            copy.remove();
            return value;
        });
        await page.emulateMedia({reducedMotion:'reduce'});
        await input('tint').fill('45');
        await button('Sidebar').click();
        assert.equal(await lens.count(),1);
        assert.equal(await tint(lens),'62%');
        assert.equal(await lens.evaluate(el=>getComputedStyle(el).getPropertyValue('--neo-liquid-rim-width').trim()),'14px');
        assert.equal(await shipped(),await tint(lens));
        const inset=async ()=>(await side.boundingBox()).y-(await view.boundingBox()).y;
        const top=await inset();
        await view.evaluate(el=>el.scrollTop=94);
        await input('width').fill('220');
        await input('rail').fill('68');
        await input('tint').fill('53');
        assert.equal(await tint(face),'45%');
        assert.equal((await side.boundingBox()).width,220);
        assert.equal(await inset(),top);
        await button('Store navigation').click();
        await view.locator('aside[data-state=collapsed]').waitFor();
        assert.equal((await side.boundingBox()).width,68);
        await button('Dark').click();
        assert.equal(await tint(lens),'70%');
        assert.equal(await shipped(),await tint(lens));
        await input('tint').fill('74');
        assert.match(await theme(),/:root\.dark \[data-neo-sidebar=Floating\] \{[^}]*--neo-sidebar-tint: 74%;/);
        await button('Use light settings').click();
        assert.equal(await tint(lens),'53%');
        await button('Reset').click();
        assert.equal(await tint(lens),'70%');
        await button('Liquid').click();
        assert.equal(await tint(lens),'78%');
        assert.equal(await shipped(),await tint(lens));
        await button('Light').click();
        assert.equal(await tint(lens),'72%');
        await button('Standard').click();
        assert.equal(await lens.count(),0);
        await input('fill').fill('#fafbea');
        await input('border-width').fill('3');
        assert.equal(await side.evaluate(el=>getComputedStyle(el).borderRightWidth),'3px');
        assert.match(await theme(),/--neo-sidebar-fill: #fafbea/);
        await button('Floating').click();
        assert.equal(await tint(lens),'53%');
        assert.equal(await view.evaluate(el=>el.scrollTop),94);
        await button('AppBar').click();
        assert.equal(await input('tint').inputValue(),'45');
        await button('Prints').click();
        await view.locator('.store-catalog[data-compact=true]').waitFor();
        assert.equal(await button('Prints').getAttribute('data-active'),'true');
    }));

test('Sidebar WebGL samples overlapping artwork, rests on pause and falls back over text',()=>
    visit(async ({page,view,button,input})=>{
        await button('Sidebar').click();
        // WebKit already uses WebGL on Auto. Switching it would replace
        // the canvas between the initial draw count and the first scroll.
        if(!wk) {
            await page.locator('summary').filter({hasText:'Refraction'}).click();
            await input('renderer').selectOption('1');
        }
        const lens=view.locator('aside neo-material-face');
        const canvas=lens.locator('canvas.neo-glass-webgl');
        await canvas.waitFor();
        assert.equal(await lens.getAttribute('data-live-backdrop'),'');
        const sample=()=>canvas.evaluate(el=>[Number(el.dataset.textureUploads),Number(el.dataset.draws)]);
        const start=await sample();
        await view.evaluate(el=>el.scrollTop=85);
        await page.waitForFunction(n=>Number(document.querySelector('aside canvas.neo-glass-webgl')?.dataset.draws)>n,start[1]);
        await page.waitForTimeout(250);
        const rest=await sample();
        assert.equal(rest[0],start[0]);
        await page.waitForTimeout(200);
        assert.deepEqual(await sample(),rest);
        // Scroll just past the first image, before the next enters the tall lens.
        await view.evaluate(el=>el.scrollTop=Math.ceil(el.querySelector(".store-art").getBoundingClientRect().height));
        await view.locator('aside neo-material-face[data-glass-mode=frost]').waitFor();
        await button('Back to top').click();
        await canvas.waitFor();
        assert.equal((await sample())[0],start[0]);
        await button('Standard').click();
        assert.equal(await lens.count(),0);
    }));

test('Sidebar mobile sheet uses one surface and follows the selected profile',()=>
    visit(async ({page,button,input})=>{
        await page.emulateMedia({reducedMotion:'reduce'});
        await page.setViewportSize({width:390,height:844});
        await page.getByRole('navigation',{name:'Store tabs'}).waitFor();
        await button('Sidebar').click();
        await button('Dark').click();
        const panel=page.getByRole('dialog');
        for(const treatment of ['Floating','Standard','Liquid']) {
            await button(treatment).click();
            await input('width').fill('208');
            await button('Store navigation').click();
            await panel.waitFor();
            assert.equal(await panel.getAttribute('data-neo-sidebar'),treatment);
            assert.equal((await panel.boundingBox()).width,208);
            const face=panel.locator('neo-material-face');
            assert.equal(await face.count(),treatment==='Standard'?0:1);
            if(treatment!=='Standard')
                assert.equal(await face.evaluate(el=>getComputedStyle(el).getPropertyValue('--glass-tint').trim()),
                    treatment==='Floating'?'70%':'78%');
            if(treatment==='Standard') await page.keyboard.press('Escape');
            else await button('Close navigation').click();
            await panel.waitFor({state:'detached'});
        }
    }));

test('Integrated search preserves the AppBar face, scroll and keyboard focus through interruption',()=>
    visit(async ({page,view,bar,face,button,input})=>{
        const original=await face.elementHandle();
        await button('Search').click();
        assert.equal(await input('search-open').inputValue(),'240');
        await input('search-open').fill('600');
        const offset=await view.evaluate(el=>el.scrollTop=96);
        const trigger=button('Search prints');
        await trigger.press('Enter');
        const field=page.getByRole('searchbox');
        await field.waitFor();
        assert.equal(await field.evaluate(el=>el===document.activeElement),true);
        await field.press('Escape');
        await trigger.waitFor();
        assert.equal(await trigger.evaluate(el=>el===document.activeElement),true);
        await trigger.click();
        await field.fill('quiet');
        await view.locator('.store-results').getByText('Quiet coast').waitFor();
        await button('Close search').click();
        await trigger.waitFor();
        assert.equal(await view.evaluate(el=>el.scrollTop),offset);
        assert.equal(await face.evaluate((el,old)=>el===old,original),true);
        assert.equal(await bar.locator('neo-material-face').count(),1);

        await page.emulateMedia({reducedMotion:'reduce'});
        await page.getByRole('group',{name:'Search placement'}).getByText('Floating').click();
        const pill=view.locator('[data-neo-search=floating]');
        await pill.locator('.neo-glass-surface').waitFor();
        assert.equal(await input('search-open').inputValue(),'240');
        assert.equal(await pill.evaluate(el=>getComputedStyle(el).getPropertyValue('--neo-appbar-rim-width').trim()),'14px');
        await trigger.click();
        await field.waitFor();
        assert.equal(await pill.locator('.neo-search-field').evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
        await field.press('Escape');
        await trigger.waitFor();
        assert.equal(await view.evaluate(el=>el.scrollTop),offset);
    }));

test('SidebarPillNav shares one glass face across split buttons and opens Spotlight',()=>
    visit(async ({page,view,button,input})=>{
        await page.getByRole('link',{name:'Pill & toolbar'}).click();
        const nav=view.locator('[data-sidebar=pill-nav]');
        await nav.locator('.neo-glass-surface').first().waitFor();
        assert.equal(await view.locator('header[data-neo-appbar], [data-neo-selection=nav]').count(),0);
        assert.equal(await nav.locator('[data-neo-split-button]').count(),4);
        assert.equal(await nav.locator('.neo-glass-surface').count(),1);
        assert.equal(await view.locator('[data-neo-toolbar] > [data-neo-chrome=appbar]').count(),2);
        await button('Pill').click();
        assert.equal(await input('rim-width').inputValue(),'14');
        await input('rim-width').fill('9');
        assert.equal(await nav.evaluate(el=>getComputedStyle(el).getPropertyValue('--neo-appbar-rim-width').trim()),'9px');
        await nav.getByRole('button',{name:'Prints',exact:true}).click();
        await view.locator('.store-catalog[data-compact=true]').waitFor();
        await button('Workspace menu').click();
        const menu=page.getByRole('menu');
        const row=menu.getByRole('menuitem',{name:'Notifications'});
        await row.hover();
        await page.waitForFunction(item=>{
            const highlight=item.closest('[role=menu]').querySelector('[data-selection-indicator]');
            return highlight && getComputedStyle(highlight).opacity==='1' &&
                Math.abs(highlight.getBoundingClientRect().y-item.getBoundingClientRect().y)<1.5;
        },await row.elementHandle());
        await menu.getByText('Overview',{exact:true}).click();
        await view.locator('.store-summary').waitFor();
        await button('Dark').click();
        await button('Toolbar').click();
        assert.equal(await input('rim-width').inputValue(),'14');
        await button('Open Spotlight').click();
        const dialog=page.getByRole('dialog');
        await dialog.locator('input').fill('quiet');
        await dialog.getByText('Quiet coast',{exact:true}).click();
        await dialog.waitFor({state:'detached'});
        assert.equal(await view.locator('.store-art').first().getAttribute('alt'),'Quiet coast');
        await nav.locator('[data-neo-pill-expand]').click();
        await view.locator('.store-sidebar[data-state=expanded]').waitFor();
        await button('Show navigation pill').click();
        await view.locator('.store-sidebar[data-state=closed]').waitFor({state:'attached'});
        await button('Open Spotlight').click();
        await dialog.locator('input').waitFor();
        await page.keyboard.press('Escape');
        await dialog.waitFor({state:'detached'});
        await page.setViewportSize({width:390,height:844});
        await page.waitForFunction(()=>!document.querySelector('.application-scroll aside'));
        // Wait for the responsive layout and glass buffer to follow the viewport change.
        await page.waitForFunction(()=>{
            const pill=document.querySelector('[data-sidebar=pill-nav]');
            return pill?.clientWidth>0 && pill.scrollWidth<=pill.clientWidth+1 &&
                pill.getBoundingClientRect().right<=window.innerWidth;
        });
        // At phone width the pill clips its children. The ambient shadow must
        // belong to the outer pill, and appear only once like the toolbar's.
        const shadow=el=>el.evaluate(node=>getComputedStyle(node).boxShadow);
        const outer=await shadow(nav);
        assert.notEqual(outer,'none');
        assert.ok((await shadow(view.locator('[data-neo-toolbar] > [data-neo-chrome=appbar] > neo-material-face').first())).includes(outer));
        assert.ok(!(await shadow(nav.locator('[data-neo-chrome=appbar] > neo-material-face'))).includes(outer));
        await nav.locator('[data-neo-pill-expand]').click();
        await page.getByRole('dialog').getByText('Workspace',{exact:true}).waitFor();
    }));

test('Toolbar shares one lens per group and sizes icon and labeled actions independently',()=>
    visit(async ({page,view,button,input})=>{
        await page.getByRole('link',{name:'Pill & toolbar'}).click();
        const tools=view.locator('.store-tools');
        const bars=tools.locator('[data-neo-toolbar]');
        const action=name=>tools.getByRole('button',{name,exact:true});
        await button('Toolbar').click();
        await tools.locator('.neo-glass-surface').first().waitFor();
        assert.equal(await input('height').inputValue(),'44');
        assert.equal(await input('item-gap').inputValue(),'4');
        const geometry=()=>bars.evaluateAll(items=>items.map(el=>[el.offsetWidth,el.offsetHeight]));
        assert.equal(await input('group-padding').inputValue(),'5');
        assert.equal(await input('highlight-inset').inputValue(),'2');
        assert.deepEqual(await geometry(),[[44,44],[150,44]]);
        const centers=()=>bars.last().evaluate(group=>{
            const left=group.getBoundingClientRect().left;
            return Array.from(group.querySelectorAll('button'),button=>{
                const rect=button.getBoundingClientRect();
                return rect.left-left+rect.width/2;
            });
        });
        const highlight=(name='Alerts')=>action(name).evaluate(button=>{
            const face=button.querySelector('neo-material-face');
            return [button.offsetHeight,face.offsetTop,face.offsetHeight,face.offsetWidth];
        });
        assert.deepEqual(await centers(),[27,75,123]);
        assert.deepEqual(await highlight(),[44,2,40,40]);
        if (await page.evaluate(()=>matchMedia('(hover:hover) and (pointer:fine)').matches)) {
            const checkHover=async target=>{
                const face=target.locator('neo-material-face');
                const background=await face.evaluate(e=>getComputedStyle(e).backgroundColor);
                const settle=()=>face.evaluate(async e=>{
                    const css=getComputedStyle(e);
                    const duration=css.transitionDuration;
                    await Promise.all(e.getAnimations().filter(a=>a.transitionProperty==='background-color').map(a=>a.finished));
                    return [css.backgroundColor,css.transitionProperty,duration];
                });
                await target.hover();
                const [tint,property,duration]=await settle();
                assert.notEqual(tint,background);
                assert.equal(property,'background-color');
                assert.equal(duration,'0.15s');
                await page.mouse.move(0,0);
                assert.deepEqual(await settle(),[background,property,duration]);
            };
            await checkHover(action('Alerts'));
            await checkHover(view.locator('[data-neo-split-button] button').first());
            await page.emulateMedia({reducedMotion:'reduce'});
            assert.equal(await action('Alerts').locator('neo-material-face').evaluate(e=>getComputedStyle(e).transitionDuration),'0s');
            await page.emulateMedia({reducedMotion:'no-preference'});
        }
        await input('highlight-inset').fill('4');
        assert.deepEqual(await highlight(),[44,4,36,36]);
        assert.deepEqual(await highlight('Top'),[44,4,36,36]);
        await input('group-padding').fill('9');
        assert.deepEqual(await geometry(),[[44,44],[158,44]]);
        assert.deepEqual(await centers(),[31,79,127]);
        await input('group-padding').fill('0');
        assert.deepEqual(await geometry(),[[44,44],[140,44]]);
        await button('Reset').click();
        assert.deepEqual(await geometry(),[[44,44],[150,44]]);
        assert.deepEqual(await highlight(),[44,2,40,40]);
        assert.equal(await tools.locator('button .neo-glass-surface').count(),0);
        await input('item-gap').fill('10');
        assert.deepEqual(await geometry(),[[44,44],[162,44]]);
        await action('Prints').click();
        await action('Back').click();
        await view.locator('.store-summary').waitFor();
        await button('Single').click();
        assert.deepEqual(await geometry(),[[44,44]]);
        assert.deepEqual(await highlight('Top'),[44,2,40,40]);
        await button('Icon + text').click();
        assert.ok((await geometry())[0][0]>44);
        assert.equal(await action('Top').innerText(),'Top');
        await button('Grouped').click();
        assert.equal(await bars.count(),1);
        assert.equal(await tools.getByRole('button').count(),3);
        await button('Text').click();
        assert.equal(await tools.locator('button svg').count(),0);
        await button('Mixed').click();
        assert.equal(await action('Prints').innerText(),'Prints');
        assert.equal(await action('Alerts').innerText(),'');
        await action('Alerts').press('Enter');
        await page.getByRole('dialog').getByText('Notifications',{exact:true}).waitFor();
        await button('Done').click();
        await page.getByRole('dialog').waitFor({state:'detached'});
        await button('Dark').click();
        await button('Split').click();
        await page.setViewportSize({width:390,height:844});
        await button('Icon + text').click();
        await page.waitForFunction(()=>!document.querySelector('.application-scroll aside'));
        assert.ok(await tools.evaluate(el=>el.scrollWidth<=el.clientWidth+1 &&
            [...el.querySelectorAll('button')].every(b=>b.offsetWidth>=44 && b.offsetHeight>=44)));
        const treatment=page.getByRole('group',{name:'Toolbar treatment'});
        await treatment.getByText('Standard',{exact:true}).click();
        assert.equal(await tools.locator('.neo-glass-surface').count(),0);
        await treatment.getByText('Liquid',{exact:true}).click();
        await tools.locator('.neo-glass-surface').nth(1).waitFor();
        assert.equal(await tools.locator('.neo-glass-surface').count(),2);
    }));

test('A flipped menu refracts only artwork visible inside its scrollport',()=>
    visit(async ({page,view,button})=>{
        await page.setViewportSize({width:540,height:516});
        await page.getByRole('link',{name:'Pill & toolbar'}).click();
        const trigger=button('Workspace menu');
        await trigger.waitFor();
        await trigger.evaluate(el=>el.style.setProperty('--neo-liquid-panel-renderer','webgl'));
        const menu=page.getByRole('menu');
        const lens=menu.locator('neo-material-face[data-panel]');
        await view.locator('.store-art').first().evaluate(img=>img.decode());
        // Force a flip. The image's unclipped DOM rect covers most of the
        // menu, but only the bottom of the menu overlaps the scrollport.
        await view.evaluate(el=>{
            el.scrollTop=el.querySelector('.store-art').offsetHeight-15;
            window.scrollBy(0,el.getBoundingClientRect().top-260);
        });
        await trigger.click();
        await lens.locator('canvas:visible').waitFor();
        const panel=await menu.boundingBox(), scene=await view.boundingBox();
        assert.ok(panel.y<scene.y-100 && panel.y+panel.height>scene.y);
        const alpha=()=>lens.locator('canvas').evaluate(c=>{
            const ctx=c.getContext('2d'), x=Math.floor(c.width/2);
            return [0.25,0.98].map(y=>ctx.getImageData(x,Math.floor(c.height*y),1,1).data[3]);
        });
        const [header,strip]=await alpha();
        assert.equal(header,0,'outside the scrollport the native page blur must show through');
        assert.ok(strip>0,'the visible strip still refracts');
        await view.evaluate(el=>el.scrollTop+=30);
        await menu.locator('[data-panel][data-glass-mode=frost]').waitFor();
        assert.equal(await lens.locator('canvas:visible').count(),0);
        await page.keyboard.press('Escape');
        await menu.waitFor({state:'hidden'});
        await view.evaluate(el=>{
            el.scrollTop=0;
            window.scrollBy(0,el.getBoundingClientRect().top-30);
        });
        await trigger.click();
        await lens.locator('canvas:visible').waitFor();
        assert.equal((await alpha())[0],255,'the artwork returns when the menu opens over the image');
    }));

test('Regional capture follows the Lab toggle, Sidebar, navigation and replaced toolbars',()=>
    visit(async ({page,view,face,button})=>{
        page.setDefaultTimeout(60000);
        const toggle=page.getByLabel('Regional capture (experimental)',{exact:true});
        const marker=view.locator('studio-store-capture');
        const ready=()=>page.waitForFunction(()=>document.querySelector('studio-store-capture')?.capture?.scene?.stats.captures>0);
        const move=async y=>view.evaluate(async (el,y)=>{
            el.scrollTop=y ?? el.querySelector('.store-summary').getBoundingClientRect().top-el.getBoundingClientRect().top+20;
            for(let i=0;i<3;i++) await new Promise(requestAnimationFrame);
            return el.scrollTop;
        },y);
        const captures=()=>marker.evaluate(el=>el.capture.scene.stats.captures);
        const space=()=>view.evaluate(el=>el.querySelector('.store-summary h2').getBoundingClientRect().left-
            el.querySelector('.store-sidebar').getBoundingClientRect().right);
        const useWebGL=async()=>{
            if (wk) return;
            const renderer=page.locator('#studio-renderer');
            if (!await renderer.isVisible()) await page.locator('summary').filter({hasText:'Refraction'}).click();
            await renderer.selectOption('1');
        };
        assert.equal(await toggle.isChecked(),true);
        await page.waitForFunction(()=>document.querySelector('studio-store-capture')?.capture?.faces.length===1);
        assert.ok(await space()>0);
        const y=await move(null);
        if (wk) await ready();
        else {
            assert.equal(await face.getAttribute('data-glass-renderer'),'native-svg-backdrop');
            assert.equal(await marker.evaluate(el=>!!el.capture.scene),false);
            assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource')
                .some(r=>r.name.endsWith('/glass/upstream/drawn.js'))),false);
        }
        await toggle.uncheck();
        await marker.waitFor({state:'detached'});
        await useWebGL();
        const frost=()=>page.waitForFunction(()=>document.querySelector('header[data-neo-appbar] neo-material-face').dataset.glassMode==='frost');
        await frost();
        await toggle.check();
        await ready();
        assert.equal(await face.getAttribute('data-glass-renderer'),'webgl-picture');
        assert.equal(await view.evaluate(el=>el.scrollTop),y);
        await move(y+12);
        const warm=await captures();
        await move(y+54);
        await move(y+25);
        assert.equal(await captures(),warm);
        await button('Dark').click();
        await page.waitForFunction(n=>document.querySelector('studio-store-capture').capture.scene.stats.captures>n,warm);
        await button('Store navigation').click();
        await view.locator('aside[data-state=collapsed]').waitFor();
        await page.waitForFunction(()=>document.querySelector('.store-summary').getAnimations().length===0);
        assert.ok(await space()>0);
        await toggle.uncheck();
        await marker.waitFor({state:'detached'});
        await frost();
        await page.getByRole('link',{name:'Pill & toolbar'}).click();
        await view.locator('.store-tools').waitFor();
        await useWebGL();
        await toggle.check();
        await move(null);
        await ready();
        const count=n=>page.waitForFunction(n=>document.querySelector('studio-store-capture')?.capture?.faces.length===n,n);
        await count(3);
        await button('Toolbar').click();
        await button('Grouped').click();
        await count(2);
        await view.locator('.store-tools').getByRole('button',{name:'Prints'}).click();
        await view.locator('.store-catalog[data-compact=true]').waitFor();
        await ready();
        await view.locator('.store-tools').getByRole('button',{name:'Back'}).click();
        await view.locator('.store-summary').waitFor();
        await move(null);
        await ready();
        await page.getByRole('link',{name:'Containers'}).click();
        await marker.waitFor({state:'detached'});
    }));
