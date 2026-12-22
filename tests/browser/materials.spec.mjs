import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';

const url=new URL('/experiments/glass/materials',process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179');
const output=process.env.MATERIAL_SCREENSHOTS;

test('material presets, browser portals, live optics and disposal',async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1320,height:920}});
    page.setDefaultTimeout(16000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const trigger=name=>page.locator('[data-popup="'+name+'"]');
    const shot=async name=>{
        if (!output) return;
        await mkdir(output,{recursive:true});
        await page.waitForTimeout(350);
        await page.screenshot({path:output+'/'+name+'.png'});
    };
    async function choose(name) {
        await page.locator('.lab-presets').getByRole('button',{name,exact:true}).click();
        await page.waitForSelector('[data-preset="'+name+'"].material-lab');
        if(name==='Liquid')await page.waitForSelector('.neo-glass-pill[data-glass-ready=true]');
        else await page.waitForFunction(()=>!document.querySelector('.neo-glass-pill[data-glass-ready]'));
    }
    try {
        await page.goto(url.href,{timeout:30000});
        await page.waitForSelector('.neo-glass-pill[data-glass-ready=true]');
        const readout=page.locator('[data-control-renderer]');
        await readout.filter({hasText:'SVG backdrop'}).waitFor();
        assert.equal(await page.locator('.material-trigger [data-glass-renderer=native-svg-backdrop]').count(),3);
        await page.waitForSelector('.neo-glass-pill[data-glass-renderer=native-svg-backdrop]');
        await page.getByLabel('Edge renderer').selectOption('webgl');
        const controls=page.locator('.material-trigger [data-glass-renderer=webgl-picture] canvas');
        await readout.filter({hasText:'WebGL 2'}).waitFor();
        assert.equal(await controls.count(),3);
        const counters=()=>controls.evaluateAll(els=>els.map(c=>[c.dataset.draws,c.dataset.textureUploads]));
        const before=await counters();
        await page.evaluate(async()=>{
            for(let y=0;y<=120;y+=10) {
                window.scrollTo(0,y);
                await new Promise(requestAnimationFrame);
            }
            window.scrollTo(0,0);
            await new Promise(requestAnimationFrame);
        });
        assert.deepEqual(await counters(),before,'static controls should not redraw or upload on scroll');
        await shot('Liquid');
        // Check the painted layers. Slider values still update if the layout stylesheet is missing.
        const face=trigger('trip-select').locator('.neo-glass-surface');
        const light=page.getByRole('checkbox',{name:'Lighting enabled'});
        const paint=()=>face.evaluate(el=>{
            const bevel=getComputedStyle(el,'::before');
            return bevel.content==='none' ? null : [bevel.backgroundImage,bevel.boxShadow];
        });
        assert.equal(await paint(),null);
        await light.check();
        await page.waitForSelector('.material-lab[data-neo-lit=true]');
        const [wash,shadow]=await paint();
        assert.match(wash,/linear-gradient/);
        assert.match(shadow,/inset/);
        await page.locator('#light-angle').fill('135');
        await page.waitForFunction(()=>getComputedStyle(document.querySelector('.material-trigger .neo-glass-surface'),'::before').backgroundImage.includes('135deg'));
        assert.notEqual((await paint())[1],shadow);
        await page.locator('.light-reset').click();
        await page.waitForSelector('.material-lab[data-neo-lit=false]');
        assert.equal(await paint(),null);
        const rim=page.getByRole('slider',{name:'Rim light intensity',exact:true});
        assert.equal(await rim.inputValue(),'100');
        const highlight=()=>face.evaluate(el=>getComputedStyle(el,'::after').boxShadow);
        const initialHighlight=await highlight();
        const initialUploads=(await counters()).map(c=>c[1]);
        await rim.fill('0');
        await page.waitForFunction(()=>[...document.querySelectorAll('.material-trigger .neo-glass-surface')].every(el=>
            Number(getComputedStyle(el).getPropertyValue('--rim-light'))===0));
        assert.notEqual(await highlight(),initialHighlight);
        assert.equal(await page.locator('.material-trigger [data-rim]:visible').count(),0);
        await rim.fill('200');
        await page.waitForFunction(()=>parseFloat(getComputedStyle(document.querySelector('.neo-glass-pill')).getPropertyValue('--rim-light'))===2);
        assert.notEqual(await highlight(),initialHighlight);
        assert.deepEqual((await counters()).map(c=>c[1]),initialUploads);
        await page.getByRole('button',{name:'Reset settings'}).click();
        await readout.filter({hasText:'SVG backdrop'}).waitFor();
        assert.equal(await rim.inputValue(),'100');
        await page.getByLabel('Edge renderer').selectOption('webgl');
        await readout.filter({hasText:'WebGL 2'}).waitFor();
        for(const name of ['trip-select','trip-menu','trip-details']) {
            const t=trigger(name);
            await t.focus();
            await t.press('Enter');
            await page.waitForSelector('.material-popup[data-opening]');
            await page.keyboard.press('Escape');
            await page.waitForFunction(name=>document.activeElement.dataset.popup===name &&
                document.activeElement.getAttribute('aria-expanded')==='false',name);
            await page.waitForSelector('.material-flight',{state:'detached'});
            console.log(name,'interrupted and focus restored');
        }
        const initialDraws=await counters();
        await trigger('trip-select').click();
        await page.getByRole('option',{name:'East Pier'}).click();
        await page.locator('.trip-output').filter({hasText:'East Pier'}).waitFor();
        await page.waitForFunction(previous=>+document.querySelector('[data-popup=trip-details] canvas').dataset.draws>+previous,initialDraws[2][0]);
        await trigger('trip-menu').click();
        await page.getByRole('menuitem',{name:'Bookmark'}).click();
        await page.locator('.trip-output').filter({hasText:'Saved'}).waitFor();
        await trigger('trip-details').click();
        await page.getByRole('checkbox',{name:'Bookmark this stop'}).waitFor();
        await shot('Guide');
        await page.keyboard.press('Escape');
        const notes=page.getByRole('textbox',{name:'Trip notes'});
        await notes.fill('Meet at the pier');
        for(const name of ['Classic','Sculpted','Frosted','Liquid']) {
            await choose(name);
            assert.equal(await notes.inputValue(),'Meet at the pier');
            assert.match(await page.locator('.trip-output').innerText(),/Saved.*East Pier/);
            if(name!=='Liquid') assert.equal(await page.locator('.neo-glass-webgl,filter[id^=neo-glass-lens]').count(),0);
            if(name==='Sculpted') {
                await page.getByRole('slider',{name:'Bevel size'}).fill('12');
                await page.waitForFunction(()=>getComputedStyle(document.querySelector('.lab-composer')).getPropertyValue('--neo-bevel')==='12px');
            }
            if (name!=='Liquid') await shot(name);
        }
        const pixels=()=>controls.evaluateAll(els=>els.map(c=>c.toDataURL()));
        const auto=await pixels();
        assert.equal(auto.length,3);
        const autoDraws=await counters();
        const waitForPaint=draws=>page.waitForFunction(previous=>{
            const els=[...document.querySelectorAll('.material-trigger canvas')];
            return els.length===3 && els.every((c,i)=>+c.dataset.draws>+previous[i][0]);
        },draws);
        await page.getByLabel('Quality').selectOption('advanced');
        await waitForPaint(autoDraws);
        const advanced=await pixels();
        assert(advanced.every((data,i)=>data!==auto[i]),'Advanced should split colors on every control');
        const advancedDraws=await counters();
        await page.getByLabel('Quality').selectOption('standard');
        await waitForPaint(advancedDraws);
        assert((await pixels()).every((data,i)=>data!==advanced[i]));
        await page.getByRole('button',{name:'Dark mode'}).click();
        await page.waitForSelector('[data-palette=dark]');
        await shot('Dark');
        await page.emulateMedia({reducedMotion:'reduce'});
        await trigger('trip-details').click();
        await page.waitForSelector('.trip-details[data-state=open]');
        await page.waitForTimeout(100);
        assert.equal(await page.locator('.material-flight,.material-popup[data-opening]').count(),0);
        await page.keyboard.press('Escape');
        await page.setViewportSize({width:390,height:844});
        await page.evaluate(()=>window.scrollTo(0,0));
        await shot('Mobile');
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        await page.getByRole('link',{name:'Notes',exact:true}).click();
        await page.waitForSelector('a[href$="#notes"][aria-current=location]');
        await page.waitForURL("**/experiments/glass/materials#notes");
        await page.emulateMedia({forcedColors:'active'});
        await page.waitForSelector('.neo-glass-pill[data-glass-mode=solid]');
        await readout.filter({hasText:'Solid'}).waitFor();
        await page.emulateMedia({forcedColors:'none'});
        await readout.filter({hasText:'WebGL 2'}).waitFor();
        await page.waitForSelector('.neo-glass-pill[data-glass-mode=enhanced]');
        await page.locator('.lab-foot a').click();
        await page.waitForURL('**/components/select');
        await page.waitForSelector('filter[id^=neo-glass-lens],.material-flight,.neo-glass-webgl',{state:'detached'});
        await page.goBack();
        await page.waitForSelector('.neo-glass-pill[data-glass-ready=true]');
        assert.equal(await page.locator('.neo-glass-pill').count(),1);
        assert.deepEqual(errors,[]);
    } finally {await browser.close()}
});

test('controls report SVG or CSS when WebGL and native backdrop filters are unavailable',async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--disable-webgl']});
    try {
        const page=await browser.newPage({viewport:{width:390,height:844}});
        await page.addInitScript(()=>{
            const supports=CSS.supports.bind(CSS);
            CSS.supports=(...args)=>!String(args[1]).includes('neo-glass-native-probe') && supports(...args);
        });
        await page.goto(url.href);
        const readout=page.locator('[data-control-renderer]');
        await readout.filter({hasText:'SVG artwork'}).waitFor();
        assert.equal(await page.locator('.material-trigger [data-glass-renderer=svg-artwork]').count(),3);
        await page.getByLabel('Quality').selectOption('advanced');
        await page.waitForFunction(()=>document.querySelectorAll('.material-trigger feDisplacementMap').length===18);
        await page.getByLabel('Quality').selectOption('standard');
        await page.waitForFunction(()=>document.querySelectorAll('.material-trigger feDisplacementMap').length===3);
        const image=page.locator('.lab-scene > img');
        await image.evaluate(el=>el.removeAttribute('data-glass-backdrop'));
        await readout.filter({hasText:'CSS frost'}).waitFor();
        assert.equal(await page.locator('.material-trigger [data-glass-mode=frost]').count(),3);
        await image.evaluate(el=>el.setAttribute('data-glass-backdrop','local'));
        await readout.filter({hasText:'SVG artwork'}).waitFor();
        await page.getByRole('button',{name:'Frosted',exact:true}).click();
        await readout.waitFor({state:'hidden'});
    } finally { await browser.close(); }
});

test('Liquid routes menus and bends actual journal text without uploading again on scroll',async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
    try {
        const page=await browser.newPage({viewport:{width:900,height:785},reducedMotion:'reduce'});
        await page.goto(url.href);
        const renderer=page.getByLabel('Edge renderer');
        const width=page.getByRole('slider',{name:'Rim width'});
        const rim=page.getByRole('checkbox',{name:'Crystal rim'});
        const nav=page.locator('[data-nav-renderer]');
        const controls=page.locator('[data-control-renderer]');
        const menu=async(name,engine)=>{
            await page.locator('[data-popup="'+name+'"]').click();
            const face=page.locator('.material-popup.'+name+' [data-material-face=panel]');
            await face.locator(engine==='webgl-picture'?'canvas':'svg').waitFor();
            assert.equal(await face.getAttribute('data-glass-renderer'),engine);
            await page.keyboard.press('Escape');
            await face.waitFor({state:'detached'});
        };
        await nav.filter({hasText:'SVG backdrop'}).waitFor();
        assert.equal(await width.inputValue(),'14');
        const filters=()=>page.locator('[data-material-face=control], [data-material-face=nav]').evaluateAll(
            els=>els.map(el=>getComputedStyle(el.querySelector('.neo-glass-surface')).backdropFilter));
        const before=await filters();
        assert.equal(before.length,4);
        const boost=page.getByRole('checkbox',{name:'Boost edge contrast'});
        assert.equal(await boost.isChecked(),false);
        await boost.check();
        await page.waitForFunction(()=>document.querySelectorAll('feComposite[result=rimColor]').length===4);
        await boost.uncheck();
        await page.waitForFunction(()=>!document.querySelector('feComposite[result=rimColor]'));
        const restored=await filters();
        assert(before.every(f=>f.includes('neo-glass-lens-')));
        const light=page.getByRole('slider',{name:'Rim light intensity'});
        await light.fill('35');
        await rim.uncheck();
        await page.waitForSelector('.material-lab[data-crystal=off]');
        assert(await light.isDisabled());
        assert.deepEqual(await filters(),restored,'toggling the glint should preserve each SVG filter');
        await menu('trip-menu','native-svg-backdrop');
        await renderer.selectOption('webgl');
        await controls.filter({hasText:'WebGL 2'}).waitFor();
        const control=page.locator('.material-trigger canvas.neo-glass-webgl').first();
        const colors=()=>control.evaluate(c=>{
            const ctx=c.getContext('2d');
            const row=y=>Array.from(ctx.getImageData(24,y,c.width-48,1).data);
            return {edge:row(1),center:row(Math.floor(c.height/2)),uploads:c.dataset.textureUploads};
        });
        const plain=await colors();
        await boost.check();
        await page.waitForFunction(([canvas,edge])=>canvas.getContext('2d').getImageData(24,1,canvas.width-48,1)
            .data.some((v,i)=>v!==edge[i]),[await control.elementHandle(),plain.edge]);
        const enhanced=await colors();
        assert.deepEqual(enhanced.center,plain.center);
        assert.equal(enhanced.uploads,plain.uploads);
        for(const name of ['trip-select','trip-menu','trip-details'])await menu(name,'webgl-picture');

        await page.evaluate(()=>window.scrollBy({behavior:'instant',top:document.querySelector('.lab-foot p').getBoundingClientRect().top-
            document.querySelector('.neo-glass-pill').getBoundingClientRect().top-4}));
        await nav.filter({hasText:'WebGL 2'}).waitFor();
        const canvas=page.locator('.neo-glass-pill > .neo-glass-surface canvas');
        const ink=()=>canvas.evaluate(c=>{
            const pixels=c.getContext('2d').getImageData(30,0,c.width-60,c.height).data;
            let count=0;
            for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]>240 && pixels[i]<190)count++;
            return count;
        });
        assert(await ink()>100,'dark text should be present in the refracted canvas');
        const uploads=await canvas.getAttribute('data-texture-uploads');
        const draws=await canvas.getAttribute('data-draws');
        await page.evaluate(()=>scrollBy(0,5));
        await page.waitForFunction(n=>+document.querySelector('.neo-glass-pill canvas').dataset.draws>n,+draws);
        assert.equal(await canvas.getAttribute('data-texture-uploads'),uploads);
        await page.evaluate(()=>{
            const copy=document.querySelector('.lab-foot p');
            copy.style.height=copy.offsetHeight+'px';
            copy.textContent=' ';
        });
        await page.waitForFunction(n=>+document.querySelector('.neo-glass-pill canvas').dataset.textureUploads>n,+uploads);
        assert(await ink()<20,'a cleared paragraph should leave the same crop blank');
        await width.fill('0');
        await controls.filter({hasText:'CSS frost'}).waitFor();
        await canvas.waitFor({state:'detached'});
        await width.fill('6');
        await controls.filter({hasText:'WebGL 2'}).waitFor();
        const face=page.locator('.material-trigger .neo-glass-surface').first();
        const strength=()=>face.evaluate(el=>getComputedStyle(el).getPropertyValue('--glass-rim').trim());
        const bend=await face.locator('canvas').elementHandle();
        assert.equal(await strength(),'0%');
        await rim.check();
        await page.waitForSelector('.material-lab[data-crystal=on]');
        assert.equal(await strength(),'75%');
        assert.equal(await light.inputValue(),'35');
        await rim.uncheck();
        await page.waitForSelector('.material-lab[data-crystal=off]');
        assert.equal(await width.inputValue(),'6');
        assert.equal(await strength(),'0%');
        assert(await bend.evaluate(c=>c.isConnected),'the WebGL lens stays mounted');
        assert.equal(await controls.textContent(),'WebGL 2');
        await renderer.selectOption('css');
        await controls.filter({hasText:'CSS frost'}).waitFor();
        await page.getByRole('button',{name:'Reset settings'}).click();
        await nav.filter({hasText:'SVG backdrop'}).waitFor();
        assert.equal(await renderer.inputValue(),'auto');
        assert.equal(await width.inputValue(),'14');
    } finally {await browser.close()}
});

test('popup morph and text fade run together with stable hit targets',async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
    try {
        const page=await browser.newPage({viewport:{width:1280,height:820}});
        // Sample both directions deterministically, including dismissal mid-open.
        await page.addInitScript(()=>{
            const animate=Element.prototype.animate;
            Element.prototype.animate=function(...args) {
                const effect=animate.apply(this,args);
                if(this.closest('.material-popup[data-opening],.material-flight')) effect.pause();
                return effect;
            };
        });
        await page.goto(url.href);
        await page.waitForSelector('.neo-glass-pill[data-glass-ready]');
        for(const name of ['trip-select','trip-menu','trip-details']) {
            if(name==='trip-menu') await page.getByLabel('Edge renderer').selectOption('webgl');
            await page.locator('[data-popup="'+name+'"]').click();
            const panel=page.locator('.'+name+'[data-opening]');
            await panel.waitFor();
            const image=name==='trip-select' ? null : await panel.locator('canvas.neo-glass-webgl').elementHandle();
            const sample=await panel.evaluate(el=>{
                const sheet=el.querySelector('.material-sheet');
                const content=[...el.children].filter(node=>!node.hasAttribute('data-material-face'));
                const effects=[sheet,...content].map(node=>node.getAnimations().find(a=>a.effect.getTiming().fill==='both'));
                const timing=effects.map(a=>a.effect.getTiming());
                const positions=[],alpha=[],heights=[];
                for(const progress of [0,.5,1,.5]){
                    for(const a of effects)a.currentTime=progress*timing[0].duration;
                    positions.push(content.map(node=>node.getBoundingClientRect().toJSON()));
                    heights.push(sheet.getBoundingClientRect().height);
                    alpha.push([el,sheet,...content].map(node=>+getComputedStyle(node).opacity));
                }
                return {positions,alpha,heights,timing};
            });
            assert(sample.timing.every(t=>t.delay===0 && t.duration===sample.timing[0].duration));
            assert(sample.positions.every(pos=>JSON.stringify(pos)===JSON.stringify(sample.positions[0])));
            assert(sample.heights[0]<sample.heights[1] && sample.heights[1]<sample.heights[2]);
            assert(sample.alpha.every(([popup,glass])=>popup===1 && glass===1));
            assert(sample.alpha[0].slice(2).every(v=>v===0));
            assert(sample.alpha[1].slice(2).every(v=>v>0 && v<1));
            assert(sample.alpha[2].slice(2).every(v=>v===1));
            if(name==='trip-select') {
                await page.getByRole('option',{name:'East Pier'}).click();
                await page.locator('.trip-output').filter({hasText:'East Pier'}).waitFor();
            } else await page.keyboard.press('Escape');
            await panel.waitFor({state:'detached'});
            const shell=page.locator('.material-flight');
            if(image) assert(await image.evaluate(el=>el.parentElement?.matches('.material-flight')),
                'reuse the last rendered canvas while closing');
            const closing=await shell.evaluate((el,name)=>{
                const trigger=document.querySelector('[data-popup="'+name+'"]');
                const labels=el.querySelector('.material-return-labels');
                const [flight]=el.getAnimations(),[fade]=labels.getAnimations();
                const duration=flight.effect.getTiming().duration;
                const samples=[0,.2,.5,.8,1].map(progress=>{
                    flight.currentTime=fade.currentTime=progress*duration;
                    const rect=el.getBoundingClientRect(),button=trigger.getBoundingClientRect();
                    return {opacity:+getComputedStyle(el).opacity,trigger:+getComputedStyle(trigger).opacity,
                        text:+getComputedStyle(labels).opacity,height:rect.height,
                        gap:Math.max(rect.top-button.bottom,button.top-rect.bottom)};
                });
                const inert=el.inert && el.getAttribute('aria-hidden')==='true' && !el.querySelector('[id]');
                flight.finish();
                return {samples,duration,inert};
            },name);
            const [start,early,mid,late,end]=closing.samples;
            assert(closing.inert && closing.duration<sample.timing[0].duration);
            assert(closing.samples.every(s=>s.trigger===1 && s.gap>=-.5));
            assert(Math.abs(start.height-sample.heights[1])<1);
            assert(Math.abs(end.height-sample.heights[0])<2);
            assert(start.height>early.height && early.height>mid.height && mid.height>late.height);
            assert(Math.abs(start.text-sample.alpha[1][2])<.01,'resume the interrupted label opacity');
            assert(early.text>0 && early.text<start.text && late.text===0);
            assert(start.opacity===1 && early.opacity===1 && mid.opacity>.75);
            assert(late.opacity>0 && late.opacity<mid.opacity && end.opacity===0);
            await shell.waitFor({state:'detached'});
            if(image) assert(await image.evaluate(el=>!el.isConnected));
        }
    } finally {await browser.close()}
});

test('daylight boost reveals the lime stripe through the tinted Cove Beach rim',async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
    try {
        const page=await browser.newPage({viewport:{width:1260,height:845},deviceScaleFactor:2});
        await page.goto(url.href);
        const boost=page.getByRole('checkbox',{name:'Boost edge contrast'});
        const control=page.locator('[data-popup="trip-select"]');
        // Sample the composite inside the curved end, away from the bare
        // artwork and label. A canvas-only test misses the CSS tint plate.
        const lime=async()=>{
            const png=await control.screenshot();
            return page.evaluate(async data=>{
                const img=new Image();
                img.src='data:image/png;base64,'+data;
                await img.decode();
                const ctx=document.createElement('canvas').getContext('2d');
                ctx.drawImage(img,0,0);
                const pixels=ctx.getImageData(9,43,10,18).data;
                let count=0;
                for(let i=0;i<pixels.length;i+=4)
                    if(pixels[i+1]>210 && pixels[i+1]-pixels[i+2]>110) count++;
                return count;
            },png.toString('base64'));
        };
        for(const engine of ['SVG backdrop','WebGL 2']){
            if(engine==='WebGL 2') await page.getByLabel('Edge renderer').selectOption('webgl');
            await page.locator('[data-control-renderer]').filter({hasText:engine}).waitFor();
            const before=await lime();
            await boost.check();
            await page.waitForSelector('.material-lab[data-color-rim]');
            assert(await lime()>before+35,engine+' should reveal a vivid green edge');
            await boost.uncheck();
            await page.waitForSelector('.material-lab[data-color-rim]',{state:'detached'});
        }
    } finally { await browser.close(); }
});
