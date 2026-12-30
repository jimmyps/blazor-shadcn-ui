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
        await page.addInitScript(() => {
            window.thumbnailReads = 0;
            const read = CanvasRenderingContext2D.prototype.getImageData;
            CanvasRenderingContext2D.prototype.getImageData = function(...args) {
                if (this.canvas.width === 48 && this.canvas.height === 48) window.thumbnailReads++;
                return read.apply(this,args);
            };
        });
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
        // A second blur on the wrapper hides the refracted backdrop in Chromium.
        assert.equal(await page.locator('.studio-play neo-material-face').evaluate(el =>
            getComputedStyle(el).backdropFilter), 'none');
        await token('liquid-tint','35%');
        await token('liquid-accent-tint','70%');
        await token('liquid-lighting','0');
        await token('liquid-tint-contrast','90%');
        await token('liquid-rim-reach','90deg');
        await token('liquid-rim-width','10px');
        await token('liquid-rim-light','1.4');
        await token('liquid-bend','200%');
        await token('liquid-zoom','150%');
        await token('liquid-nav-zoom','110%');
        await token('liquid-nav-rim-width','10px');
        await token('liquid-frost','4px');
        await token('liquid-light-bevel','3px');
        await token('liquid-shadow-intensity','0.53');
        assert.equal(await page.locator('#studio-press-intensity').inputValue(),'40');
        const boost = on => page.waitForFunction(on=>
            document.querySelector('.studio-play neo-material-face').hasAttribute('data-contrast-boost') === on,on);
        const protectedTint = () => page.locator('.studio-play neo-material-face').evaluate(el=>
            getComputedStyle(el).getPropertyValue('--glass-tint').trim());
        await button('Ink').click();
        await scene('Ink');
        await boost(false);
        assert.equal(await page.getByLabel('Adaptive contrast').isChecked(),false);
        assert.equal(await protectedTint(),'35%');
        assert.equal(await page.evaluate(()=>window.thumbnailReads),0);
        await page.getByLabel('Adaptive contrast').check();
        await boost(true);
        assert.match(await protectedTint(), /52%/);
        await page.getByLabel('Adaptive contrast').uncheck();
        await boost(false);
        assert.equal(await protectedTint(),'35%');
        await page.getByLabel('Adaptive contrast').check();
        await boost(true);
        await button('White').click();
        await scene('White');
        await boost(false);
        await mode('Dark');
        await token('liquid-press-intensity','30%');
        await token('liquid-lighting','0');
        await token('liquid-light-intensity','0.5');
        await boost(true);
        assert.match(await protectedTint(), /80%/);
        await button('Favorite').click();
        await favorite(true);
        assert.equal(await page.locator('.studio-favorite neo-material-face').evaluate(el=>
            getComputedStyle(el).getPropertyValue('--glass-tint').trim()),'70%');
        await button('Favorite').click();
        await favorite(false);
        await mode('Light');
        await button('Stillwater').click();
        await scene('Stillwater');
        await boost(true);
        const reads = await page.evaluate(()=>window.thumbnailReads);
        assert.ok(reads > 0);
        const canSelect = () => page.locator('.studio-panel h2').evaluate(el=>
            el.dispatchEvent(new Event('selectstart',{bubbles:true,cancelable:true})));
        const outside = await page.locator('.studio-panel h2').boundingBox();
        for (const control of [button('Play'),button('Favorite')]) {
            const rect = await control.boundingBox();
            const face = control.locator('neo-material-face');
            const duration = () => face.evaluate(el=>parseFloat(getComputedStyle(el,'::after').transitionDuration));
            await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);
            await page.mouse.down();
            await control.locator('[data-pressed]').waitFor();
            assert.equal(await duration(),.11);
            assert.equal(await canSelect(),false);
            await page.mouse.move(outside.x+20,outside.y+10,{steps:6});
            assert.equal(await page.evaluate(()=>getSelection().toString()),'');
            await page.mouse.up();
            assert.equal(await canSelect(),true);
            await control.locator('[data-pressed]').waitFor({state:'detached'});
            assert.equal(await duration(),.24);
        }
        assert.equal(await page.evaluate(()=>window.thumbnailReads),reads);
        await favorite(false);
        await button('Play').waitFor();
        const pointer = type => button('Play').dispatchEvent(type,
            {pointerType:'touch',pointerId:7,isPrimary:true,button:0});
        await pointer('pointerdown');
        assert.equal(await canSelect(),false);
        await pointer('pointercancel');
        assert.equal(await canSelect(),true);
        await page.emulateMedia({reducedMotion:'reduce'});
        await button('Play').focus();
        await page.keyboard.down('Space');
        const held = page.locator('.studio-play [data-pressed]');
        await held.waitFor();
        assert.equal(await held.evaluate(el=>getComputedStyle(el,'::after').transitionDuration),'0s');
        assert.equal(await canSelect(),true);
        await button('Favorite').focus();
        await page.keyboard.up('Space');
        await page.emulateMedia({reducedMotion:'no-preference'});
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
        await page.locator('.studio-section summary').filter({hasText:'Lighting'}).click();
        await page.getByLabel('Lighting enabled',{exact:true}).check();
        await token('liquid-lighting','1');
        await page.getByLabel('Lighting enabled',{exact:true}).uncheck();
        await token('liquid-lighting','0');
        await tint.fill('43');
        await token('liquid-tint','43%');
        await mode('Dark');
        await token('liquid-tint','58%');
        await token('liquid-lighting','0');
        await page.getByLabel('Lighting enabled',{exact:true}).check();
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
        await token('liquid-press-intensity','40%');
        assert.doesNotMatch(await code.inputValue(),/:root.dark/);
        await mode('Light');
        await tint.fill('51');
        await token('liquid-tint','51%');
        await mode('Dark');
        await token('liquid-tint','51%');
        await button('Reset').click();
        await token('liquid-tint','58%');
        await token('liquid-lighting','0');
        await mode('Light');
        await token('liquid-tint','51%');

        await choose('Frosted');
        await tint.fill('72');
        await token('frosted-tint','72%');
        assert.match(await button('Play').evaluate(el => getComputedStyle(el).backdropFilter), /blur\(/);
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
        for (const name of ['White','Ivory','Mist','Slate','Ink']) {
            await button(name).click();
            await scene(name);
            await page.waitForFunction(()=>document.querySelector('.studio-scene img').naturalWidth === 1);
            await engine('webgl-picture');
            // A partial repaint must expose the exact color sampled by WebGL,
            // even when the stretched image isn't painted behind the control.
            const color=await page.locator('.studio-scene').evaluate(async el=>{
                const source=el.querySelector('img[data-glass-backdrop]');
                await source.decode();
                const ctx=document.createElement('canvas').getContext('2d');
                ctx.drawImage(source,0,0);
                const [r,g,b]=ctx.getImageData(0,0,1,1).data;
                return {paint:getComputedStyle(el).backgroundColor,texture:`rgb(${r}, ${g}, ${b})`};
            });
            assert.equal(color.paint,color.texture,name);
        }
        await mode('Dark');
        await scene('Ink');
        await button('Next scene').click();
        await scene('Stillwater');
        await page.locator('.studio-scene img[data-glass-backdrop]').waitFor({state:'visible'});
        await favorite(true);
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

test('provider selection bars magnify locally, commit once and clean up across materials', async () => {
    const browser = wk ? await webkit.launch({executablePath:webkit.executablePath()}) :
        await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
    try {
        const page = await browser.newPage({viewport:{width:1240,height:850},hasTouch:true});
        const errors = [];
        page.on('pageerror',e=>errors.push(e.message));
        await page.route('https://**/*',r=>r.abort());
        await page.goto(url.href);
        const button = name => page.getByRole('button',{name,exact:true});
        const radio = name => page.getByRole('radio',{name,exact:true});
        const nav = page.locator('.studio-nav [role=navigation]');
        const days = page.locator('.studio-days [role=group]');
        const ready = () => page.waitForFunction(()=>document.querySelectorAll(
            '[data-neo-selection][data-selection-ready] > neo-material-face[data-glass-ready]').length === 2);
        const scene = title => page.getByRole('heading',{name:title,exact:true}).waitFor();
        const midpoint = async item => {
            const r = await item.boundingBox();
            return [r.x + r.width/2, r.y + r.height/2];
        };
        await page.locator('.studio-play [data-glass-ready]').waitFor();
        await page.getByRole('link',{name:'Nav & segments'}).click();
        await ready();
        await scene('Sunrise');
        const selectedTints = () => page.locator('[data-neo-selection] .neo-glass-active')
            .evaluateAll(items=>items.map(el=>getComputedStyle(el).getPropertyValue('--accent-tint').trim()));
        assert.deepEqual(await selectedTints(),['70%','70%']);
        assert.equal(await page.getByLabel('Adaptive contrast').isChecked(),false);
        const explore=button('Explore'), stays=button('Stays'), one=radio('Day 1'), two=radio('Day 2');
        await page.waitForFunction(()=>document.querySelector('.studio-days [aria-checked=true]'));
        await page.waitForFunction(engine=>document.querySelectorAll(
            '[data-neo-selection] > neo-material-face[data-glass-renderer="'+engine+'"]').length === 2,
            wk?'webgl-picture':'native-svg-backdrop');
        const drag = async (bar,start,end) => {
            const startAt = await midpoint(start), endAt = await midpoint(end);
            await bar.evaluate(el=>{
                window.activations = 0;
                window.addEventListener('click',e=>{ if(el.contains(e.target.closest('button'))) window.activations++; },true);
            });
            assert(await bar.evaluate(el=>Number(getComputedStyle(el.querySelector('button')).zIndex) >
                Number(getComputedStyle(el.querySelector('.neo-glass-active')).zIndex)));
            await page.mouse.move(...startAt);
            await page.mouse.down();
            await page.mouse.move(...endAt,{steps:6});
            await bar.locator('.neo-glass-active[data-glass-renderer]').waitFor();
            await bar.locator('.neo-glass-label-zoom').waitFor();
            assert.equal(await bar.locator('.neo-glass-active').getAttribute('data-glass-renderer'),
                wk?'svg-content':'native-svg-backdrop');
            assert.equal(await start.evaluate(el=>el.matches('[aria-current=page],[aria-checked=true]')),true);
            await page.mouse.up();
            await bar.locator('.neo-glass-label-zoom').waitFor({state:'detached'});
            assert.equal(await page.evaluate(()=>window.activations),1);
        };
        await drag(nav,explore,stays);
        await scene('Pine lodge');
        await drag(days,one,two);
        await scene('Base camp');
        await two.press('ArrowLeft');
        await scene('Pine lodge');
        await stays.press('Home');
        assert(await explore.evaluate(el=>el===document.activeElement));
        await explore.press('Enter');
        await scene('Sunrise');
        await page.getByText('Selection motion',{exact:true}).click();
        await page.getByLabel('Nav glass scale',{exact:true}).fill('134');
        await page.waitForFunction(()=>getComputedStyle(document.querySelector('[data-neo-selection=nav]'))
            .getPropertyValue('--selection-glass-scale').trim()==='134%');
        assert.equal(await days.evaluate(el=>getComputedStyle(el).getPropertyValue('--selection-glass-scale').trim()),'120%');
        const scale = page.getByLabel('Segment content scale',{exact:true});
        assert.equal(await scale.inputValue(),'114.5');
        await scale.fill('123.5');
        await page.waitForFunction(()=>getComputedStyle(document.querySelector('[data-neo-selection=segments]'))
            .getPropertyValue('--selection-content-scale').trim()==='123.5%');
        await button('Dark').click();
        await page.waitForFunction(()=>[...document.querySelectorAll('[data-neo-selection] > neo-material-face > .neo-glass-surface')]
            .every(el=>getComputedStyle(el,'::before').opacity==='0'));
        assert.deepEqual(await selectedTints(),['70%','70%']);
        await button('Ink').click();
        await stays.click();
        await scene('Pine lodge');
        for (const mode of ['Classic','Sculpted','Frosted','Liquid']) {
            await button(mode).click();
            await page.locator('.studio-scene[data-material='+mode+']').waitFor();
            await scene('Pine lodge');
            if (mode==='Liquid') await ready();
            else assert.equal(await page.locator('neo-material-face,[data-selection-ready],filter[id^=neo-selection-]').count(),0);
        }
        await page.setViewportSize({width:375,height:810});
        await two.tap();
        await scene('Base camp');
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        await page.emulateMedia({reducedMotion:'reduce'});
        await page.mouse.move(...await midpoint(stays));
        await page.mouse.down();
        await page.mouse.move(...await midpoint(explore),{steps:4});
        assert.equal(await nav.getAttribute('data-selection-lifted'),null);
        await page.mouse.up();
        await page.getByRole('link',{name:'Button & Toggle'}).click();
        await button('Play').waitFor();
        assert.equal(await page.locator('[data-selection-ready],filter[id^=neo-selection-]').count(),0);
        assert.deepEqual(errors,[]);
    } finally {
        await browser.close();
    }
});

test('repeated drags snap to the release item after diagonal starts and off-center grabs', async () => {
    const browser = wk ? await webkit.launch({executablePath:webkit.executablePath()}) :
        await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
    try {
        const page = await browser.newPage({viewport:{width:1240,height:850}});
        await page.route('https://**/*', r=>r.abort());
        await page.goto(url.href+'?demo=selection');
        await page.waitForFunction(()=>document.querySelectorAll('[data-selection-ready] > button:is([aria-checked=true],[aria-current=page])').length===2);
        for (const kind of ['nav','segments']) {
            const bar = page.locator('[data-neo-selection='+kind+']');
            const buttons = bar.locator(':scope > button');
            let from = buttons.first(), to = buttons.last();
            // Reverse direction without waiting for the lift to settle.
            for (const path of ['center','center','drift','edge','edge','drift']) {
                const a = await from.boundingBox(), b = await to.boundingBox();
                const fraction = path !== 'edge' ? .5 : a.x < b.x ? .86 : .14;
                const x = a.x + a.width*fraction, y = a.y + a.height/2;
                await page.mouse.move(x,y);
                await page.mouse.down();
                if (path==='drift') await page.mouse.move(x+2,y+8);
                await page.mouse.move(b.x+b.width*(1-fraction),b.y+b.height/2,{steps:5});
                await page.mouse.up();
                await page.waitForFunction(el=>el.matches('[aria-current=page],[aria-checked=true]'),
                    await to.elementHandle(),{timeout:4000});
                [from,to] = [to,from];
            }
            await page.waitForFunction(el=>{
                const bar=el.parentElement, face=bar.querySelector('.neo-glass-active');
                return !bar.hasAttribute('data-selection-lifted') &&
                    Math.abs(face.getBoundingClientRect().left-el.getBoundingClientRect().left)<1;
            },await from.elementHandle());
        }
    } finally { await browser.close(); }
});

test('quick releases commit both selections before the minimum lift expires, even without a move', async () => {
    const browser = wk ? await webkit.launch({executablePath:webkit.executablePath()}) :
        await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
    try {
        const page = await browser.newPage({viewport:{width:1280,height:900}});
        await page.route('https://**/*',r=>r.abort());
        const errors = [];
        page.on('pageerror',e=>errors.push(e.message));
        await page.goto(url.href+'?demo=selection');
        await page.waitForFunction(()=>document.querySelectorAll('[data-selection-ready] > button:is([aria-current=page],[aria-checked=true])').length===2);
        for (const kind of ['nav','segments']) {
            const bar = page.locator('[data-neo-selection='+kind+']');
            // Dispatch in a single task so no spring frame or hold timer can
            // run between pickup, release and the activation assertion.
            for (const jitter of [false,true,false,true]) {
                const result = await bar.evaluate((el,jitter)=>{
                    const buttons = [...el.querySelectorAll(':scope > button')];
                    const from = buttons.find(b=>b.matches('[aria-current=page],[aria-checked=true]'));
                    const to = from === buttons[0] ? buttons.at(-1) : buttons[0];
                    const clicks = [];
                    const count = e=>{if(el.contains(e.target)) clicks.push(buttons.indexOf(e.target));};
                    window.addEventListener('click',count,true);
                    function send(target,type,offset=0) {
                        const r=target.getBoundingClientRect();
                        target.dispatchEvent(new PointerEvent(type,{
                            bubbles:true,isPrimary:true,pointerId:1,pointerType:'mouse',button:0,
                            buttons:type==='pointerup'?0:1,clientX:r.x+r.width/2+offset,clientY:r.y+r.height/2
                        }));
                    }
                    send(from,'pointerdown');
                    if(jitter) send(from,'pointermove',2);
                    send(to,'pointerup');
                    window.removeEventListener('click',count,true);
                    return {clicks,index:buttons.indexOf(to)};
                },jitter);
                assert.deepEqual(result.clicks,[result.index]);
                await page.waitForFunction(el=>el.matches('[aria-current=page],[aria-checked=true]'),
                    await bar.locator(':scope > button').nth(result.index).elementHandle());
            }
        }
        await page.getByRole('heading',{name:'Sunrise'}).waitFor();
        assert.deepEqual(errors,[]);
    } finally { await browser.close(); }
});

test('selection survives capture loss and an echoed pickup, while real reversals still cancel the change', async () => {
    const browser = wk ? await webkit.launch({executablePath:webkit.executablePath()}) :
        await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
    try {
        const page = await browser.newPage({viewport:{width:448,height:840},deviceScaleFactor:2});
        await page.route('https://**/*', r=>r.abort());
        await page.goto(url.href+'?demo=selection&trace=1');
        await page.getByText(/Local drag trace/).waitFor();
        await page.waitForFunction(()=>document.querySelectorAll('[data-selection-ready]').length===2);
        const session = wk ? null : await page.context().newCDPSession(page);
        for (const kind of ['nav','segments']) {
            const bar = page.locator('[data-neo-selection='+kind+']');
            await bar.evaluate(el=>{
                window.activations = [];
                el.addEventListener('pointerdown',e=>window.dragId=e.pointerId,true);
                window.addEventListener('click',e=>{
                    if(el.contains(e.target) && !e.isTrusted) window.activations.push(e.target.textContent.trim());
                },true);
            });
            const buttons = bar.locator(':scope > button');
            for (const path of ['lost','reverse',...(wk ? [] : ['zero-buttons','echo'])]) {
                await buttons.last().click();
                await page.waitForFunction(el=>el.matches('[aria-current=page],[aria-checked=true]'),await buttons.last().elementHandle());
                const a = await buttons.last().boundingBox(), b = await buttons.first().boundingBox();
                const x = a.x+a.width*.65, y = a.y+a.height/2;
                await page.evaluate(()=>window.activations.length=0);
                await page.mouse.move(x,y);
                await page.mouse.down();
                const destination = b.x+b.width*.5;
                await page.mouse.move(path==='zero-buttons' ? destination+3 : destination,y,{steps:5});
                if (path==='lost') {
                    await bar.evaluate(el=>el.releasePointerCapture(window.dragId));
                    await page.mouse.move(b.x+b.width*.45,y);
                }
                if (path==='zero-buttons') {
                    // Chromium drops capture before a final move with buttons=0.
                    // The actual pointerup at that same position must still commit.
                    await session.send('Input.dispatchMouseEvent',{
                        type:'mouseMoved',buttons:0,x:destination,y
                    });
                    assert.deepEqual(await page.evaluate(()=>window.activations),[]);
                }
                if (path==='reverse') await page.mouse.move(x,y,{steps:4});
                if (path==='echo' || path==='zero-buttons') {
                    // Release without sending any further moves.
                    await session.send('Input.dispatchMouseEvent',{
                        type:'mouseReleased',button:'left',buttons:0,x:path==='echo' ? x : destination,y,clickCount:1
                    });
                } else await page.mouse.up();
                const expected = path==='reverse' ? buttons.last() : buttons.first();
                await page.waitForFunction(el=>!el.hasAttribute('data-selection-lifted'),await bar.elementHandle());
                const label = (await expected.textContent()).trim();
                const trace = await page.locator('neo-selection-trace').innerText();
                if (path==='lost') assert.match(trace.split('\n')[0],/capture lost/);
                if (path==='zero-buttons') assert.match(trace.split('\n')[0],/capture lost, buttons=0/);
                assert.match(trace.split('\n')[1], new RegExp('Click '+label+' · Selected '+label));
                assert.deepEqual(await page.evaluate(()=>window.activations),[label],kind+' '+path);
                assert.equal(await bar.locator(':scope > :is([aria-current=page],[aria-checked=true])').innerText(),label);
                const heading = path==='reverse' ? (kind==='nav' ? 'Pine lodge' : 'Golden hour') : 'Sunrise';
                await page.getByRole('heading',{name:heading,exact:true}).waitFor();
            }
            if (kind==='nav') await buttons.first().click();
        }
    } finally { await browser.close(); }
});

test('Liquid selection settles into the hovered item without a second fill or size rebound', async () => {
    const browser = wk ? await webkit.launch({executablePath:webkit.executablePath()}) :
        await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
    try {
        const page = await browser.newPage({viewport:{width:448,height:840}});
        await page.route('https://**/*',r=>r.abort());
        await page.goto(url.href+'?demo=selection');
        await page.waitForFunction(()=>document.querySelectorAll('[data-selection-ready]').length===2);
        for (const kind of ['nav','segments']) {
            if (kind==='segments') await page.getByRole('button',{name:'Dark',exact:true}).click();
            const bar = page.locator('[data-neo-selection='+kind+']');
            const [start,end] = await bar.evaluate(el=>{
                // Slow the springs so even a software renderer samples the handoff.
                el.style.setProperty('--selection-slow','2');
                // Isolate size from velocity flex. WebKit rounds the pointer
                // to integer pixels, so a centered release can still travel.
                el.style.setProperty('--selection-stretch','0px');
                return [...el.querySelectorAll(':scope > button')].map(button=>{
                    const r=button.getBoundingClientRect();
                    return [r.x+r.width/2,r.y+r.height/2];
                });
            });
            await page.mouse.move(...start);
            await page.mouse.down();
            await page.mouse.move(...end,{steps:6});
            await page.waitForFunction(el=>+el.querySelector('.neo-glass-active').style.getPropertyValue('--selection-lift')>.9999,
                await bar.elementHandle());
            await bar.evaluate(el=>{
                const face = el.querySelector('.neo-glass-active');
                const button = el.querySelectorAll(':scope > button')[1];
                const box = button.getBoundingClientRect();
                window.landing = new Promise(resolve=>{
                    const frames = [];
                    function sample() {
                        const r=face.getBoundingClientRect(), hover=getComputedStyle(face,'::after');
                        const lift=+face.style.getPropertyValue('--selection-lift');
                        frames.push({lift,width:r.width/box.width,height:r.height/box.height,left:r.left-box.left,
                            copies:el.hasAttribute('data-label-lensing'),opacity:+hover.opacity,
                            fill:getComputedStyle(face).backgroundColor,
                            tint:hover.backgroundColor,button:getComputedStyle(button).backgroundColor});
                        if (lift>0) requestAnimationFrame(sample);
                        else resolve(frames);
                    }
                    window.addEventListener('pointerup',()=>requestAnimationFrame(sample),{once:true});
                });
            });
            await page.mouse.up();
            await page.waitForFunction(el=>+el.style.getPropertyValue('--selection-lift')===0,
                await bar.locator('.neo-glass-active').elementHandle());
            const frames=await page.evaluate(async ()=>{
                const samples=await window.landing;
                // Measure the actual fill after recording so color conversion
                // stays out of the animation and works across CSS color formats.
                const canvas=document.createElement('canvas');
                canvas.width=samples.length;
                canvas.height=1;
                const ctx=canvas.getContext('2d');
                samples.forEach(({fill},i)=>{
                    ctx.fillStyle=fill;
                    ctx.fillRect(i,0,1,1);
                });
                const pixels=ctx.getImageData(0,0,canvas.width,1).data;
                return samples.map((sample,i)=>({...sample,alpha:pixels[4*i+3]/255}));
            });
            const final=frames.at(-1);
            assert.ok(Math.abs(final.left)<.05 && Math.abs(final.width-1)<.001 && Math.abs(final.height-1)<.001);
            assert.ok(frames.some(f=>f.copies && f.lift<.25 && f.tint===final.tint));
            for (const frame of frames) {
                const reveal=(1-frame.lift)**2;
                assert.ok(Math.abs(frame.opacity-reveal)<.001);
                assert.ok(Math.abs(frame.alpha-.7*reveal)<.006);
                assert.ok(Math.abs(frame.height-(1+.2*frame.lift))<.003);
                assert.ok(Math.abs(frame.width-(1+.2*frame.lift))<.003);
            }
            await page.mouse.move(1,1);
            await page.waitForFunction(el=>getComputedStyle(el.querySelector('.neo-glass-active'),'::after').backgroundColor===
                getComputedStyle(el.querySelectorAll(':scope > button')[1]).backgroundColor,await bar.elementHandle());
            assert.notEqual(final.tint,final.button);
        }
    } finally { await browser.close(); }
});

test('touch selection tracks outside the bar, survives capture loss and respects cancellation', {skip:wk}, async () => {
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
    try {
        const page=await browser.newPage({viewport:{width:820,height:1024},isMobile:true,hasTouch:true,deviceScaleFactor:2});
        const errors=[];
        page.on('pageerror',error=>errors.push(error.message));
        await page.route('https://**/*',r=>r.abort());
        await page.goto(url.href+'?demo=selection');
        await page.waitForFunction(()=>document.querySelectorAll('[data-selection-ready]').length===2);
        await page.evaluate(()=>{
            document.body.style.minHeight='220vh';
            document.querySelector('.studio-scene').style.setProperty('--neo-liquid-renderer','webgl');
        });
        await page.waitForFunction(()=>document.querySelectorAll('[data-neo-selection] > neo-material-face[data-glass-renderer=webgl-picture]').length===2);
        const session=await page.context().newCDPSession(page);
        const touch=(type,x,y)=>session.send('Input.dispatchTouchEvent',{
            type:'touch'+type,touchPoints:x==null?[]:[{x,y,id:1}]
        });
        for(const kind of ['segments','nav']) {
            const bar=page.locator('[data-neo-selection='+kind+']');
            const [a,b]=await bar.evaluate(el=>{
                const canvas=el.querySelector('canvas.neo-glass-webgl');
                window.probe={clicks:0,canvas,uploads:canvas.dataset.textureUploads};
                el.addEventListener('pointerdown',e=>probe.id=e.pointerId);
                window.addEventListener('click',e=>{if(el.contains(e.target) && !e.isTrusted) probe.clicks++;},true);
                return [...el.querySelectorAll(':scope > button')].map(btn=>{
                    const r=btn.getBoundingClientRect();
                    return [r.x+r.width/2,r.y+r.height/2];
                });
            });
            const selected=()=>bar.evaluate(el=>[...el.querySelectorAll(':scope > button')]
                .findIndex(btn=>btn.matches('[aria-checked=true],[aria-current=page]')));
            const [x,y]=a, [end]=b;
            // Cross the selection threshold before the browser's pan threshold.
            // The next move is outside the bar and predominantly vertical.
            await touch('Start',x,y);
            await touch('Move',x+8,y);
            await touch('Move',x+10,y-68);
            await touch('Move',end,y-95);
            // The lens must follow the fingertip before release, while
            // the accessible value stays on the previous selection.
            await page.waitForFunction(([el,end])=>{
                const r=el.querySelector('.neo-glass-active[data-glass-renderer=svg-content]')?.getBoundingClientRect();
                return r && Math.abs(r.x+r.width/2-end)<2;
            },[await bar.elementHandle(),end],{timeout:5000});
            assert.equal(await selected(),0);
            await touch('End');
            await page.waitForFunction(el=>el.matches('[aria-current=page],[aria-checked=true]'),
                await bar.locator(':scope > button').nth(1).elementHandle());
            assert.equal(await page.evaluate(()=>scrollY),0);

            await touch('Start',end,y);
            await touch('Move',end-24,y);
            await touch('Move',end-30,y);
            assert.ok(await bar.evaluate(el=>el.hasPointerCapture(probe.id)));
            await bar.evaluate(el=>el.releasePointerCapture(probe.id));
            await touch('Move',x-18,y-75);
            await touch('Move',end,y);
            await touch('Move',x,y-80);
            await touch('End');
            await page.waitForFunction(el=>el.matches('[aria-current=page],[aria-checked=true]'),
                await bar.locator(':scope > button').first().elementHandle());

            await touch('Start',x,y);
            await touch('Move',end,y);
            await touch('Move',end,y-80);
            await touch('Cancel');
            await page.waitForFunction(el=>!el.hasAttribute('data-selection-lifted'),await bar.elementHandle());
            assert.equal(await selected(),0);
            assert.equal(await page.evaluate(()=>probe.clicks),2);
            assert.ok(await bar.evaluate(el=>probe.canvas===el.querySelector('canvas.neo-glass-webgl') &&
                probe.canvas.dataset.textureUploads===probe.uploads));
        }
        assert.deepEqual(errors,[]);
    } finally { await browser.close(); }
});
