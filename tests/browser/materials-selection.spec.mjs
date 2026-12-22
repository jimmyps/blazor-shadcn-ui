import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium, webkit} from 'playwright';

const url = new URL('/experiments/glass/interactions/', process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179');
const wk = process.env.NEOUI_WEBKIT === '1';
const launch = () => wk ? webkit.launch({executablePath:webkit.executablePath()}) :
    chromium.launch({executablePath:process.env.CHROMIUM || undefined, args:['--enable-unsafe-swiftshader']});
const midpoint = async item => {
    const r = await item.boundingBox();
    return [r.x+r.width/2, r.y+r.height/2];
};

test('selection previews movement, stretches with speed and commits once on release', async () => {
    const browser = await launch();
    try {
        const page = await browser.newPage({viewport:{width:1240,height:850}});
        const errors = [];
        page.on('pageerror', e=>errors.push(e.message));
        await page.goto(url.href);
        // Server prerenders this link before its interactive router is ready.
        await page.waitForSelector('.press-scene [data-glass-ready]');
        await page.getByRole('link',{name:'Selection',exact:true}).click();
        await page.waitForSelector('.stop-nav[data-selection-ready]');
        // The bar and the browser-managed ToggleGroup mount independently.
        await page.locator('.view-switch [data-neo-state-ready=true]').waitFor({state:'attached'});
        const route = page.locator('.trip-route');
        const list = page.getByRole('radio',{name:'List',exact:true});
        const map = page.getByRole('radio',{name:'Map',exact:true});
        const beach = page.getByRole('link',{name:'Beach',exact:true});
        const island = page.getByRole('link',{name:'Island',exact:true});
        const face = page.locator('.stop-nav .neo-glass-active');
        const drag = async item => {
            await page.mouse.move(...await midpoint(item));
            await page.mouse.down();
            await page.waitForFunction(el=>Number(el.style.getPropertyValue('--selection-lift'))>.99,
                await item.evaluateHandle(el=>el.closest('.neo-glass-pill').querySelector('.neo-glass-active')));
        };
        await list.focus();
        await page.keyboard.press('ArrowRight');
        await page.waitForSelector('.trip-route[data-view=map]');
        assert.equal(await map.evaluate(el=>el===document.activeElement && el.matches(':focus-visible')),true);
        await map.press('ArrowLeft');
        await page.waitForSelector('.trip-route[data-view=list]');
        await page.evaluate(()=>{
            window.activations = [];
            document.addEventListener('click',e=>{
                const item = e.target.closest('.neo-glass-pill :is(a,button)');
                if(item && !e.isTrusted) window.activations.push(item.textContent.trim());
            },true);
        });
        await drag(list);
        const ink = page.locator('.view-switch .neo-glass-label-copy .neo-glass-label');
        const colors = await ink.evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).color));
        assert.equal(colors.length,4);
        assert.notEqual(colors[0],colors[2],'magnified labels take the preview color');
        await page.mouse.move(...await midpoint(map));
        assert.equal(await route.getAttribute('data-view'),'list');
        await page.mouse.up();
        await page.waitForSelector('.trip-route[data-view=map]');
        assert.equal(await map.getAttribute('aria-checked'),'true');
        const [x,y] = await midpoint(beach);
        const [end] = await midpoint(island);
        const width = (await beach.boundingBox()).width;
        const probe = async dx=>{
            await face.evaluate(el=>{
                window.maxWidth = 0;
                const observer = new MutationObserver(()=>{
                    window.maxWidth = Math.max(window.maxWidth,el.getBoundingClientRect().width);
                });
                observer.observe(el,{attributes:true,attributeFilter:['style']});
                window.stopProbe = ()=>{observer.disconnect();return window.maxWidth};
            });
            await page.mouse.move(x+dx,y);
            await page.waitForFunction(([el,target])=>{
                const r=el.getBoundingClientRect();
                return Math.abs(r.x+r.width/2-target)<.35;
            },[await face.elementHandle(),x+dx]);
            return page.evaluate(()=>window.stopProbe());
        };
        const optics = () => face.evaluate(el=>{
            if(el.dataset.glassRenderer==='svg-content') {
                const surface=el.parentElement.querySelector(':scope > .neo-glass-surface');
                if (!surface.style.filter || el.querySelector('canvas')) return null;
                return surface.querySelector('canvas')?.dataset.textureUploads;
            }
            return el.querySelector('.neo-glass-surface').style.backdropFilter;
        });
        await drag(beach);
        const before = await optics();
        assert.ok(before && before!=='none');
        const slow = await probe(9);
        const fast = await probe(end-x);
        assert.ok(fast>slow+3 && fast<=width*1.2+34+1, JSON.stringify({slow,fast,width}));
        assert.equal(await optics(),before);
        assert.equal(await beach.getAttribute('aria-current'),'location');
        await page.mouse.move(end+175,y);
        await page.waitForFunction(([el,end])=>{
            const r=el.getBoundingClientRect(), delta=r.x+r.width/2-end;
            return delta>10 && delta<=14;
        },[await face.elementHandle(),end]);
        await page.mouse.up();
        await page.waitForSelector('.stop-nav [aria-current=location][href*="stop=island"]');
        assert.equal(await route.getAttribute('data-view'),'map');
        assert.deepEqual(await page.evaluate(()=>window.activations),['Map','Island']);
        await page.waitForSelector('[data-selection-lifted]',{state:'detached'});
        const original=page.getByRole('button',{name:'Original',exact:true});
        const refined=page.getByRole('button',{name:'Refined',exact:true});
        const tint=page.getByRole('slider',{name:'Drag tint'});
        assert.equal(await refined.getAttribute('aria-pressed'),'true');
        assert.equal(await tint.inputValue(),'2');
        await tint.press('End');
        await original.click();
        assert.equal(await route.getAttribute('data-view'),'map');
        assert.equal(await island.getAttribute('aria-current'),'location');
        await tint.waitFor({state:'detached'});
        const toggle = page.getByRole('checkbox',{name:'Velocity stretch'});
        await toggle.uncheck();
        await page.getByRole('slider',{name:'Max stretch',disabled:true}).waitFor();
        await page.getByRole('slider',{name:'Width',exact:true}).press('Home');
        await drag(island);
        assert.ok(Math.abs(await probe(0)-width)<1);
        await page.mouse.up();
        await refined.click();
        assert.equal(await tint.inputValue(),'80');
        assert.equal(await page.getByRole('slider',{name:'Max stretch'}).isEnabled(),true);
        const independent=page.getByRole('checkbox',{name:'Independent springs'});
        await independent.uncheck();
        await page.getByRole('slider',{name:'Size bounce'}).waitFor({state:'detached'});
        await drag(island);
        assert.match(await face.evaluate(el=>getComputedStyle(el).getPropertyValue('--glass-tint')), /80/);
        await page.mouse.up();
        await page.getByRole('checkbox',{name:'Acceleration stretch'}).uncheck();
        assert.equal(await toggle.isChecked(),false);
        await page.getByRole('button',{name:'Reset selection motion'}).click();
        await page.getByRole('checkbox',{name:'Acceleration stretch',checked:true}).waitFor();
        assert.equal(await tint.inputValue(),'2');
        assert.equal(await page.getByRole('group',{name:'Nav pill'}).getByRole('slider',{name:'Glass scale'}).inputValue(),'120');
        // WebKit can deliver the change in a later rendering step. Wait for
        // the preference event, then require the keyboard change to be instant.
        await page.evaluate(()=>{
            const media=matchMedia('(prefers-reduced-motion: reduce)');
            window.motionChanged=new Promise(resolve=>media.addEventListener('change',()=>resolve(media.matches),{once:true}));
        });
        await page.emulateMedia({reducedMotion:'reduce'});
        await page.waitForFunction(()=>window.motionChanged);
        await island.press('Enter');
        await page.waitForSelector('.stop-nav [aria-current=location][href*="stop=island"]');
        assert.equal(await page.locator('[data-selection-lifted]').count(),0);
        assert.ok(Math.abs((await midpoint(face))[0]-end)<1);
        await page.getByRole('link',{name:'Buttons',exact:true}).click();
        await page.waitForSelector('.press-scene [data-glass-ready]');
        await page.goBack();
        await page.waitForSelector('.stop-nav[data-selection-ready]');
        assert.equal(await page.locator('.selection-scene .neo-glass-active').count(),2);
        assert.deepEqual(errors,[]);
    } finally { await browser.close(); }
});

test('nav and segmented controls scale the raised glass and content independently',async()=>{
    const browser=await launch();
    try {
        const page=await browser.newPage({viewport:{width:1240,height:850}});
        await page.goto(url.href+'?demo=selection');
        await page.locator('.view-switch [data-neo-state-ready=true]').waitFor({state:'attached'});
        await page.waitForSelector('.stop-nav[data-selection-ready]');
        const slider=(control,name)=>page.getByRole('group',{name:control,exact:true}).getByRole('slider',{name});
        const size=slider('Nav pill','Glass scale'), ink=slider('Nav pill','Content scale');
        assert.equal(await size.inputValue(),'120');
        assert.equal(await ink.inputValue(),'114.5');
        // Dispatch both before a Server round trip can refresh the handlers.
        await page.getByRole('group',{name:'Nav pill'}).evaluate(group=>{
            const inputs = group.querySelectorAll('input');
            for (const [i,value] of [133,109].entries()) {
                inputs[i].value = value;
                inputs[i].dispatchEvent(new Event('input',{bubbles:true}));
            }
        });
        await page.waitForFunction(()=>{
            const style = document.querySelector('.stop-nav').style;
            return style.getPropertyValue('--selection-content-scale')==='109';
        });
        assert.equal(await page.locator('.stop-nav').evaluate(el=>el.style.getPropertyValue('--selection-glass-scale')),'133');
        await size.press('End');
        await ink.press('Home');
        await slider('Segmented control','Glass scale').press('Home');
        await slider('Segmented control','Content scale').press('End');
        await page.getByRole('button',{name:'Original',exact:true}).click();
        await size.waitFor({state:'detached'});
        await page.getByRole('button',{name:'Refined',exact:true}).click();
        assert.equal(await size.inputValue(),'150');
        for(const [selector,glass,content] of [['.stop-nav',1.5,1],['.view-switch',1,1.3]]) {
            const bar=page.locator(selector);
            const face=bar.locator('.neo-glass-active');
            const rest=await face.boundingBox();
            await page.mouse.move(...await midpoint(face));
            await page.mouse.down();
            await page.waitForFunction(sel=>{
                const el=document.querySelector(sel+' .neo-glass-active');
                return Number(el.style.getPropertyValue('--selection-lift'))===1;
            },selector);
            const held=await face.boundingBox();
            const zoom=await bar.locator('.neo-glass-label-zoom').evaluate(el=>new DOMMatrix(getComputedStyle(el).transform).a);
            assert.ok(Math.abs(held.width/rest.width-glass)<.01);
            assert.ok(Math.abs(held.height/rest.height-glass)<.01);
            assert.ok(Math.abs(zoom-content)<.001);
            await page.mouse.up();
            await bar.locator('.neo-glass-label-zoom').waitFor({state:'detached'});
        }
        await page.getByRole('button',{name:'Reset selection motion'}).click();
        await page.waitForFunction(()=>document.querySelector('.stop-nav').style.getPropertyValue('--selection-glass-scale')==='120');
        for(const name of ['Nav pill','Segmented control']) {
            assert.equal(await slider(name,'Glass scale').inputValue(),'120');
            assert.equal(await slider(name,'Content scale').inputValue(),'114.5');
        }
    } finally {await browser.close();}
});

test('touch drag selects a segment, while cancellation and vertical scrolling retain the stop', {skip:wk}, async () => {
    const browser = await launch();
    try {
        const page = await browser.newPage({viewport:{width:390,height:780},isMobile:true,hasTouch:true});
        const errors = [];
        page.on('pageerror', e=>errors.push(e.message));
        await page.goto(url.href+'?demo=selection');
        await page.waitForSelector('.view-switch[data-selection-ready]');
        const session = await page.context().newCDPSession(page);
        const touch = (type, x, y) => session.send('Input.dispatchTouchEvent',{
            type:'touch'+type,touchPoints:x==null?[]:[{x,y,id:1}]
        });
        const [start,top] = await midpoint(page.getByRole('radio',{name:'List'}));
        await touch('Start',start,top);
        await touch('Move',start+95,top);
        await touch('End');
        await page.waitForSelector('.trip-route[data-view=map]');
        const [x,y] = await midpoint(page.getByRole('link',{name:'Beach'}));
        await touch('Start',x,y);
        await touch('Move',x+120,y);
        await page.waitForSelector('.stop-nav[data-selection-lifted]');
        await touch('Cancel');
        await page.waitForSelector('[data-selection-lifted]',{state:'detached'});
        await touch('Start',x,y);
        await touch('Move',x,y-45);
        await touch('Move',x,y-110);
        await touch('End');
        await page.waitForFunction(()=>window.scrollY>0);
        await page.waitForSelector('[data-selection-lifted]',{state:'detached',timeout:2500});
        assert.equal(await page.locator('.stop-nav [aria-current]').innerText(),'Beach');
        assert.equal(await page.locator('[data-selection-lifted]').count(),0);
        assert.deepEqual(errors,[]);
    } finally { await browser.close(); }
});

test('dragged glass samples the tinted bar and confines label distortion to the moving face', async () => {
    const browser = await launch();
    try {
        const page = await browser.newPage({viewport:{width:1240,height:850},deviceScaleFactor:1.5});
        await page.goto(url.href+'?demo=selection&stop=island');
        await page.waitForSelector('.view-switch[data-selection-ready]');
        const bar = page.locator('.view-switch');
        // A distinctive, opaque tint makes sampling the raw landscape detectable.
        await bar.evaluate(el=>{
            el.style.setProperty('--paper','rgb(40, 90, 200)');
            el.style.setProperty('--glass-tint','100%');
        });
        const [x,y] = await midpoint(page.getByRole('radio',{name:'List'}));
        await page.mouse.move(x,y);
        await page.mouse.down();
        const pixels = async () => {
            const png = await bar.screenshot({scale:'css'});
            return page.evaluate(async data=>{
                const img=new Image();
                img.src='data:image/png;base64,'+data;
                await img.decode();
                const ctx=document.createElement('canvas').getContext('2d');
                ctx.drawImage(img,0,0);
                return [.25,.75].map(f=>[...ctx.getImageData(img.width*f,img.height/2,1,1).data]);
            },png.toString('base64'));
        };
        const move = async dx=>{
            await page.mouse.move(x+dx,y);
            await page.waitForFunction(target=>{
                const el=document.querySelector('.view-switch .neo-glass-active');
                const box=el.getBoundingClientRect();
                return Math.abs(box.x+box.width/2-target)<.3 && +el.style.getPropertyValue('--selection-lift')>.999;
            },x+dx);
        };
        await move(83);
        const hide = await page.addStyleTag({content:'.view-switch .neo-glass-label-copy {visibility:hidden}'});
        const [outside,inside] = await pixels();
        for (const [r,g,b] of [outside,inside]) assert.ok(b>160 && r<75 && g<120, JSON.stringify({outside,inside}));
        await hide.evaluate(el=>el.remove());
        // Compare actual glyphs with the same lifted frame, magnification bypassed.
        // A boundary-only test also passes if the optics silently stop working.
        const shot = async () => (await bar.screenshot({scale:'css'})).toString('base64');
        const bent = await shot();
        const bypass = await page.addStyleTag({content:'.view-switch .neo-glass-label-zoom {transform:none!important}'});
        const straight = await shot();
        await bypass.evaluate(el=>el.remove());
        const changes = await page.evaluate(async images=>{
            const data=await Promise.all(images.map(async png=>{
                const img=new Image();
                img.src='data:image/png;base64,'+png;
                await img.decode();
                const ctx=document.createElement('canvas').getContext('2d');
                ctx.drawImage(img,0,0);
                return ctx.getImageData(0,12,img.width,30);
            }));
            const [a,b]=data, counts=[0,0];
            for(let i=0;i<a.width*a.height;i++){
                const x=i%a.width;
                if(Math.abs(a.data[i*4+2]-b.data[i*4+2])<35)continue;
                if(x<70)counts[0]++;
                if(x>110 && x<175)counts[1]++;
            }
            return counts;
        },[bent,straight]);
        assert.equal(changes[0],0,'List must stay untouched');
        assert.ok(changes[1]>35,'Map text and icon must visibly refract');
        // Darken the whole magnified strip. The outer label
        // must still paint the clean copy, even after reversing the drag.
        await page.addStyleTag({content:`
            .view-switch .neo-glass-label-copy {background:white}
            .view-switch .neo-glass-label-copy > * {visibility:hidden}
            .view-switch .neo-glass-label-zoom {filter:brightness(0)!important}
        `});
        const levels = async () => (await pixels()).map(([r])=>r);
        assert.deepEqual(await levels(),[255,0]);
        await move(0);
        assert.deepEqual(await levels(),[0,255]);
        await page.mouse.up();
        await page.waitForSelector('.neo-glass-label-overlay',{state:'detached'});
        assert.equal(await bar.locator(':scope > .neo-glass-surface').evaluate(el=>el.style.filter),'');
    } finally { await browser.close(); }
});

test('lifted icons and labels stay centered on the original row as they grow', async () => {
    const browser = await launch();
    try {
        const page = await browser.newPage({viewport:{width:1240,height:850},deviceScaleFactor:1.5});
        await page.goto(url.href+'?demo=selection&stop=island');
        await page.waitForSelector('.stop-nav[data-selection-ready]');
        // Distinguish icon and text ink in the final composite, including any
        // filter displacement that would be invisible to DOM measurements.
        await page.addStyleTag({content:`
            .neo-glass-pill .neo-glass-icon {color:red!important}
            .neo-glass-pill .neo-glass-label {color:blue!important}
        `});
        for (const [selector,role,from,to] of [
            ['.stop-nav','link','Island','Harbor'], ['.view-switch','radio','List','Map']
        ]) {
            const bar = page.locator(selector);
            const item = name=>bar.getByRole(role,{name,exact:true});
            const box = await bar.boundingBox(), target = await item(to).boundingBox();
            const ink = async () => {
                const image = await bar.screenshot();
                return page.evaluate(async ({png,left,right})=>{
                    const img = new Image();
                    img.src = 'data:image/png;base64,'+png;
                    await img.decode();
                    const ctx = document.createElement('canvas').getContext('2d');
                    ctx.canvas.width = img.width;
                    ctx.canvas.height = img.height;
                    ctx.drawImage(img,0,0);
                    const {data} = ctx.getImageData(0,0,img.width,img.height);
                    return [0,2].map(channel=>{
                        let min = img.height, max = -1;
                        for(let y=0;y<img.height;y++) for(let x=Math.ceil(left*img.width);x<right*img.width;x++){
                            const i = (y*img.width+x)*4;
                            if(data[i+channel] > Math.max(data[i+1],data[i+2-channel])+110){
                                min = Math.min(y,min);
                                max = Math.max(y,max);
                            }
                        }
                        return {center:(min+max)/2,height:max-min+1};
                    });
                },{png:image.toString('base64'),left:(target.x-box.x)/box.width,right:(target.x+target.width-box.x)/box.width});
            };
            const base = await ink();
            await page.mouse.move(...await midpoint(item(from)));
            await page.mouse.down();
            await page.mouse.move(...await midpoint(item(to)));
            await page.waitForFunction(({selector,x})=>{
                const face = document.querySelector(selector+' .neo-glass-active');
                const r = face.getBoundingClientRect();
                return Math.abs(r.x+r.width/2-x)<1.5 && +face.style.getPropertyValue('--selection-lift')>.999;
            },{selector,x:target.x+target.width/2});
            const held = await ink();
            await page.mouse.up();
            for (const [i,name] of ['icon','text'].entries()) {
                const detail = to+' '+name+' '+JSON.stringify([base[i],held[i]]);
                assert.ok(base[i].height>8 && held[i].height>base[i].height,detail);
                assert.ok(Math.abs(held[i].center-base[i].center)<=2,detail);
            }
            await page.waitForSelector('.neo-glass-label-overlay',{state:'detached'});
        }
    } finally { await browser.close(); }
});
