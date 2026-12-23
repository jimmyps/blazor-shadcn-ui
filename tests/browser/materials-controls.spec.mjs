import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';

const url = new URL('/experiments/glass/interactions/?demo=controls',process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179');
const wk = process.env.NEOUI_WEBKIT === '1';
const launch = () => wk ? webkit.launch({executablePath:webkit.executablePath()}) :
    chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});

async function open(browser,options) {
    const page = await browser.newPage(options);
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(16000);
    await page.goto(url.href);
    await page.waitForSelector('[data-controls-ready] .camera-switch[aria-checked]');
    await page.waitForSelector('.camera-heart[aria-pressed] [data-glass-ready]');
    const role = (type,name)=>page.getByRole(type,{name,exact:true});
    return {page,errors,role,grid:role('switch','Grid'),range:role('slider','Exposure'),heart:role('button','Favorite')};
}

test('switch previews, commits once, resists a short drag and follows keyboard state',async()=>{
    const browser = await launch();
    try {
        const {page,grid,errors,role} = await open(browser,{viewport:{width:1230,height:850}});
        assert.equal(await page.locator('filter[id^=neo-selection-]').count(),0,'no lens on initial paint');
        const knob = grid.locator('[data-neo-field-state]');
        const box = await grid.boundingBox(), y = box.y+box.height/2;
        const down = async dx=>{
            await page.mouse.move(box.x+dx,y);
            await page.mouse.down();
        };
        await grid.evaluate(el=>{
            window.changes=[];
            const observer=new MutationObserver(()=>{
                const next=el.getAttribute('aria-checked');
                if(next!==window.changes.at(-1))window.changes.push(next);
            });
            observer.observe(el,{attributeFilter:['aria-checked']});
        });
        const held = page.locator('.switch-track[style*="filter"]');
        const color = () => page.locator('.switch-track').evaluate(el=>getComputedStyle(el,'::before').backgroundColor);
        const muted = await color();
        const duration = () => page.locator('.switch-track').evaluate(el=>
            parseFloat(getComputedStyle(el,'::before').transitionDuration)*1000);
        const settleColor = () => page.waitForFunction(()=>{
            const track=document.querySelector('.switch-track');
            return !track.getAnimations({subtree:true}).some(a=>a.playState==='running');
        });
        await down(21);
        await held.waitFor();
        await page.mouse.move(box.x+45,y,{steps:4});
        assert.equal(await grid.getAttribute('aria-checked'),'false');
        assert.equal(await duration(),380);
        const changing = await color();
        await settleColor();
        const green = await color();
        assert.notEqual(changing,green,'preview should blend toward green');
        assert.notEqual(green,muted);
        await page.mouse.move(box.x+36,y);
        assert.equal(await color(),green,'a small reversal retains the preview');
        await page.mouse.move(box.x+29,y);
        assert.equal(await duration(),250);
        await settleColor();
        assert.equal(await color(),muted);
        await page.mouse.move(box.x+45,y);
        await page.waitForFunction(()=>+document.querySelector('.camera-switch [data-neo-field-state]').style.getPropertyValue('--knob-tint')<.03);
        assert.equal(await page.locator('.camera-grid').evaluate(el=>getComputedStyle(el).opacity),'0');
        assert.ok((await knob.boundingBox()).width>34);
        assert.deepEqual(await grid.boundingBox(),box);
        await page.mouse.up();
        await held.waitFor({state:'detached'});
        assert.deepEqual(await page.evaluate(()=>window.changes),['true']);
        assert.ok(await page.locator('.camera-grid').evaluate(el=>+getComputedStyle(el).opacity>0));
        await settleColor();
        assert.equal(await color(),green);
        await down(51);
        await page.mouse.move(box.x+25,y);
        await settleColor();
        assert.equal(await color(),muted,'preview off before committing');
        assert.equal(await grid.getAttribute('aria-checked'),'true');
        await page.mouse.move(box.x+42,y);
        await settleColor();
        assert.equal(await color(),green);
        await page.mouse.up();
        assert.equal(await grid.getAttribute('aria-checked'),'true');
        await grid.press('Space');
        await page.waitForSelector('.camera-switch[aria-checked=false]');
        await held.waitFor({state:'detached'});
        await role('slider','Color on').press('Home');
        await role('slider','Switch stretch').press('Home');
        await down(21);
        await held.waitFor();
        assert.ok(Math.abs((await knob.boundingBox()).width-34)<.01);
        await page.mouse.up();
        await page.waitForSelector('.camera-switch[aria-checked=true]');
        assert.equal(await duration(),0);
        assert.deepEqual(errors,[]);
    } finally {await browser.close();}
});

test('exposure, toggle and motion controls survive live theme changes and reset independently',async()=>{
    const browser = await launch();
    try {
        const {page,range,heart,grid,role,errors} = await open(browser,{viewport:{width:1160,height:850}});
        assert.equal(await role('checkbox','Show value').isChecked(),false);
        await role('slider','Drag tint').press('Home');
        await role('checkbox','Show value').check();
        const thumb = page.locator('.exposure-thumb');
        const rail = page.locator('.exposure-track');
        const lens = thumb.locator('span');
        const r = await range.boundingBox(),y=r.y+r.height/2;
        await page.mouse.move(r.x+18+.6*(r.width-36),y);
        await page.mouse.down();
        await page.waitForFunction(()=>document.querySelector('.exposure-thumb').getBoundingClientRect().height>38);
        await page.waitForFunction(()=>+document.querySelector('.exposure-thumb').style.getPropertyValue('--knob-tint')<.01);
        const filter = await rail.evaluate(el=>el.style.filter);
        assert.match(filter,/neo-selection-/);
        for(const f of [.25,.78]) {
            const x = r.x+18+f*(r.width-36);
            await page.mouse.move(x,y,{steps:5});
            const current = Number(await range.inputValue());
            assert.ok(Math.abs(current-f*100)<=1);
            assert.equal(Number(await lens.textContent()),current);
            const rect = await lens.boundingBox();
            assert.ok(Math.abs(rect.x+rect.width/2-x)<4 && Math.abs(rect.y+rect.height/2-y)<1);
            const fill=await rail.locator('span').boundingBox();
            assert.ok(Math.abs(fill.x+fill.width-x)<4, 'live fill follows the native value');
            assert.equal(await rail.evaluate(el=>el.style.filter),filter);
            assert.equal(await page.locator('.camera').evaluate(el=>+el.style.getPropertyValue('--exposure')),current/100);
        }
        await page.mouse.up();
        await range.press('End');
        await range.press('ArrowLeft');
        await page.locator('.exposure-reading').filter({hasText:'99%'}).waitFor();
        await role('checkbox','Show value').uncheck();
        await range.press('Home');
        await page.waitForFunction(()=>+getComputedStyle(document.querySelector('.exposure-thumb span')).opacity===0);
        await heart.press('Space');
        await page.waitForSelector('.camera-heart[aria-pressed=true]');
        await page.waitForFunction(()=>!document.querySelector('.camera-heart').style.getPropertyValue('--press-transform'));
        const anchor=await heart.boundingBox();
        await page.mouse.move(anchor.x+27,anchor.y+27);
        await page.mouse.down();
        await page.mouse.move(anchor.x+80,anchor.y+30);
        await page.waitForSelector('.camera-heart [data-pressed]');
        await page.waitForFunction(()=>document.querySelector('.camera-heart .neo-material-label').getBoundingClientRect().width>26);
        assert.equal(await heart.getAttribute('aria-pressed'),'true');
        assert.deepEqual(await heart.boundingBox(),anchor);
        await page.mouse.up();
        await grid.click();
        await page.waitForSelector('.camera-switch[aria-checked=true]');
        await role('button','Dark mode').click();
        for(const preset of ['Classic','Sculpted','Frosted','Liquid']) {
            await role('button',preset).click();
            await page.waitForSelector('.interaction-lab[data-preset='+preset+']');
            assert.equal(await role('slider','Lens lift').isEnabled(),preset==='Liquid');
            assert.equal(await grid.getAttribute('aria-checked'),'true');
            assert.equal(await heart.getAttribute('aria-pressed'),'true');
            assert.equal(await range.inputValue(),'0');
        }
        await role('slider','Lens lift').press('End');
        await role('checkbox','Slow motion · ¼×').check();
        await role('button','Reset control settings').click();
        await page.getByRole('checkbox',{name:'Slow motion · ¼×',checked:false}).waitFor();
        assert.equal(await role('slider','Lens lift').inputValue(),'14');
        assert.equal(await role('slider','Drag tint').inputValue(),'2');
        assert.equal(await role('checkbox','Show value').isChecked(),false);
        assert.equal(await role('checkbox','Slow motion · ¼×').isChecked(),false);
        assert.equal(await range.inputValue(),'0');
        await role('checkbox','Disable controls').check();
        await page.getByRole('switch',{name:'Grid',disabled:true}).waitFor();
        for(const control of [grid,range,heart]) assert.equal(await control.isDisabled(),true);
        await role('checkbox','Disable controls').uncheck();
        await page.getByRole('slider',{name:'Exposure',disabled:false}).waitFor();
        // Verify disposal with a live filter before remounting.
        await range.press('End');
        await page.waitForSelector('.exposure-track[style*="filter"]');
        await role('link','Buttons').click();
        await page.waitForSelector('.press-scene');
        await page.waitForSelector('filter[id^=neo-selection-]',{state:'detached'});
        await role('link','Controls').click();
        await page.waitForSelector('[data-controls-ready] .camera-switch[aria-checked]');
        assert.equal(await grid.count(),1);
        await page.emulateMedia({reducedMotion:'reduce'});
        await page.waitForSelector('filter[id^=neo-selection-]',{state:'detached'});
        await range.press('End');
        assert.equal(await range.inputValue(),'100');
        assert.equal((await thumb.boundingBox()).height,28);
        assert.equal(await page.locator('.switch-track').evaluate(el=>
            parseFloat(getComputedStyle(el,'::before').transitionDuration)),0);
        assert.deepEqual(errors,[]);
    } finally {await browser.close();}
});

test('phone touch commits and cancels switch drags and moves the native range', {skip:wk},async()=>{
    const browser=await launch();
    try {
        const {page,grid,range,heart,errors}=await open(browser,{viewport:{width:390,height:844},isMobile:true,hasTouch:true});
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
        const session=await page.context().newCDPSession(page);
        const touch=(type,x,y)=>session.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints:x==null?[]:[{x,y,id:1}]});
        const r=await grid.boundingBox();
        for(const action of ['Cancel','End']) {
            await touch('Start',r.x+21,r.y+24);
            await touch('Move',r.x+52,r.y+24);
            await page.waitForSelector('.switch-track[style*="filter"]');
            assert.equal(await page.locator('.grid-switch').getAttribute('data-preview'),'true');
            // CDP can acknowledge a touch before the browser delivers its pointer event.
            // Check the preview immediately after that event reaches the window.
            await page.evaluate(type=>{
                window.previewAtRelease = undefined;
                window.addEventListener(type,()=>{
                    window.previewAtRelease = document.querySelector('.grid-switch').getAttribute('data-preview');
                },{once:true});
            },action==='Cancel' ? 'pointercancel' : 'pointerup');
            await touch(action);
            await page.waitForFunction(()=>window.previewAtRelease!==undefined);
            assert.equal(await page.evaluate(()=>window.previewAtRelease),null);
            await page.waitForSelector('.switch-track[style*="filter"]',{state:'detached'});
            assert.equal(await grid.getAttribute('aria-checked'),String(action==='End'));
        }
        const b=await range.boundingBox();
        await touch('Start',b.x+b.width*.6,b.y+24);
        await touch('Move',b.x+b.width*.2,b.y+24);
        await touch('End');
        assert.ok(Number(await range.inputValue())<30);
        await heart.tap();
        await page.waitForSelector('.camera-heart[aria-pressed=true]');
        assert.deepEqual(errors,[]);
    } finally {await browser.close();}
});

test('Original and Refined preserve the camera and allow independent comparisons',async()=>{
    const browser=await launch();
    try {
        const {page,grid,range,role,errors}=await open(browser,{viewport:{width:1200,height:900}});
        const original=role('button','Original'), refined=role('button','Refined');
        const flex=role('checkbox','Acceleration stretch'), springs=role('checkbox','Independent springs');
        const hold=role('slider','Minimum lift time');
        assert.equal(await refined.getAttribute('aria-pressed'),'true');
        await role('slider','Optical speed').press('Home');
        await role('slider','Size bounce').press('End');
        await hold.press('End');
        await role('checkbox','Slow motion · ¼×').check();
        await grid.click();
        assert.equal(await grid.getAttribute('aria-checked'),'true');
        const knob=grid.locator('[data-neo-field-state]');
        // A quick tap commits immediately. Geometry overshoots while the slower
        // optical spring is still transitioning toward the fully clear lens.
        await page.waitForFunction(()=>{
            const el=document.querySelector('.camera-switch [data-neo-field-state]');
            return el.getBoundingClientRect().height>37.1 && +el.style.getPropertyValue('--knob-tint')>.4;
        });
        await original.click();
        await page.waitForSelector('.controls-study[data-refined=false]');
        assert.equal(await original.getAttribute('aria-pressed'),'true');
        assert.equal(await flex.count(),0);
        assert.equal(await role('checkbox','Show value').isChecked(),true);
        assert.equal(await role('slider','Drag tint').count(),0);
        assert.equal(await grid.getAttribute('aria-checked'),'true');
        assert.equal((await knob.boundingBox()).height,28);
        await range.press('End');
        await page.waitForSelector('.exposure-track[style*="filter"]');
        await refined.click();
        assert.equal(await range.inputValue(),'100');
        assert.equal(await hold.inputValue(),'350');
        assert.equal(await role('slider','Drag tint').inputValue(),'2');
        await springs.uncheck();
        await hold.waitFor({state:'detached'});
        assert.ok(await flex.isChecked());
        await springs.check();
        await flex.uncheck();
        await role('slider','Flex strength').waitFor({state:'detached'});
        assert.equal(await role('slider','Optical speed').inputValue(),'50');
        await role('button','Reset control settings').click();
        await role('slider','Flex strength').waitFor();
        assert.equal(await hold.inputValue(),'220');
        assert.equal(await role('slider','Size bounce').inputValue(),'38');
        assert.equal(await role('slider','Flex strength').inputValue(),'100');
        assert.equal(await range.inputValue(),'100');
        assert.deepEqual(errors,[]);
    } finally {await browser.close();}
});
