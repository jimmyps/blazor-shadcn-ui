import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {mkdir} from 'node:fs/promises';

const url=new URL('/experiments/glass/notes',process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179');
const output=process.env.MATERIAL_SCREENSHOTS;

test('Notes keeps the Liquid rim on both portal levels without a lamp, supports keyboard and touch and preserves drafts',async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined});
    try {
        for (const width of [1024,390]) {
            const touch=width<600;
            const page=await browser.newPage({viewport:{width,height:850},isMobile:touch,hasTouch:touch,deviceScaleFactor:touch?2:1});
            page.setDefaultTimeout(18000);
            const errors=[];
            page.on('pageerror',e=>errors.push(e.message));
            const role=(type,name)=>page.getByRole(type,{name,exact:true});
            const more=role('button','Note actions');
            const recent=role('menuitem','Recent Notes');
            const open=async()=>{
                await page.waitForSelector('.note-more[data-state=closed]');
                if(touch) { await more.tap(); await recent.tap(); }
                else { await more.press('Enter'); await recent.press('ArrowRight'); }
                await role('menuitem','Weekend plans').waitFor();
            };
            const shot=async suffix=>{
                if (!output) return;
                await mkdir(output,{recursive:true});
                await page.screenshot({path:output+'/notes-'+width+'-'+suffix+'.png'});
            };
            await page.goto(url.href);
            await page.waitForSelector('.note-app[data-preset=Liquid]');
            await page.waitForSelector('.note-app[data-neo-lit=false] .note-search[style*="--neo-edge-filter"]');
            await open();
            const panels=page.locator('.note-popup[data-state=open] .note-menu');
            await page.waitForFunction(()=>document.querySelectorAll('.note-popup[data-state=open]').length===2);
            await page.waitForFunction(()=>document.querySelectorAll('.note-popup[data-state=open] .note-menu[style*="--neo-edge-filter"]').length===2);
            await panels.evaluateAll(els=>Promise.all(els.flatMap(el=>el.getAnimations().map(a=>a.finished))));
            const layers=await panels.evaluateAll(els=>els.map(el=>{
                const {left,right}=el.getBoundingClientRect(), css=getComputedStyle(el);
                return {left,right,shadow:css.boxShadow,gradient:css.backgroundImage,blur:css.backdropFilter};
            }));
            assert.equal(layers.length,2);
            for(const layer of layers) {
                assert.ok(layer.left>=0 && layer.right<=width);
                assert.equal(layer.gradient,'none');
                assert.match(layer.shadow,/inset/);
                assert.match(layer.blur,/blur\(12px\).*neo-edge-/);
            }
            assert.notEqual(layers[0].shadow,layers[1].shadow);
            assert.ok(layers[1].right-layers[0].left<25);
            await shot('light');
            if(touch) await role('menuitem','Weekend plans').tap();
            else await role('menuitem','Weekend plans').press('Enter');
            await page.waitForFunction(()=>document.querySelector('.note-title').value==='Weekend plans');
            await more.waitFor();
            await page.locator('.note-popup[data-state=open]').waitFor({state:'hidden'});
            const editor=role('textbox','Note text');
            await editor.fill('Meet at the pier');
            await page.locator('.note-options summary').click();
            const lamp=role('checkbox','Lighting enabled');
            assert.equal(await lamp.isChecked(),false);
            assert.equal(await page.locator('#note-tint').inputValue(),'26');
            await lamp.check();
            await page.waitForFunction(()=>getComputedStyle(document.querySelector('.note-strip')).backgroundImage.includes('340deg'));
            await lamp.uncheck();
            await role('checkbox','Dark mode').check();
            await page.waitForSelector('.note-app[data-night=true][data-neo-lit=false]');
            assert.equal(await lamp.isChecked(),false);
            await lamp.check();
            await page.waitForSelector('.note-app[data-night=true][data-neo-lit=true]');
            await page.waitForSelector('.note-strip neo-lab-edge[data-renderer="SVG backdrop"]',{state:'attached'});
            const rimLight=role('slider','Rim light intensity');
            const rimWidth=role('slider','Rim width');
            const rimPaint=()=>page.locator('.note-strip').evaluate(el=>{
                const css=getComputedStyle(el);
                return [css.boxShadow,css.backdropFilter,css.backgroundImage,css.getPropertyValue('--neo-panel-shadow')];
            });
            assert.equal(await rimLight.inputValue(),'100');
            const initialPaint=await rimPaint();
            await rimLight.fill('40');
            await page.waitForFunction(()=>parseFloat(getComputedStyle(document.querySelector('.note-strip')).getPropertyValue('--rim-light'))===.4);
            const dimmed=await rimPaint();
            assert.notEqual(dimmed[0],initialPaint[0]);
            assert.deepEqual(dimmed.slice(1),initialPaint.slice(1));
            assert.equal(await rimWidth.inputValue(),'14');
            await rimWidth.fill('0');
            await page.waitForSelector('filter[id^=neo-edge-]',{state:'detached'});
            assert.equal(await page.locator('#note-engine-status').textContent(),'CSS highlight');
            await rimWidth.fill('8');
            await page.waitForSelector('.note-strip[style*="--neo-edge-filter"]');
            await page.locator('#note-tint').fill('62');
            await page.locator('#note-frost').fill('7');
            await page.locator('#light-angle').fill('135');
            const cast=page.locator('#light-shadow-intensity');
            assert.equal(await cast.inputValue(),'100');
            const paint=()=>page.locator('.note-strip').evaluate(el=>{
                const css=getComputedStyle(el);
                return [css.boxShadow,css.backgroundImage];
            });
            const [defaultShadow,highlight]=await paint();
            await cast.fill('0');
            const [noCast,sameHighlight]=await paint();
            assert.notEqual(defaultShadow,noCast);
            assert.equal(highlight,sameHighlight);
            await cast.fill('200');
            await page.waitForSelector('.note-app[data-night=true]');
            await page.locator('.note-options summary').click();
            await open();
            await page.waitForFunction(()=>[...document.querySelectorAll('.note-popup[data-state=open] .note-menu')].every(el=>
                parseFloat(getComputedStyle(el).getPropertyValue('--rim-light'))===.4 &&
                el.dataset.night==='true' && el.querySelector('neo-lab-edge').getAttribute('rim-width')==='8' &&
                getComputedStyle(el).boxShadow.includes('0.27)') && getComputedStyle(el).backgroundImage.includes('135deg') &&
                /blur\(7px\).*neo-edge-/.test(getComputedStyle(el).backdropFilter) &&
                getComputedStyle(el).backgroundColor.includes('0.62')));
            await panels.evaluateAll(els=>Promise.all(els.flatMap(el=>el.getAnimations().map(a=>a.finished))));
            await shot('dark');
            await page.keyboard.press('Escape');
            await page.keyboard.press('Escape');
            await page.waitForFunction(()=>!document.querySelector('.note-popup[data-state=open]'));
            await page.locator('.note-options summary').click();
            const rim=role('checkbox','Crystal rim');
            const strip=page.locator('.note-strip');
            const filter=()=>strip.evaluate(el=>getComputedStyle(el).backdropFilter);
            const original=await filter();
            assert.match(original,/blur\(7px\).*neo-edge-/);
            await rim.uncheck();
            await strip.locator('neo-lab-edge[rim=off]').waitFor({state:'attached'});
            assert.equal(await page.locator('#note-engine-status').textContent(),'SVG backdrop');
            assert.equal(await filter(),original);
            assert.equal(await rimWidth.inputValue(),'8');
            await rimWidth.fill('4');
            await page.waitForFunction(previous=>getComputedStyle(document.querySelector('.note-strip')).backdropFilter!==previous,original);
            assert.match(await filter(),/blur\(7px\).*neo-edge-/);
            assert.match(await strip.evaluate(el=>getComputedStyle(el).backgroundImage),/135deg/);
            await role('button','Reset surface').click();
            await page.getByRole('checkbox',{name:'Crystal rim',checked:true}).waitFor();
            assert.equal(await rimLight.inputValue(),'100');
            assert.equal(await rimWidth.inputValue(),'14');
            assert.equal(await cast.inputValue(),'100');
            assert.equal(await lamp.isChecked(),false);
            await page.waitForSelector('.note-strip[style*="--neo-edge-filter"]');
            await page.waitForFunction(()=>getComputedStyle(document.querySelector('.note-strip')).backdropFilter.includes('blur(12px)'));
            assert.equal(await page.locator('#note-tint').inputValue(),'26');
            assert.equal(await page.locator('#light-angle').inputValue(),'340');
            assert.equal(await page.locator('#light-bevel').inputValue(),'9');
            assert.equal(await role('checkbox','Dark mode').isChecked(),true);
            await role('checkbox','Dark mode').uncheck();
            await page.waitForSelector('.note-app[data-night=false][data-neo-lit=false]');
            assert.equal(await lamp.isChecked(),false);
            await page.locator('.note-options summary').click();
            assert.equal(await editor.inputValue(),'Meet at the pier');
            await page.emulateMedia({forcedColors:'active'});
            assert.equal(await page.locator('.note-strip').evaluate(el=>getComputedStyle(el).backdropFilter),'none');
            await page.emulateMedia({forcedColors:'none'});
            await role('link','Back to Materials').click();
            await page.waitForSelector('.material-lab');
            await page.waitForSelector('.note-popup',{state:'detached'});
            await page.waitForSelector('filter[id^=neo-edge-]',{state:'detached'});
            await role('link','Notes playground').click();
            await more.waitFor();
            assert.deepEqual(errors,[]);
            await page.close();
        }
    } finally {await browser.close();}
});

test('Notes keeps its white rim without SVG and honors reduced transparency',async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--disable-webgl']});
    try {
        const page=await browser.newPage({viewport:{width:390,height:844}});
        await page.addInitScript(()=>{
            const supports=CSS.supports.bind(CSS);
            CSS.supports=(...args)=>!String(args[1]).includes('neo-glass-native-probe') && supports(...args);
        });
        await page.goto(url.href);
        await page.waitForSelector('.note-more[data-state=closed]');
        await page.getByRole('button',{name:'Note actions'}).press('Enter');
        await page.getByRole('menuitem',{name:'Recent Notes'}).waitFor();
        const surfaces=page.locator('.app-glass:visible');
        const paint=()=>surfaces.evaluateAll(els=>els.map(el=>{
            const css=getComputedStyle(el);
            return [css.boxShadow,css.backdropFilter];
        }));
        const unlit=await paint();
        assert.equal(await page.locator('neo-lab-edge canvas').count(),0);
        assert.equal(await page.locator('#note-engine-status').textContent(),'CSS rim');
        assert.equal(unlit.length,3);
        for (const [shadow,filter] of unlit) {
            assert.match(shadow,/inset/);
            assert.ok(filter.includes("blur(12px)"));
            assert.doesNotMatch(filter,/url/);
        }
        const cdp=await page.context().newCDPSession(page);
        await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-transparency',value:'reduce'}]});
        assert.deepEqual(await paint(),unlit.map(()=>['none','none']));
    } finally { await browser.close(); }
});

test('WebGL paper shares one upload, refracts both menus and sleeps between changes',async()=>{
    const safariEngine=process.env.NEOUI_WEBKIT==='1';
    const browser=await (safariEngine ? webkit.launch({executablePath:webkit.executablePath()}) :
        chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']}));
    try {
        const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
        page.setDefaultTimeout(40000);
        const errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        await page.goto(url.href);
        await page.waitForSelector('.note-more[data-state=closed]');
        const options=page.locator('.note-options summary');
        const engine=page.locator('#note-engine');
        const active=name=>page.waitForFunction(name=>document.querySelector('#note-engine-status')?.textContent===name,name);
        const counters=()=>page.locator('neo-lab-edge canvas').evaluateAll(nodes=>nodes.map(n=>
            [Number(n.dataset.draws),Number(n.dataset.textureUploads)]));
        await options.tap();
        if (!safariEngine) await engine.selectOption('webgl');
        await active('WebGL 2');
        const rim=page.getByRole('checkbox',{name:'Crystal rim'});
        const width=page.getByRole('slider',{name:'Rim width'});
        const strip=await page.locator('.note-strip canvas').elementHandle();
        const uploads=await strip.getAttribute('data-texture-uploads');
        const redraw=async change=>{
            const draws=await strip.getAttribute('data-draws');
            await change();
            await page.waitForFunction(([canvas,previous])=>canvas.dataset.draws!==previous,[strip,draws]);
            assert.equal(await strip.evaluate(el=>el.isConnected),true);
            assert.equal(await strip.getAttribute('data-texture-uploads'),uploads);
        };
        const initial=await counters();
        const rimLight=page.getByRole('slider',{name:'Rim light intensity'});
        const reflection=()=>strip.evaluate(c=>getComputedStyle(c.parentElement,'::after').boxShadow);
        const originalReflection=await reflection();
        const waitReflection = previous => page.waitForFunction(([canvas, before]) =>
            getComputedStyle(canvas.parentElement,'::after').boxShadow !== before,[strip,previous]);
        await rimLight.fill('0');
        await waitReflection(originalReflection);
        const dimmed = await reflection();
        await rimLight.fill('165');
        await waitReflection(dimmed);
        assert.notEqual(await reflection(),originalReflection);
        await rim.uncheck();
        await page.locator('.note-strip neo-lab-edge[rim=off]').waitFor({state:'attached'});
        assert(await rimLight.isDisabled());
        assert.equal(await width.inputValue(),'14');
        assert.equal(await strip.evaluate(c=>getComputedStyle(c.parentElement,'::after').boxShadow.includes('inset')),false);
        await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
        assert.deepEqual(await counters(),initial,'a CSS reflection change needs no WebGL redraw');
        const boost=page.getByRole('checkbox',{name:'Boost edge contrast'});
        await redraw(()=>boost.check());
        await redraw(()=>boost.uncheck());
        await redraw(()=>width.fill('6'));
        await rim.check();
        await redraw(()=>width.fill('0'));
        assert.equal(await width.getAttribute('aria-valuetext'),'Highlight only');
        assert.equal(await strip.evaluate(el=>getComputedStyle(el.closest('.note-strip')).getPropertyValue('--rim-contact').trim()),'0 0 transparent');
        await redraw(()=>width.fill('14'));
        const lamp=page.getByRole('checkbox',{name:'Lighting enabled'});
        await lamp.check();
        const beforeShadow=await counters();
        await page.locator('#light-shadow-intensity').fill('150');
        await page.waitForTimeout(150);
        assert.deepEqual(await counters(),beforeShadow);
        await lamp.uncheck();
        await rim.uncheck();
        await page.locator('#note-frost').fill('0');
        await options.tap();
        await page.getByRole('button',{name:'Note actions'}).tap();
        await page.getByRole('menuitem',{name:'Recent Notes'}).tap();
        await page.waitForFunction(()=>document.querySelectorAll('.note-menu neo-lab-edge canvas').length===2);
        const samples=await page.locator('.note-menu neo-lab-edge canvas').evaluateAll(nodes=>nodes.map(n=>{
            const {width:w,height:h}=n;
            const data=n.getContext('2d').getImageData(0,0,w,h).data;
            let ink=0;
            for(let y=0;y<h;y++)for(let x=0;x<24;x++) {
                const i=(y*w+x)*4;
                if(data[i+3]>200 && data[i]<180)ink++;
            }
            return {ink,corner:data[3]};
        }));
        for(const {ink,corner} of samples) {
            assert.ok(ink>0,'visible paper text reaches the curved strip');
            assert.equal(corner,0);
        }
        await page.waitForTimeout(250);
        const idle=await counters();
        assert.equal(idle.length,4);
        assert.equal(idle.filter(([,uploads])=>uploads>0).length,1);
        await page.waitForTimeout(350);
        assert.deepEqual(await counters(),idle);
        await page.getByRole('menuitem',{name:'Weekend plans'}).tap();
        await page.waitForSelector('.note-menu canvas',{state:'detached'});
        await page.locator('.note-body').fill('Text on the paper');
        await page.waitForFunction(n=>Number(document.querySelector('.note-strip canvas')?.dataset.draws)>n,idle[0][0]);
        await options.tap();
        await engine.selectOption('css');
        await active('CSS frost');
        assert.equal(await page.locator('neo-lab-edge canvas').count(),0);
        await rim.check();
        await active('CSS rim');
        await engine.selectOption('webgl');
        await active('WebGL 2');
        await page.locator('.note-presets button').filter({hasText:'Frosted'}).tap();
        await page.waitForSelector('neo-lab-edge',{state:'detached'});
        assert.deepEqual(errors,[]);
    } finally {await browser.close();}
});

test('Notes shares the popup morph on both sides and keeps the parent usable',async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
    try {
        const page=await browser.newPage({viewport:{width:1024,height:844}});
        page.setDefaultTimeout(15000);
        await page.addInitScript(()=>{
            const animate=Element.prototype.animate;
            Element.prototype.animate=function(...args) {
                const animation=animate.apply(this,args);
                if(this.closest('.note-frame'))animation.pause();
                return animation;
            };
        });
        await page.goto(url.href);
        const more=page.locator('.note-more[data-state]');
        const main=page.locator('.note-popup:not(.note-child)[data-state=open] .note-frame');
        const child=page.locator('.note-popup.note-child[data-state=open] .note-frame');
        const sample=async(frame,closing=false)=>frame.evaluate((el,closing)=>{
            const animations=el.getAnimations({subtree:true}).filter(a=>a.effect.getTiming().fill==='both');
            const surface=el.querySelector('.note-menu'),rows=el.querySelector('.note-rows');
            const samples=[0,.5,1,.5].map(t=>{
                for(const a of animations)a.currentTime=t*a.effect.getTiming().duration;
                const rect=surface.getBoundingClientRect();
                return {x:rect.x,w:rect.width,text:+getComputedStyle(rows).opacity,
                    glass:+getComputedStyle(surface).opacity,hit:rows.getBoundingClientRect().toJSON()};
            });
            const durations=animations.map(a=>a.effect.getTiming().duration);
            if(closing)for(const a of animations)a.finish();
            return {samples,durations,inert:el.inert};
        },closing);
        for(const [width,name] of [[1024,'Recent Notes'],[1260,'Lines & Grids']]) {
            await page.setViewportSize({width,height:844});
            await more.press('Enter');
            const root=await sample(main);
            assert.deepEqual(root.durations,[240,240,240]);
            assert(root.samples[0].w<root.samples[1].w);
            assert.deepEqual(root.samples[0].hit,root.samples[1].hit);
            const row=page.getByRole('menuitem',{name,exact:true});
            const anchor=await row.boundingBox();
            await row.press('ArrowRight');
            const opening=await sample(child);
            assert.deepEqual(opening.durations,[240,240,240]);
            const [start,mid,end]=opening.samples;
            assert(start.w<mid.w && mid.w<end.w && start.text===0 && mid.text>0 && mid.text<1 && end.text===1);
            assert(opening.samples.every(s=>s.glass===1));
            assert.deepEqual(start.hit,end.hit);
            assert(Math.abs(width===1024 ? start.x+start.w-anchor.x : start.x-anchor.x-anchor.width)<1);
            await page.keyboard.press('Escape');
            const returning=page.locator('.note-return.note-child');
            const close=await sample(returning,true);
            assert(close.inert);
            assert.deepEqual(close.durations,[180,180]);
            assert(Math.abs(close.samples[0].w-mid.w)<1);
            assert(Math.abs(close.samples[0].text-mid.text)<.01);
            assert(close.samples[1].glass>.75 && close.samples[2].glass===0);
            await returning.waitFor({state:'detached'});
            assert(await row.evaluate(el=>document.activeElement===el));
            assert(await main.isVisible());
            await page.keyboard.press('Escape');
            const outer=page.locator('.note-return:not(.note-child)');
            assert.deepEqual((await sample(outer,true)).durations,[180,180]);
            await outer.waitFor({state:'detached'});
            assert(await more.evaluate(el=>document.activeElement===el));
        }
        await page.emulateMedia({reducedMotion:'reduce'});
        await more.click();
        await page.getByRole('menuitem',{name:'Recent Notes'}).click();
        await child.waitFor();
        assert.equal(await child.evaluate(el=>el.getAnimations({subtree:true}).length),0);
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('.note-return').count(),0);
    } finally {await browser.close();}
});
