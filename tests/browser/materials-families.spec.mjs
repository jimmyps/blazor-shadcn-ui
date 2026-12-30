import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium, webkit} from 'playwright';

const host = process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179';
const wk = process.env.NEOUI_WEBKIT === '1';

async function lab(demo, run, prepare) {
    const browser = wk ? await webkit.launch({executablePath:webkit.executablePath()}) :
        await chromium.launch({executablePath:process.env.CHROMIUM || undefined, args:['--enable-unsafe-swiftshader']});
    try {
        const page = await browser.newPage({viewport:{width:1280,height:900}});
        const errors = [];
        page.on('pageerror',e=>errors.push(e.message));
        page.on('console',m=>{if (/Unhandled exception|Failed to compute position/i.test(m.text())) errors.push(m.text());});
        await page.route('https://**/*', r=>r.abort());
        await prepare?.(page);
        await page.goto(host+'/experiments/neoui?demo='+demo);
        page.setDefaultTimeout(wk ? 30000 : 15000);
        const scene = page.locator('.studio-scene');
        const preset = async name=>{
            await page.getByRole('button',{name,exact:true}).click();
            await page.locator('.studio-scene[data-material='+name+']').waitFor();
        };
        await scene.locator(['containers','notifications'].includes(demo) ? '[data-slot=card]' : ['buttons','floating'].includes(demo) ? '.studio-play' : demo === 'selection' ? '.studio-nav' : demo === 'forms' ? '.studio-form' : '.studio-desk').waitFor();
        await run(page,scene,preset);
        await preset('Classic');
        await page.waitForFunction(()=>!document.querySelector('neo-field-face,neo-material-face,[data-neo-moving]'));
        await preset('Liquid');
        await scene.locator('neo-field-face[data-ready],neo-material-face[data-glass-ready]').first().waitFor();
        assert.deepEqual(errors,[]);
    } finally { await browser.close(); }
}

async function drag(page,control,start,end,check) {
    const {x,y,width,height} = await control.boundingBox();
    await page.mouse.move(x+start*width,y+height/2);
    await page.mouse.down();
    await page.mouse.move(x+end*width,y+height/2,{steps:6});
    await check?.();
    await page.mouse.up();
}

// Pause just the enhancement, without a timer or a network-speed assumption.
async function delayedLab(demo,module,run) {
    let resume;
    const paused=new Promise(resolve=>resume=resolve);
    try {
        await lab(demo,(page,scene)=>run(page,scene,resume),page=>
            page.route('**/glass/'+module,async route=>{
                await paused;
                await route.continue();
            }));
    } finally { resume(); }
}

test('Liquid fields keep their first paint when motion loads late',()=>
    delayedLab('fields','field.js',async(page,scene,resume)=>{
        const fields=scene.locator('.studio-fields');
        const measure=()=>fields.evaluate(root=>{
            const toggle=root.querySelector('[data-neo-switch]');
            const slider=root.querySelector('[data-neo-slider]');
            const track=toggle.querySelector('.neo-field-track');
            const thumb=toggle.querySelector('.neo-field-thumb');
            return [toggle.offsetWidth,toggle.offsetHeight,slider.offsetHeight,
                thumb.getBoundingClientRect().left-toggle.getBoundingClientRect().left,
                getComputedStyle(track,'::before').backgroundColor,
                slider.querySelector('.neo-field-thumb').offsetLeft,
                root.querySelector('[data-kind=range] .neo-field-track > span').offsetWidth];
        });
        assert.equal(await fields.locator('neo-field-face[data-ready]').count(),0);
        const initial=await measure();
        assert.deepEqual(initial.slice(0,4),[72,34,48,34]);
        assert.notEqual(initial[4],'rgba(0, 0, 0, 0)');
        assert.ok(initial[5]>0 && initial[6]>0);
        resume();
        await fields.locator('neo-field-face[data-ready]').nth(2).waitFor();
        assert.deepEqual(await measure(),initial);
    }));

test('Liquid Drawer first paint inherits the dark theme before optics load',()=>
    delayedLab('sheets','renderer.js',async(page,scene,resume)=>{
        const button=name=>page.getByRole('button',{name,exact:true});
        await page.waitForFunction(()=>!!customElements.get('neo-material-face'));
        await button('Dark').click();
        await page.evaluate(()=>{
            window.firstDrawerPaint=new Promise(resolve=>{
                function sample() {
                    const drawer=document.querySelector('[data-neo-modal=drawer]');
                    if (!drawer) return requestAnimationFrame(sample);
                    const face=drawer.querySelector('[data-dialog]');
                    resolve([drawer.closest('[data-portal-id]').dataset.palette,
                        getComputedStyle(face).getPropertyValue('--glass-tint').trim(),
                        getComputedStyle(drawer).getPropertyValue('--neo-liquid-editor-white').trim(),
                        face.hasAttribute('data-glass-ready')]);
                }
                requestAnimationFrame(sample);
            });
        });
        await button('Open drawer').click();
        const panel=page.getByRole('dialog');
        await panel.waitFor();
        assert.deepEqual(await page.evaluate(()=>window.firstDrawerPaint),['dark','70%','18%',false]);
        await panel.getByLabel('Album name').fill('First paint');
        resume();
        await panel.locator('[data-dialog][data-glass-ready]').waitFor();
        assert.equal(await panel.getByLabel('Album name').inputValue(),'First paint');
        await button('Cancel').click();
        await panel.waitFor({state:'detached'});
    }));

test('Switch previews before commit, Slider and RangeSlider retain native values and stop painting',()=>
    lab('fields',async (page,scene)=>{
        await page.waitForFunction(()=>document.querySelectorAll('neo-field-face[data-ready]').length===3);
        await page.waitForFunction(()=>document.querySelectorAll('neo-field-face[data-rim-taper=light]').length===3);
        assert.equal(await page.locator('#studio-rim-reach').inputValue(),'90');
        assert.equal(await page.locator('#studio-rim-bottom-reduction').inputValue(),'20');
        const toggle = scene.getByRole('switch');
        await drag(page,toggle,.7,.08,async()=>{
            await scene.locator('neo-field-face[data-preview=false] .neo-field-track[style*="neo-selection-"]').waitFor();
            assert.equal(await toggle.getAttribute('aria-checked'),'true');
        });
        await scene.locator('[role=switch][aria-checked=false]').waitFor();
        await toggle.press('Space');
        await scene.locator('[role=switch][aria-checked=true]').waitFor();
        const slider = scene.locator('input[type=range]');
        await page.locator('#studio-show-value').check();
        await drag(page,slider,.6,.85,()=>scene.locator('[data-kind=slider] .neo-field-track[style*="neo-selection-"]').waitFor());
        const value = Number(await slider.inputValue());
        assert.ok(value>80 && value<100);
        await slider.press('ArrowLeft');
        await scene.getByText((value-1)+'%',{exact:true}).waitFor();
        const pair = scene.locator('[data-neo-range]');
        await drag(page,pair,.22,.39,()=>pair.locator('[data-handle=min][data-neo-moving]').waitFor());
        assert.ok(Number(await pair.locator('[data-handle=min]').getAttribute('aria-valuenow'))>30);
        await pair.locator('[data-handle=max]').press('ArrowRight');
        await pair.locator('[data-handle=max][aria-valuenow="79"]').waitFor();
        await page.waitForFunction(()=>!document.querySelector('[data-neo-moving],.neo-field-track[style*="neo-selection-"]'));
        await page.emulateMedia({reducedMotion:'reduce'});
        await toggle.click();
        await scene.locator('[role=switch][aria-checked=false]').waitFor();
        assert.equal(await scene.locator('.neo-field-track[style*="neo-selection-"]').count(),0);
    }));

test('Tabs share the selection overlay, ButtonGroup shares a single renderer, fields retain their semantics',()=>
    lab('choices',async (page,scene)=>{
        const tabs = scene.locator('[role=tablist][data-selection-ready]');
        await tabs.waitFor();
        await drag(page,tabs,.15,.85);
        await scene.getByText('10 frames per second').waitFor();
        await tabs.getByRole('tab',{name:'Burst'}).press('ArrowLeft');
        await scene.getByText('4K · 30 fps').waitFor();
        const group = scene.locator('[data-slot=button-group]');
        assert.equal(await group.locator('neo-material-face[data-glass-ready]').count(),1);
        const checkInset = async name=>{
            const button = group.getByRole('button',{name,pressed:true});
            await button.waitFor();
            await page.waitForFunction(el=>{
                const face = el.querySelector('neo-material-face');
                const transparent = getComputedStyle(el.parentElement).backgroundColor;
                return getComputedStyle(el).backgroundColor===transparent &&
                    getComputedStyle(face).backgroundColor!==transparent;
            },await button.elementHandle());
            const target = await button.boundingBox();
            const highlight = await button.locator('neo-material-face').boundingBox();
            assert.equal(target.height,(await group.boundingBox()).height);
            assert.equal(highlight.y-target.y,4);
            assert.equal(target.height-highlight.height,8);
        };
        await checkInset('3s');
        // The transparent strip above the inset is still part of the hit area.
        await group.getByRole('button',{name:'10s'}).click({position:{x:12,y:2}});
        await scene.getByText('Timer · 10s').waitFor();
        await checkInset('10s');
        await scene.getByRole('radio',{name:'JPEG'}).click();
        await scene.locator('[role=radio][aria-label=JPEG][aria-checked=true]').waitFor();
        await scene.getByRole('checkbox').press('Space');
        await scene.locator('[role=checkbox][aria-checked=false]').waitFor();
    }));

const embeddedPaint = control => control.evaluate(el=>{
    const css=getComputedStyle(el);
    return ['--neo-liquid-tint-contrast','--neo-liquid-button-ink','--glass-tint']
        .map(key=>css.getPropertyValue(key).trim());
});
const fullButton = ['90%','0%','35%'];
const subtleButton = ['90%','0%','36%'];

const bezel = face => face.evaluate(el=>{
    const css = getComputedStyle(el);
    return ['--neo-liquid-rim-width','--lamp-on'].map(name=>css.getPropertyValue(name).trim());
});

test('Crystal highlights taper independently of the lamp, theme and refractive lens',()=>
    lab('buttons',async (page,scene)=>{
        const face = scene.locator('.studio-play neo-material-face');
        const taper = page.locator('#studio-rim-taper');
        const reach = page.locator('#studio-rim-reach');
        const reduction = page.locator('#studio-rim-bottom-reduction');
        const rim = page.locator('#studio-crystal-rim');
        const palette = name=>page.getByRole('button',{name,exact:true}).click();
        await scene.locator('.studio-play [data-rim-taper=light][data-glass-mode=enhanced]').waitFor();
        const reflection = ()=>face.evaluate(el=>{
            const css = getComputedStyle(el,'::before');
            return [css.backgroundImage,css.maskImage];
        });
        const engine = await face.getAttribute('data-glass-renderer');
        const initial = await reflection();
        assert.match(initial[0],/conic-gradient/);
        assert.match(initial[1],/radial-gradient/);
        assert.equal(await reach.inputValue(),'90');
        await reach.fill('51');
        await page.waitForFunction(()=>getComputedStyle(document.querySelector('.studio-play neo-material-face'))
            .getPropertyValue('--neo-liquid-rim-reach').trim()==='51deg');
        assert.notEqual((await reflection())[0],initial[0]);
        await palette('Dark');
        await scene.locator('.studio-play [data-rim-taper=dark]').waitFor();
        assert.equal(await reach.inputValue(),'51');
        // Compare the same rendered button with and without the reflection.
        // The contour and displacement should be identical at both sides.
        await palette('Ink');
        await scene.locator('img[data-glass-backdrop]').first().evaluate(img=>img.decode());
        await scene.evaluate(el=>Promise.allSettled(el.getAnimations({subtree:true})
            .filter(a=>a instanceof CSSTransition).map(a=>a.finished)));
        assert.equal(await reduction.inputValue(),'20');
        const capture = async (value,drop)=>{
            if (drop !== undefined) {
                await reduction.fill(String(drop));
                await page.waitForFunction(n=>getComputedStyle(document.querySelector('.studio-play'))
                    .getPropertyValue('--neo-liquid-rim-bottom-reduction').trim()===n+'%',drop);
            }
            await page.locator('#studio-rim-light').fill(value);
            await page.waitForFunction(v=>parseFloat(getComputedStyle(document.querySelector('.studio-play'))
                .getPropertyValue('--neo-liquid-rim-light'))===v/100,Number(value));
            await page.mouse.move(1,1);
            await face.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
            return (await face.screenshot()).toString('base64');
        };
        const pixels = await page.evaluate(async sources=>{
            const [plain,...lit] = await Promise.all(sources.map(async src=>{
                const img=new Image();
                img.src='data:image/png;base64,'+src;
                await img.decode();
                const canvas=document.createElement('canvas');
                canvas.width=img.width;
                canvas.height=img.height;
                const ctx=canvas.getContext('2d');
                ctx.drawImage(img,0,0);
                return ctx.getImageData(0,0,img.width,img.height);
            }));
            const {width:w,height:h}=plain;
            const peak=(image,x,y,dx,dy)=>Math.max(...[0,1,2,3].map(i=>{
                const index=((y+dy*i)*w+x+dx*i)*4;
                return Math.abs(image.data[index]-plain.data[index]);
            }));
            return lit.map(img=>[peak(img,w>>1,0,0,1),peak(img,w>>1,h-1,0,-1),
                peak(img,0,h>>1,1,0),peak(img,w-1,h>>1,-1,0)]);
        },[await capture('0'),await capture('180'),await capture('180',0),await capture('180',75)]);
        const [[top,bottom],[equalTop,equalBottom],[lowTop,lowBottom]] = pixels;
        assert.ok(top>10 && bottom>10 && pixels.every(p=>p[2]<4 && p[3]<4),JSON.stringify(pixels));
        assert.ok(Math.abs(top-equalTop)<3 && Math.abs(top-lowTop)<3,JSON.stringify(pixels));
        assert.ok(Math.abs(bottom-equalBottom*.8)<3 && Math.abs(lowBottom-equalBottom*.25)<3,JSON.stringify(pixels));
        assert.match(await page.getByLabel('Theme CSS').inputValue(),/:root.dark \{[^}]*--neo-liquid-rim-bottom-reduction: 75%;/);
        await taper.uncheck();
        await scene.locator('.studio-play [data-rim-taper]').waitFor({state:'detached'});
        assert.ok(await reach.isDisabled() && await reduction.isDisabled());
        assert.match(await page.getByLabel('Theme CSS').inputValue(),/:root.dark \{[^}]*--neo-liquid-rim-taper: 0;/);
        await palette('Light');
        await scene.locator('.studio-play [data-rim-taper=light]').waitFor();
        assert.equal(await reduction.inputValue(),'20');
        await rim.uncheck();
        await page.waitForFunction(()=>getComputedStyle(document.querySelector('.studio-play neo-material-face'),'::before').opacity==='0');
        assert.ok(await reach.isDisabled() && await taper.isDisabled() && await reduction.isDisabled());
        assert.equal(await face.getAttribute('data-glass-renderer'),engine);
        await palette('Reset');
        assert.equal(await reach.inputValue(),'90');
        assert.ok(await taper.isChecked());
    }));

test('Adaptive rim mixes refracted color with the white glint and respects dark overrides',()=>
    lab('buttons',async (page,scene)=>{
        const face = scene.locator('.studio-play neo-material-face');
        const field = key=>page.locator('#studio-'+key);
        const adaptive = field('adaptive-rim'), chroma = field('rim-chroma'), white = field('rim-white');
        const palette = name=>page.getByRole('button',{name,exact:true}).click();
        const theme = page.getByLabel('Theme CSS');
        const waitRim = enabled=>page.waitForFunction(on=>
            document.querySelector('.studio-play neo-material-face')?.hasAttribute('data-chroma')===on,enabled);
        const render = async value=>{
            await chroma.fill(value);
            await page.waitForFunction(n=>getComputedStyle(document.querySelector('.studio-play'))
                .getPropertyValue('--neo-liquid-rim-chroma').trim()===n+'%',value);
            await page.mouse.move(1,1);
            await face.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
            return (await face.screenshot()).toString('base64');
        };
        await palette('Afterglow');
        await scene.locator('img[data-glass-backdrop]').evaluate(img=>img.decode());
        await scene.locator('.studio-play [data-glass-mode=enhanced]').waitFor();
        assert.ok(await adaptive.isChecked());
        await waitRim(true);
        await adaptive.uncheck();
        await waitRim(false);
        assert.ok(await chroma.isDisabled() && await white.isDisabled());
        await adaptive.check();
        await waitRim(true);
        assert.equal(await face.getAttribute('data-glass-renderer'),wk?'webgl-picture':'native-svg-backdrop');
        assert.equal(await chroma.inputValue(),'100');
        assert.equal(await white.inputValue(),'32');
        for (const dark of [false,true]) {
            if (dark) {
                await palette('Dark');
                await scene.locator('.studio-play [data-rim-taper=dark][data-chroma]').waitFor();
                assert.equal(await chroma.inputValue(),'150');
                await white.fill('48');
                assert.match(await theme.inputValue(),/:root.dark \{[^}]*--neo-liquid-rim-white: 0.48;/);
            }
            const [rim,center] = await page.evaluate(async sources=>{
                const [a,b]=await Promise.all(sources.map(async src=>{
                    const img=new Image();
                    img.src='data:image/png;base64,'+src;
                    await img.decode();
                    const canvas=document.createElement('canvas');
                    canvas.width=img.width;
                    canvas.height=img.height;
                    const ctx=canvas.getContext('2d');
                    ctx.drawImage(img,0,0);
                    return ctx.getImageData(0,0,img.width,img.height);
                }));
                const delta=(y,h)=>{
                    let max=0;
                    for (let i=y*a.width*4;i<(y+h)*a.width*4;i++)
                        max=Math.max(max,Math.abs(a.data[i]-b.data[i]));
                    return max;
                };
                return [Math.max(delta(0,5),delta(a.height-5,5)),delta((a.height>>1)-1,3)];
            },[await render('0'),await render('150')]);
            assert.ok(rim>5 && center<3,JSON.stringify({dark,rim,center}));
            await adaptive.uncheck();
            await waitRim(false);
            assert.ok(await chroma.isDisabled());
            if (!dark) await adaptive.check();
        }
        await palette('Light');
        await waitRim(true);
        assert.equal(await white.inputValue(),'32');
        await white.fill('100');
        await waitRim(false);
        assert.ok(await chroma.isDisabled());
        await white.fill('32');
        await waitRim(true);
        await field('edge-contrast').uncheck();
        await pictureRenderer(page);
        await scene.locator('.studio-play [data-glass-renderer=webgl-picture][data-chroma]').waitFor();
        const canvas=face.locator('canvas');
        const uploads=await canvas.getAttribute('data-texture-uploads');
        await render('60');
        assert.equal(await canvas.getAttribute('data-texture-uploads'),uploads);
        // The shader now owns tint. Selecting the Toggle must change the fill
        // even though the registered artwork and lens geometry stay fixed.
        const favorite=scene.locator('.studio-favorite');
        const sample=()=>favorite.locator('canvas').evaluate(el=>
            [...el.getContext('2d').getImageData(el.width>>1,el.height>>1,1,1).data].slice(0,3));
        const before=await sample();
        await favorite.click();
        await scene.locator('.studio-favorite[aria-pressed=true] [data-chroma]').waitFor();
        await page.waitForFunction(rgb=>{
            const el=document.querySelector('.studio-favorite canvas');
            const next=el.getContext('2d').getImageData(el.width>>1,el.height>>1,1,1).data;
            return rgb.some((n,i)=>Math.abs(n-next[i])>20);
        },before);
        await field('rim-taper').uncheck();
        await waitRim(false);
        assert.ok(await adaptive.isDisabled());
        await palette('Reset');
        assert.ok(await adaptive.isChecked());
    }));

// Sample the face clear of the rim, label and icon.
async function facePixel(page,face,x=15,y) {
    return page.evaluate(async ({data,x,y})=>{
        const img=new Image();
        img.src='data:image/png;base64,'+data;
        await img.decode();
        const canvas=document.createElement('canvas');
        canvas.width=img.width;
        canvas.height=img.height;
        const ctx=canvas.getContext('2d');
        ctx.drawImage(img,0,0);
        return [...ctx.getImageData(x,y ?? (img.height>>1),1,1).data].slice(0,3);
    },{x,y,data:(await face.screenshot()).toString('base64')});
}

test('Embedded neutral buttons follow the hue of the card and shade white independently',()=>
    lab('containers',async (page,scene)=>{
        const button = name=>page.getByRole('button',{name,exact:true});
        const face = button('Revert').locator('neo-material-face[data-chroma]');
        await button('Controls').click();
        const shade = page.locator('#studio-button-shade');
        const sample = async name=>{
            await button(name).click();
            await page.mouse.move(0,0);
            await scene.locator('img').evaluate(img=>img.decode());
            await face.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
            return facePixel(page,face);
        };
        const check = async ()=>{
            const blue = await sample('Mist');
            const warm = await sample('Ivory');
            const white = await sample('White');
            assert.ok(blue[2]-blue[0]>22 && warm[0]-warm[2]>13,JSON.stringify({blue,warm}));
            assert.ok(Math.max(...white)-Math.min(...white)<4 && white[1]<234,JSON.stringify(white));
            await shade.fill('0');
            const plain = await sample('White');
            assert.ok(plain[1]-white[1]>9,JSON.stringify({plain,white}));
            const colored = await sample('Mist');
            assert.ok(blue.every((channel,i)=>Math.abs(channel-colored[i])<3),JSON.stringify({blue,colored}));
            await shade.fill('10');
        };
        await check();
        if (!wk) {
            await pictureRenderer(page);
            await face.locator('canvas.neo-glass-webgl').waitFor();
            await check();
        }
    }));

test('Embedded fields stay near the neutral reference independently of action buttons',()=>
    lab('containers',async (page,scene)=>{
        const button = name=>page.getByRole('button',{name,exact:true});
        await button('Controls').click();
        await button('White').click();
        const editor = scene.locator('[data-neo-chrome=editor] > neo-material-face[data-chroma]');
        const action = button('Revert').locator('neo-material-face[data-chroma]');
        const shade = page.locator('#studio-field-shade');
        const sample = async face=>{
            await page.mouse.move(0,0);
            await face.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
            return facePixel(page,face);
        };
        const check = async ()=>{
            const base = await sample(editor);
            assert.ok(base.every(v=>v>=238 && v<=244),JSON.stringify(base));
            const before = await sample(action);
            await shade.fill('12');
            const deeper = await sample(editor);
            assert.ok(base[1]-deeper[1]>=10,JSON.stringify({base,deeper}));
            assert.deepEqual(await sample(action),before);
            // Near-white tuning must leave the original adaptive tint on colored glass.
            for (const name of ['Mist','Ivory']) {
                await button(name).click();
                await scene.locator('img').evaluate(img=>img.decode());
                const colored = await sample(editor);
                await shade.fill('6');
                const normal = await sample(editor);
                const spread = normal[2]-normal[0];
                assert.ok(name==='Mist' ? spread > 22 : spread < -13,JSON.stringify({name,normal}));
                assert.ok(normal.every((v,i)=>Math.abs(v-colored[i])<=2),JSON.stringify({name,normal,colored}));
                await shade.fill('12');
            }
            await shade.fill('6');
            await button('White').click();
        };
        await check();
        if (!wk) {
            await pictureRenderer(page);
            await editor.locator('canvas.neo-glass-webgl').waitFor();
            await check();
        }
    }));

test('Pale backdrop contrast deepens ivory without raising opacity or washing out darker pixels',()=>
    lab('floating',async (page,scene)=>{
        const scroll=scene.locator('.floating-scroll');
        const play=scene.locator('.studio-play neo-material-face');
        const contrast=page.locator('#studio-tint-contrast');
        await scene.locator('img').evaluate(el=>el.decode());
        await scene.locator('.studio-play [data-chroma]').waitFor();
        assert.equal(await contrast.inputValue(),'90');
        const capture=async (y,strength)=>{
            await contrast.fill(String(strength));
            await scroll.evaluate((el,y)=>el.scrollTop=el.querySelector('img').clientWidth*y/1080,y);
            await page.mouse.move(1,1);
            await page.waitForFunction(n=>getComputedStyle(document.querySelector('.studio-play'))
                .getPropertyValue('--neo-liquid-tint-contrast').trim()===n+'%',strength);
            await play.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
            return facePixel(page,play);
        };
        // The third poster is #f6f3ea. Avoid the glyphs, contour and highlight.
        const flat=await capture(2132,0), rich=await capture(2132,90);
        assert.ok(flat[1]>=244 && rich[1]<239 && rich[0]-rich[2]>12,JSON.stringify({flat,rich}));
        assert.equal(await page.locator('#studio-tint').inputValue(),'35');
        assert.match(await page.getByLabel('Theme CSS').inputValue(),/--neo-liquid-tint-contrast: 90%;/);
        await page.locator('#studio-adaptive-rim').uncheck();
        await page.waitForFunction(()=>!document.querySelector('.studio-play [data-chroma]'));
        const plain=await capture(2132,90);
        assert.ok(plain.every((v,i)=>Math.abs(v-rich[i])<=2),JSON.stringify({plain,rich}));
        await page.locator('#studio-adaptive-rim').check();
        // At 150% zoom, sample blue between the enlarged white title and the moon.
        for (const y of [1110,1410]) {
            const original=await capture(y,0), adjusted=await capture(y,90);
            assert.ok(y===1110 ? Math.max(...original)<150 : original[2]-original[0]>100,
                JSON.stringify({y,original}));
            assert.ok(original.every((v,i)=>Math.abs(v-adjusted[i])<=2),JSON.stringify({y,original,adjusted}));
        }
        await page.getByRole('button',{name:'Dark',exact:true}).click();
        assert.ok(await contrast.isDisabled());
    }));

test('Floating controls stay pinned during scrolling and playback reuses WebGL textures',()=>
    lab('floating',async (page,scene)=>{
        const viewport=scene.locator('.floating-scroll');
        const button=name=>scene.getByRole('button',{name,exact:true});
        const top=()=>viewport.evaluate(el=>el.scrollTop);
        const positions=()=>viewport.evaluate(el=>{
            const y=el.getBoundingClientRect().top;
            return [...el.querySelectorAll('.floating-tools button,.studio-nav')].map(node=>node.getBoundingClientRect().top-y);
        });
        const img=viewport.locator('img');
        await img.evaluate(el=>el.decode());
        await page.locator('#studio-adaptive-rim').check();
        const faces=scene.locator('neo-material-face[data-chroma]');
        await faces.nth(3).waitFor();
        const pinned=await positions();
        assert.equal(pinned.length,4);
        const play=scene.locator('.studio-play neo-material-face');
        const first=await play.screenshot();
        await viewport.evaluate(el=>el.scrollTop=el.scrollHeight*.35);
        await viewport.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        assert.ok(await top()>100);
        assert.deepEqual(await positions(),pinned);
        assert.ok(!first.equals(await play.screenshot()),'The backdrop should move inside the glass');
        await button('Back to top').click();
        await page.waitForFunction(()=>document.querySelector('.floating-scroll').scrollTop===0);
        if (!wk) await pictureRenderer(page);
        const lenses=scene.locator('[data-glass-renderer=webgl-picture][data-chroma] canvas');
        await lenses.nth(3).waitFor();
        const counters=()=>lenses.evaluateAll(nodes=>nodes.map(c=>[Number(c.dataset.draws),Number(c.dataset.textureUploads)]));
        const initial=await counters();
        await button('Play').click();
        await page.waitForFunction(()=>document.querySelector('.floating-scroll').scrollTop>32);
        await button('Pause').click();
        await button('Play').waitFor();
        const paused=await top();
        await page.waitForTimeout(200);
        assert.equal(await top(),paused);
        const after=await counters();
        assert.equal(after.length,4);
        assert.ok(after.every(([draws,uploads],i)=>draws>initial[i][0] && uploads===initial[i][1]));
        await page.setViewportSize({width:390,height:844});
        await button('Lake').click();
        await scene.locator('img[src$="stillwater.svg"]').evaluate(el=>el.decode());
        assert.equal(await top(),0);
        const mobile=await positions();
        await viewport.focus();
        await page.keyboard.press('End');
        await page.waitForFunction(()=>{
            const v=document.querySelector('.floating-scroll');
            return v.scrollHeight-v.scrollTop-v.clientHeight<2;
        });
        assert.deepEqual(await positions(),mobile);
        await button('Grid').click();
        await scene.locator('img[src$="optics-grid.svg"]').evaluate(el=>el.decode());
        assert.equal(await top(),0);
        await button('Play').click();
        await button('Pause').waitFor();
        await viewport.dispatchEvent('wheel',{deltaY:60});
        await button('Play').waitFor();
    }));

test('Unlit navigation refracts independently of the segmented control',()=>
    lab('selection',async (page,scene)=>{
        const nav = scene.locator('.studio-nav [data-neo-selection=nav] > neo-material-face');
        const segments = scene.locator('.studio-days [data-neo-selection=segments] > neo-material-face');
        const width = page.locator('#studio-nav-rim-width');
        await scene.locator('.studio-nav neo-material-face[data-glass-mode=enhanced]').waitFor();
        assert.deepEqual(await bezel(nav),['14px','0']);
        assert.deepEqual(await bezel(segments),['10px','0']);
        await width.fill('0');
        await scene.locator('.studio-nav neo-material-face[data-glass-mode=frost]').waitFor();
        assert.equal(await segments.getAttribute('data-glass-mode'),'enhanced');
        await width.fill('12');
        await scene.locator('.studio-nav neo-material-face[data-glass-mode=enhanced]').waitFor();
        assert.deepEqual(await bezel(nav),['12px','0']);
        assert.deepEqual(await bezel(segments),['10px','0']);
        await page.getByRole('button',{name:'Dark',exact:true}).click();
        await page.locator('.neo-studio.dark').waitFor();
        assert.deepEqual(await bezel(nav),['12px','0']);
    }));

test('Liquid popup rows use Luma spacing across palettes, submenus and context menus',()=>
    lab('overlays',async (page,scene,preset)=>{
        await page.emulateMedia({reducedMotion:'reduce'});
        const actions=scene.getByRole('button',{name:'Actions'});
        const panel=page.locator('[data-state=open]:is([role=menu],[role=listbox])');
        const check=async (popup,count,liquid=true)=>{
            const rows=popup.locator('[role=menuitem],[role=option]');
            await rows.nth(count-1).waitFor();
            const metrics=await rows.evaluateAll(items=>items.map(row=>{
                const style=getComputedStyle(row);
                return [row.offsetHeight,style.paddingBlockStart,style.paddingInlineStart,
                    getComputedStyle(row.parentElement).paddingInlineStart];
            }));
            assert.deepEqual(metrics,Array(count).fill(liquid?[36,'8px','12px','6px']:[32,'6px','8px','4px']));
        };
        const dismiss=async ()=>{
            await page.keyboard.press('Escape');
            await panel.first().waitFor({state:'hidden'});
        };
        await scene.getByRole('combobox',{name:'Location'}).click();
        await check(panel,3);
        await dismiss();
        await actions.click();
        await check(panel,3);
        await panel.getByText('Jump to').hover();
        await check(panel.nth(1),3);
        await panel.getByText('Pine Lake').click();
        await panel.first().waitFor({state:'hidden'});
        await page.getByRole('button',{name:'Dark',exact:true}).click();
        await scene.locator('.studio-context').click({button:'right'});
        await check(panel,2);
        await dismiss();
        await preset('Classic');
        await actions.click();
        await check(panel,3,false);
        await dismiss();
    }));

test('Portals inherit the trigger theme, support submenus, and release closed surfaces',()=>
    lab('overlays',async (page,scene)=>{
        const panel = page.locator('[data-neo-chrome=panel][data-state=open]');
        const face = panel.locator(':scope > neo-material-face[data-glass-ready]');
        const closed = ()=>page.waitForFunction(()=>!document.querySelector('[data-panel][data-glass-ready],[data-neo-chrome=panel][data-state=open]'));
        await page.getByRole('button',{name:'Dark',exact:true}).click();
        await page.locator('.neo-studio.dark').waitFor();
        assert.equal(await page.locator('#studio-panel-rim-width').inputValue(),'10');
        await page.locator('#studio-panel-rim-width').fill('16');
        await scene.getByText('Actions').click();
        await face.waitFor();
        assert.deepEqual(await bezel(face),['16px','0']);
        assert.equal(await face.getAttribute('data-palette'),'dark');
        assert.equal(await face.getAttribute('data-rim-taper'),'dark');
        assert.equal(await face.evaluate(el=>getComputedStyle(el).getPropertyValue('--glass-tint').trim()),'80%');
        await panel.getByText('Jump to').hover();
        await face.nth(1).waitFor();
        assert.deepEqual(await bezel(face.nth(1)),['16px','0']);
        assert.equal(await face.nth(1).evaluate(el=>getComputedStyle(el).getPropertyValue('--glass-tint').trim()),'80%');
        await panel.getByText('Pine Lake').click();
        await closed();
        await scene.locator('.studio-context').getByText('Pine Lake').waitFor();
        await scene.getByText('Info').click();
        await face.waitFor();
        await page.keyboard.press('Escape');
        await closed();
        await scene.locator('.studio-context').click({button:'right'});
        await panel.getByText('Bookmark',{exact:true}).click();
        await closed();
        await scene.getByText(/Saved ·/).waitFor();
        await scene.locator('[aria-label=Location]').click();
        await face.waitFor();
        await panel.getByText('High Point').click();
        await closed();
        await scene.locator('.studio-context').getByText('High Point').waitFor();
    }));

test('Popup treatments keep separate palette overrides, trigger optics and Card settings',()=>
    lab('overlays',async (page,scene)=>{
        const button = name=>page.getByRole('button',{name,exact:true});
        const popup = page.locator('[data-neo-chrome=panel][data-state=open] > [data-panel][data-glass-ready]');
        const tint = page.locator('#studio-panel-tint');
        const card = scene.locator('[data-neo-card=Liquid] [data-neo-chrome=card] > neo-material-face');
        const trigger = button('Info').locator('neo-material-face');
        const optics = face=>face.evaluate(el=>{
            const css=getComputedStyle(el);
            // The face morphs during entry. Its owner already has the final geometry.
            const tokens=['--glass-tint','--neo-liquid-frost','--neo-liquid-rim-width','--lamp-on','--neo-liquid-bend'];
            return [getComputedStyle(el.parentElement).borderTopLeftRadius,...tokens.map(name=>css.getPropertyValue(name).trim())];
        });
        const info = async expected=>{
            await button('Info').click();
            await popup.waitFor();
            assert.deepEqual(await optics(popup),expected);
            await page.keyboard.press('Escape');
            await popup.waitFor({state:'detached'});
        };
        const baseline=['28px','60%','9px','12px','1','170%'];
        assert.deepEqual(await embeddedPaint(trigger),fullButton);
        assert.deepEqual(await embeddedPaint(scene.getByLabel('Location').locator('neo-material-face')),['90%','0%','35%']);
        assert.deepEqual(await optics(card),baseline);
        await info(['19px','80%','4px','10px','0','200%']);
        await tint.fill('73');
        await button('Container').click();
        await info(['28px','80%','9px','12px','1','170%']);
        await page.locator('#studio-panel-frost').fill('7');
        await button('Triggers').click();
        await page.locator('#studio-frost').fill('2');
        await button('Card').click();
        await page.locator('#studio-tint').fill('83');
        await button('Dark').click();
        await button('Popup').click();
        assert.equal(await tint.inputValue(),'80');
        await tint.fill('64');
        await info(['28px','64%','7px','12px','0','170%']);
        assert.deepEqual((await optics(trigger)).slice(1),['36%','2px','4px','0','85%']);
        assert.deepEqual(await embeddedPaint(trigger),subtleButton);
        await page.locator('#studio-show-card').uncheck();
        assert.deepEqual(await embeddedPaint(trigger),['90%','','58%']);
        assert.deepEqual((await optics(trigger)).slice(1),['58%','4px','10px','0','200%']);
        await page.locator('#studio-show-card').check();
        assert.deepEqual(await optics(card),['28px','68%','9px','12px','0','170%']);
        await button('Compact').click();
        assert.equal(await tint.inputValue(),'80');
        await button('Use light settings').click();
        assert.equal(await tint.inputValue(),'73');
        await button('Container').click();
        assert.equal(await tint.inputValue(),'64');
        const css = await page.getByLabel('Theme CSS').inputValue();
        assert.match(css,/--neo-liquid-card-tint: 83%;/);
        assert.match(css,/--neo-liquid-frost: 2px;/);
        assert.match(css,/--neo-liquid-panel-frost: 7px;/);
        assert.match(css,/:root.dark \{[^}]*--neo-liquid-panel-tint: 64%;/);
        assert.equal(css.match(/--neo-liquid-panel-tint:/g).length,2);
        await button('Reset').click();
        assert.equal(await tint.inputValue(),'80');
        await button('Light').click();
        await info(['28px','80%','7px','12px','1','170%']);
        assert.equal((await optics(card))[1],'83%');
        await button('Compact').click();
        assert.equal(await tint.inputValue(),'73');
    }));

test('WebGL popup crosses the Card edge, handles nested menus and releases idle lenses',()=>
    lab('overlays',async (page,scene)=>{
        const button = name=>page.getByRole('button',{name,exact:true});
        await button('Ink').click();
        await button('Container').click();
        await page.locator('#studio-panel-adaptive-rim').uncheck();
        await page.locator('#studio-panel-tint-contrast').fill('0');
        await page.locator('#studio-panel-renderer').evaluate(el=>{
            el.value='1';
            el.dispatchEvent(new Event('change',{bubbles:true}));
        });
        await button('Card').click();
        await page.locator('#studio-tint').fill('100');
        const lens = page.locator('[data-neo-chrome=panel][data-state=open] canvas.neo-glass-webgl');
        const sample = async ()=>{
            await button('Info').click();
            await lens.waitFor();
            await page.waitForFunction(()=>document.querySelector('[data-panel] canvas')?.dataset.draws);
            const pixels = await lens.evaluate(c=>[.25,.9].map(x=>
                c.getContext('2d').getImageData(c.width*x,c.height/2,1,1).data[0]));
            await page.keyboard.press('Escape');
            await lens.waitFor({state:'detached'});
            return pixels;
        };
        const [inside,outside]=await sample();
        assert.ok(inside>240 && outside<50,JSON.stringify({inside,outside}));
        const card=page.getByLabel('Show Liquid Card');
        await card.uncheck();
        await scene.locator('[data-neo-card]').waitFor({state:'detached'});
        assert.ok((await sample()).every(n=>n<50));
        await card.check();
        await button('Actions').click();
        await page.getByText('Jump to',{exact:true}).hover();
        await lens.nth(1).waitFor();
        const counters=()=>lens.evaluateAll(nodes=>nodes.map(c=>[c.dataset.textureUploads,c.dataset.draws]));
        const before=await counters();
        await page.waitForTimeout(350);
        assert.deepEqual(await counters(),before);
        await page.getByRole('menuitem',{name:'Pine Lake'}).click();
        await page.waitForFunction(()=>!document.querySelector('[data-panel] canvas'));
        await scene.locator('.studio-context').getByText('Pine Lake').waitFor();
    }));

test('WebGL Choices bends the tab glyphs at both shoulders independently of zoom',()=>
    lab('choices',async (page,scene)=>{
        await page.setViewportSize({width:390,height:844});
        await page.getByRole('button',{name:'Afterglow',exact:true}).click();
        await page.getByRole('button',{name:'Dark',exact:true}).click();
        await page.getByLabel('Accent selected label').check();
        if (!wk) await page.locator('#studio-renderer').evaluate(el=>{
            el.value='1';
            el.dispatchEvent(new Event('change',{bubbles:true}));
        });
        const tabs = scene.locator('[role=tablist][data-selection-ready]');
        await tabs.locator('neo-material-face[data-glass-renderer=webgl-picture]').waitFor();
        await tabs.scrollIntoViewIfNeeded();
        await drag(page,tabs,1/6,1/3,async ()=>{
            const labels = tabs.locator('.neo-glass-label-zoom');
            await labels.waitFor();
            await page.waitForFunction(()=>{
                const face = document.querySelector('[role=tablist] .neo-glass-active');
                return +face.style.getPropertyValue('--selection-lift') > .999;
            });
            // Hold the pose and the content scale fixed. Only bypass the ink
            // filter, so a uniform magnifier cannot pass this comparison.
            const shot = async () => (await tabs.screenshot({scale:'css'})).toString('base64');
            const bent = await shot();
            const bypass = await page.addStyleTag({content:'.neo-glass-label-zoom{filter:none!important}'});
            const straight = await shot();
            await bypass.evaluate(el=>el.remove());
            const counts = await page.evaluate(async pair=>{
                const [a,b] = await Promise.all(pair.map(async png=>{
                    const img = new Image();
                    img.src = 'data:image/png;base64,' + png;
                    await img.decode();
                    const ctx = document.createElement('canvas').getContext('2d');
                    ctx.drawImage(img,0,0);
                    return ctx.getImageData(0,0,img.width,img.height);
                }));
                const changed = [0,0,0];
                for (let i=0;i<a.width*a.height;i++) {
                    const slot = Math.floor(3*(i%a.width)/a.width);
                    if (Math.abs(a.data[4*i]-b.data[4*i]) < 50) continue;
                    // Only count newly painted yellow pixels in Photo and
                    // newly painted white pixels in Video. Burst is outside.
                    if (slot < 2 && a.data[4*i] < 180) continue;
                    if (slot === 0 && a.data[4*i+2] > 100) continue;
                    if (slot === 1 && a.data[4*i+2] < 170) continue;
                    changed[slot]++;
                }
                return changed;
            },[bent,straight]);
            assert.ok(counts[0]>5 && counts[1]>5, 'Yellow Photo and white Video should bend ' + counts);
            assert.equal(counts[2],0,'Burst outside the glass must stay untouched');
            const box = await tabs.boundingBox();
            await page.mouse.move(box.x + box.width/2, box.y + box.height/2);
        });
        await tabs.locator('.neo-glass-label-zoom').waitFor({state:'detached'});
        await tabs.getByRole('tab',{name:'Video',selected:true}).waitFor();
        assert.equal(await tabs.getByRole('tab',{name:'Video'}).evaluate(el=>getComputedStyle(el).color),
            'rgb(255, 218, 50)');
    }));

test('WebGL lenses sample the panel above the registered picture and reuse the texture',()=>
    lab('choices',async (page,scene)=>{
        await page.getByRole('button',{name:'Quiet coast',exact:true}).click();
        await scene.locator('img[src$="/coast.svg"]').evaluate(img=>img.decode());
        // Auto already chooses WebGL on WebKit. Switching engines while the
        // first frame is being read would reset per-canvas upload counters.
        if (!wk) await page.locator('#studio-renderer').evaluate(el=>{
            el.value='1';
            el.dispatchEvent(new Event('change',{bubbles:true}));
        });
        const desk = scene.locator('.studio-choices');
        const canvases = desk.locator('neo-material-face[data-glass-renderer=webgl-picture] canvas');
        await canvases.nth(5).waitFor({state:'attached'});
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        // Isolate the underlying panel. The adaptive renderer normally
        // includes each control's own semantic fill in its canvas.
        await page.locator('#studio-adaptive-rim').uncheck();
        await page.locator('#studio-tint-contrast').fill('0');
        const opacity = page.getByRole('slider',{name:'Card background opacity'});
        const exported = page.getByLabel('Theme CSS');
        const theme = await exported.inputValue();
        assert.equal(await opacity.inputValue(),'60');
        await opacity.press('End');
        await page.locator('output[for=studio-card-opacity]',{hasText:'100%'}).waitFor();
        await page.waitForFunction(()=>{
            const nodes = [...document.querySelectorAll('.studio-choices canvas')];
            return nodes.length===6 && nodes.every(c=>
                c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[0]>250);
        });
        const pixels = async () => canvases.evaluateAll(nodes=>nodes.map(canvas=>{
            const rgb=canvas.getContext('2d').getImageData(canvas.width/2,canvas.height/2,1,1).data;
            return {rgb:[...rgb].slice(0,3), uploads:canvas.dataset.textureUploads};
        }));
        const light = await pixels();
        assert.equal(light.length,6);
        assert.ok(light.every(p=>Math.min(...p.rgb)>190),JSON.stringify(light));

        await opacity.press('Home');
        await page.locator('output[for=studio-card-opacity]',{hasText:/^0%$/}).waitFor();
        await page.waitForFunction(()=>{
            const c = document.querySelector('.studio-choices [role=tablist] canvas');
            return c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[0]<235;
        });
        const clear = await pixels();
        assert.deepEqual(clear.map(p=>p.uploads),light.map(p=>p.uploads));
        assert.equal(await exported.inputValue(),theme);
        assert.equal(await desk.evaluate(el=>getComputedStyle(el).opacity),'1');

        await page.getByRole('button',{name:'Dark',exact:true}).click();
        await page.locator('.neo-studio.dark').waitFor();
        assert.equal(await opacity.inputValue(),'0');
        await opacity.press('End');
        await page.locator('output[for=studio-card-opacity]',{hasText:'100%'}).waitFor();
        await page.waitForFunction(()=>{
            const c = document.querySelector('.studio-choices [role=tablist] canvas');
            return c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[0]<50;
        });

        // Change just the intervening paint, with the source and crops fixed.
        await desk.evaluate(el=>el.style.backgroundColor='rgb(32, 32, 32)');
        await page.waitForFunction(()=>{
            const nodes = [...document.querySelectorAll('.studio-choices canvas')];
            return nodes.length===6 && nodes.every(c=>
                Math.abs(c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[0]-32)<3);
        });
        const dark = await pixels();
        assert.deepEqual(dark.map(p=>p.uploads),light.map(p=>p.uploads));
        assert.ok(dark.every(p=>p.rgb.every(v=>Math.abs(v-32)<3)));

        // A gradient cannot be represented by the shader's solid panel layers.
        await desk.evaluate(el=>el.style.backgroundImage='linear-gradient(red, blue)');
        await page.waitForFunction(()=>!document.querySelector('.studio-choices [data-glass-renderer]'));
        await desk.evaluate(el=>el.removeAttribute('style'));
        await canvases.nth(5).waitFor({state:'attached'});
    }));

test('Liquid press style switches live and Select reserves its outline for keyboard focus',()=>
    lab('overlays',async (page,scene)=>{
        const select = scene.getByRole('combobox',{name:'Location'});
        const face = select.locator('neo-material-face');
        const style = page.getByLabel('Press style',{exact:true});
        const trigger = await select.elementHandle();
        const recessed = n=>page.waitForFunction(n=>
            document.querySelectorAll('.studio-row button > neo-material-face[data-recessed]').length===n,n);
        const pointerChrome = async ()=>{
            const chrome = await select.evaluate(el=>{
                const s = getComputedStyle(el);
                return [s.borderWidth,s.boxShadow,s.outlineStyle];
            });
            assert.deepEqual(chrome,['0px','none','none']);
        };
        const press = async ()=>{
            const box = await select.boundingBox();
            await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
            await page.mouse.down();
            await select.locator('[data-pressed]').waitFor();
            return box;
        };
        const close = async ()=>{
            await page.keyboard.press('Escape');
            await page.waitForFunction(el=>el.getAttribute('aria-expanded')==='false',trigger);
        };
        await select.locator('[data-recessed][data-glass-ready]').waitFor();
        await recessed(1);
        const before = await press();
        await page.waitForFunction(el=>el.querySelector('neo-material-face').getBoundingClientRect().height < el.offsetHeight-.5,trigger);
        assert.deepEqual(await select.boundingBox(),before);
        assert.equal(await select.evaluate(el=>el.style.getPropertyValue('--press-transform')),'');
        await pointerChrome();
        await page.mouse.up();
        await page.getByRole('option',{name:'High Point'}).waitFor();
        await pointerChrome();
        await page.waitForFunction(el=>getComputedStyle(el,'::after').opacity==='0.52',await face.elementHandle());
        await page.getByRole('option',{name:'High Point'}).click();
        await scene.locator('.studio-context').getByText('High Point').waitFor();
        await pointerChrome();
        await scene.getByRole('button',{name:'Actions'}).focus();
        await page.keyboard.press('Shift+Tab');
        await page.waitForFunction(el=>el.matches(':focus-visible') && getComputedStyle(el).outlineStyle==='solid',trigger);

        await page.getByRole('button',{name:'Triggers',exact:true}).click();
        await page.getByText('Press & stretch',{exact:true}).click();
        await style.selectOption({label:'Elastic'});
        await recessed(0);
        await press();
        await page.waitForFunction(el=>el.style.getPropertyValue('--press-transform').includes('scale('),trigger);
        await page.mouse.up();
        await page.getByRole('option',{name:'East Pier'}).waitFor();
        await close();
        await style.selectOption({label:'Recessed'});
        await recessed(3);
        assert.ok(await page.getByLabel('Stretch',{exact:true}).isDisabled());
        assert.match(await page.getByLabel('Theme CSS').inputValue(),/--neo-liquid-press-style: recessed;/);
        await page.getByRole('button',{name:'Dark',exact:true}).click();
        await recessed(3);
        await style.selectOption({label:'Elastic'});
        await recessed(0);
        await page.getByRole('button',{name:'Use light value for Press style'}).click();
        await recessed(3);
        await page.emulateMedia({reducedMotion:'reduce'});
        const stationary = await face.boundingBox();
        await press();
        assert.deepEqual(await face.boundingBox(),stationary);
        await page.mouse.up();
        await page.getByRole('option',{name:'East Pier'}).waitFor();
        await close();
    }));

test('Recess controls preserve their defaults, tune independently and follow the panel radius',()=>
    lab('overlays',async (page,scene)=>{
        const trigger = scene.getByRole('combobox',{name:'Location'});
        const face = trigger.locator('neo-material-face[data-recessed]');
        await face.waitFor();
        await page.getByRole('button',{name:'Triggers',exact:true}).click();
        await page.getByText('Press & stretch',{exact:true}).click();
        const style = page.getByLabel('Press style',{exact:true});
        const knobs = ['Recessed depth','Recessed shadow intensity','Compression ratio']
            .map(name=>page.getByRole('slider',{name,exact:true}));
        const values = ()=>Promise.all(knobs.map(knob=>knob.inputValue()));
        assert.deepEqual(await values(),['4','100','4']);
        await style.selectOption({label:'Elastic'});
        assert.ok((await Promise.all(knobs.map(k=>k.isDisabled()))).every(Boolean));
        await style.selectOption({label:'Recessed'});
        await knobs[0].fill('8');
        await knobs[1].fill('50');
        await knobs[2].fill('9.5');
        const css = await page.getByLabel('Theme CSS').inputValue();
        assert.match(css,/--neo-liquid-press-depth: 8px;/);
        assert.match(css,/--neo-liquid-press-shadow-intensity: 0.5;/);
        assert.match(css,/--neo-liquid-press-compression: 9.5%;/);
        await page.getByRole('button',{name:'Dark',exact:true}).click();
        assert.deepEqual(await values(),['8','50','9.5']);
        await knobs[2].fill('0');
        await page.getByRole('button',{name:'Light',exact:true}).click();
        assert.deepEqual(await values(),['8','50','9.5']);

        const box = await trigger.boundingBox();
        await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
        await page.mouse.down();
        await page.waitForFunction(el=>Math.abs(el.getBoundingClientRect().height/el.offsetHeight-.905)<.001,await face.elementHandle());
        const shade = await face.evaluate(el=>getComputedStyle(el,'::after').boxShadow);
        assert.match(shade,/8px 16px -4px/);
        assert.match(shade,/0\.18/);
        await page.mouse.up();
        const panel = page.locator('[data-neo-chrome=panel][data-state=open]');
        const radii = (role,radius)=>page.waitForFunction(([role,radius])=>{
            const items = [...document.querySelectorAll('[data-neo-chrome=panel][data-state=open] [role='+role+']')];
            return items.length>=3 && items.every(el=>getComputedStyle(el).borderRadius===radius);
        },[role,radius]);
        await radii('option','13px');
        await page.keyboard.press('Escape');
        await panel.waitFor({state:'hidden'});
        await page.getByRole('button',{name:'Popup',exact:true}).click();
        await page.getByText('Panel motion',{exact:true}).click();
        await page.getByRole('slider',{name:'Corner radius'}).fill('12');
        await scene.getByRole('button',{name:'Actions'}).click();
        await radii('menuitem','6px');
        await page.keyboard.press('Escape');
        await panel.waitFor({state:'hidden'});
    }));

async function pausePanelExit(panels) {
    // Stop at the midpoint even with a slow software renderer.
    await panels.evaluateAll(async panels=>{
        // Blazor can render the face before Floating UI shows its wrapper.
        // Wait for the scheduled entrance before measuring the settled panel.
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        await Promise.all(panels.flatMap(el=>el.getAnimations({subtree:true})).map(a=>a.finished.catch(()=>{})));
        window.closingPanels = panels.map(panel=>{
            const portal = panel.closest('[data-portal-content]');
            const face = panel.querySelector('[data-panel]');
            const before = face.getBoundingClientRect();
            const sample = {portal,face,before};
            const observer = new MutationObserver(()=>{
                if (panel.dataset.state!=='closed') return;
                observer.disconnect();
                // Inspect the first frame after the selection commit before
                // seeking. A midpoint alone can hide a skipped transition.
                const midpoint = ()=>{
                    sample.start = Number(getComputedStyle(portal).opacity);
                    for (const a of portal.getAnimations()) {
                        a.pause();
                        a.currentTime = a.effect.getTiming().duration / 2;
                    }
                };
                if (panel.matches('[role=listbox]')) requestAnimationFrame(midpoint);
                else midpoint();
            });
            observer.observe(panel,{attributeFilter:['data-state']});
            return sample;
        });
    });
}

async function checkPanelFade(page,count,duration=420) {
    await page.waitForFunction(()=>window.closingPanels.every(p=>p.start!==undefined));
    const samples = await page.evaluate(()=>window.closingPanels.map(({portal,face,before,start})=>{
        const css = getComputedStyle(portal);
        const {x,y,width,height} = face.getBoundingClientRect();
        return {
            start, inert:portal.inert || face.parentElement.inert, visible:css.visibility, alpha:Number(css.opacity),
            delta:Math.max(...Object.entries({x,y,width,height}).map(([k,v])=>Math.abs(v-before[k]))),
            duration:portal.getAnimations().find(a=>a.transitionProperty==='opacity')?.effect.getTiming().duration,
            ready:face.hasAttribute('data-glass-ready')
        };
    }));
    assert.equal(samples.length,count);
    for (const s of samples) {
        assert.ok(s.inert && s.ready && s.visible==='visible',JSON.stringify(s));
        assert.ok(s.alpha>0 && s.alpha<1 && s.delta<.1,JSON.stringify(s));
        assert.equal(s.duration,duration);
    }
    return samples;
}

test('Liquid Popover shares the menu fade and stays interactive on rapid reopen',()=>
    lab('overlays',async (page,scene)=>{
        const trigger = scene.getByText('Info',{exact:true});
        const panel = page.locator('[data-neo-chrome=panel][data-state=open]');
        await page.getByText('Panel motion',{exact:true}).click();
        await page.locator('#studio-panel-close').fill('420');
        await trigger.click();
        await panel.locator('[data-glass-ready]').waitFor();
        await pausePanelExit(panel);
        await page.keyboard.press('Escape');
        await checkPanelFade(page,1);
        await trigger.click();
        await panel.waitFor();
        assert.equal(await panel.evaluate(el=>!!el.closest('[inert]')),false);
        await page.keyboard.press('Escape');
        await page.waitForFunction(()=>!document.querySelector('[data-panel][data-glass-ready]'));
    }));

test('Form cards and controls follow the Lab palette independently of the host',()=>
    lab('forms',async (page,scene)=>{
        await page.locator('html.dark .neo-studio[data-palette=light]').waitFor();
        const check = async palette=>{
            await page.locator(`.neo-studio[data-palette=${palette}]`).waitFor();
            const colors = await scene.evaluate(root=>{
                const lab = getComputedStyle(root.closest('.neo-studio'));
                const token = (style,key)=>style.getPropertyValue('--'+key).trim();
                const cards = [...root.querySelectorAll('[data-neo-card=Liquid]')];
                return {
                    background:token(lab,'background'), foreground:lab.color,
                    fill:cards.map(card=>token(getComputedStyle(card.querySelector('[data-neo-chrome=card]')),'neo-liquid-color')),
                    ink:[...root.querySelectorAll('[data-neo-card=Liquid], [data-neo-popup=Liquid]')].map(el=>getComputedStyle(el).color),
                    muted:token(getComputedStyle(root.querySelector('th')),'muted-foreground'),
                    expectedMuted:token(lab,'muted-ink')
                };
            });
            assert.deepEqual(colors.fill,[colors.background,colors.background]);
            assert.deepEqual(colors.ink,Array(5).fill(colors.foreground));
            assert.equal(colors.muted,colors.expectedMuted);
            return colors;
        };
        const light = await check('light');
        await page.getByRole('button',{name:'Dark',exact:true}).click();
        const dark = await check('dark');
        assert.notEqual(light.background,dark.background);
        await page.evaluate(()=>document.documentElement.classList.remove('dark'));
        assert.deepEqual(await check('dark'),dark);
        await page.getByRole('button',{name:'Light',exact:true}).click();
        assert.deepEqual(await check('light'),light);
    },page=>page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'})));

test('Liquid form pickers fade in place without inner search or compound input outlines',()=>
    lab('forms',async (page,scene)=>{
        const triggers = scene.locator('[data-neo-popup]');
        const panel = page.locator('[data-neo-chrome=panel][data-state=open]');
        const focus = async input=>{
            await input.focus();
            assert.equal(await input.evaluate(el=>el===document.activeElement && getComputedStyle(el).outlineStyle==='none'),true);
        };
        // A pointer commit can rerender the wrapper after positioning stops.
        for (const [i,action] of [[0],[1],[0,'Coastal series'],[1,'Close'],[2]]) {
            await triggers.nth(i).click();
            await panel.locator('[data-panel][data-glass-ready]').waitFor();
            if (i!==2) await focus(panel.locator('input[data-neo-autofocus]'));
            await pausePanelExit(panel);
            if (action) await panel.getByText(action,{exact:true}).click();
            else await page.keyboard.press('Escape');
            await checkPanelFade(page,1,180);
            await page.evaluate(()=>window.closingPanels[0].portal.getAnimations().forEach(a=>a.finish()));
            await page.waitForFunction(()=>!document.querySelector('[data-panel][data-glass-ready]'));
        }
        const link = scene.getByRole('textbox',{name:'Product link'});
        const tags = scene.getByRole('textbox',{name:'Tags'});
        await link.click();
        await focus(link);
        await tags.click();
        await focus(tags);
        await tags.press('Shift+Tab');
        await page.keyboard.press('Tab');
        await focus(tags);
        const face = scene.locator('[data-neo-editor]:has(> input[aria-label=Tags]) + [data-neo-chrome=editor]');
        assert.equal(await face.evaluate(el=>getComputedStyle(el).outlineStyle),'solid');
    }));

test('Liquid Select fades in place and can reopen before dismissal finishes',()=>
    lab('overlays',async (page,scene)=>{
        const trigger = scene.getByRole('combobox',{name:'Location'});
        const list = page.locator('[role=listbox][data-state=open]');
        const face = list.locator('[data-panel][data-glass-ready]');
        const closed = ()=>page.waitForFunction(()=>!document.querySelector('[role=listbox] [data-glass-ready]'));
        await page.getByText('Panel motion',{exact:true}).click();
        await page.locator('#studio-panel-close').fill('420');
        await trigger.click();
        await face.waitFor();
        await pausePanelExit(list);
        await list.getByText('High Point').click();
        await scene.locator('.studio-context').getByText('High Point').waitFor();
        const [sample] = await checkPanelFade(page,1);
        assert.equal(sample.start,1);
        await trigger.click();
        await face.waitFor();
        assert.equal(await face.evaluate(el=>el.closest('[data-portal-content]').inert),false);
        await page.keyboard.press('Escape');
        await closed();
        await page.emulateMedia({reducedMotion:'reduce'});
        await trigger.click();
        await face.waitFor();
        await page.keyboard.press('Escape');
        await closed();
        assert.equal(await trigger.evaluate(el=>document.activeElement===el),true);
    }));

test('Liquid menu branches fade together in place and release their glass after dismissal',()=>
    lab('overlays',async (page,scene)=>{
        const actions = scene.getByRole('button',{name:'Actions'});
        const menus = page.locator('[role=menu][data-state=open]');
        const closed = ()=>page.waitForFunction(()=>!document.querySelector('[role=menu] [data-glass-ready]'));
        await page.getByText('Panel motion',{exact:true}).click();
        await page.locator('#studio-panel-close').fill('420');
        await actions.click();
        await menus.getByText('Jump to').hover();
        await menus.nth(1).locator('[data-glass-ready]').waitFor();
        await pausePanelExit(menus);
        await menus.getByText('Pine Lake').click();
        await scene.locator('.studio-context').getByText('Pine Lake').waitFor();
        const samples = await checkPanelFade(page,2);
        assert.ok(Math.abs(samples[0].alpha-samples[1].alpha)<.01);
        await page.evaluate(()=>window.closingPanels.forEach(({portal})=>portal.getAnimations().forEach(a=>a.finish())));
        await closed();
        await page.emulateMedia({reducedMotion:'reduce'});
        await actions.click();
        await menus.locator('[data-glass-ready]').waitFor();
        await page.keyboard.press('Escape');
        await closed();
        assert.equal(await actions.evaluate(el=>document.activeElement===el),true);
    }));

test('Text fields share the Containers Card while keeping field optics independent',()=>
    lab('editors',async (page,scene)=>{
        const card = scene.locator('[data-slot=card][data-neo-card=Liquid]');
        const face = card.locator(':scope > [data-neo-chrome=card] > neo-material-face[data-glass-ready]');
        const fields = card.locator('[data-slot=card-content] [data-neo-chrome=editor] > neo-material-face[data-glass-ready]');
        const opacity = page.getByRole('slider',{name:'Card background opacity'});
        const tint = lens => lens.evaluate(el=>getComputedStyle(el).getPropertyValue('--glass-tint').trim());
        const mode = name => page.getByRole('button',{name,exact:true}).click();
        await face.waitFor();
        await fields.nth(1).waitFor();
        assert.equal(await card.evaluate(el=>getComputedStyle(el).backdropFilter),'none');
        assert.equal(await face.getAttribute('data-glass-renderer'),wk?'webgl-picture':'native-svg-backdrop');
        assert.deepEqual(await bezel(face),['12px','1']);
        assert.deepEqual(await bezel(fields.first()),['10px','0']);
        assert.equal((await embeddedPaint(fields.first()))[0],'90%');
        assert.equal(await tint(face),'60%');
        assert.equal(await opacity.inputValue(),'60');
        await opacity.fill('42');
        assert.equal(await tint(face),'42%');
        assert.equal(await tint(fields.first()),'35%');
        await mode('Dark');
        assert.equal(await opacity.inputValue(),'68');
        assert.equal(await tint(face),'68%');
        assert.deepEqual(await bezel(face),['12px','0']);
        assert.equal(await tint(fields.last()),'36%');
        assert.deepEqual(await bezel(fields.first()),['4px','0']);
        await scene.getByLabel('Photo title').fill('Moonrise');
        await mode('Light');
        assert.equal(await tint(face),'42%');
        assert.equal(await scene.getByLabel('Photo title').inputValue(),'Moonrise');
        await page.getByRole('link',{name:'Containers',exact:true}).click();
        await scene.locator('.studio-album').waitFor();
        assert.equal(await tint(face),'42%');
    }));

test('Liquid editor focus follows the caret and preserves validation and contrast cues',()=>
    lab('editors',async (page,scene,preset)=>{
        const title = scene.getByLabel('Photo title');
        const caption = scene.getByLabel('Caption',{exact:true});
        await scene.locator('[data-neo-chrome=editor] neo-material-face[data-glass-ready]').nth(1).waitFor();
        const checkFocus = async field=>{
            await page.waitForFunction(()=>{
                const fields = [...document.querySelectorAll('.studio-editors [data-neo-editor]')];
                return fields.every(el=>Number(getComputedStyle(el.nextElementSibling.firstElementChild,'::after').opacity)
                    === (document.activeElement===el ? 1 : 0));
            });
            assert.deepEqual(await field.evaluate(el=>{
                const style = getComputedStyle(el);
                // color-mix() can serialize as either rgb() or color(srgb ...).
                const ctx = document.createElement('canvas').getContext('2d');
                ctx.fillStyle = style.caretColor;
                ctx.fillRect(0,0,1,1);
                return [el===document.activeElement,style.cursor,style.outlineStyle,...ctx.getImageData(0,0,1,1).data];
            }),[true,'text','none',85,102,204,255]);
        };
        await page.getByLabel('Focus color').evaluate(el=>{
            el.value='#5566cc';
            el.dispatchEvent(new Event('input',{bubbles:true}));
        });
        await title.click();
        await checkFocus(title);
        const duration = () => title.evaluate(el=>
            getComputedStyle(el.nextElementSibling.firstElementChild,'::after').transitionDuration);
        assert.equal(await duration(),'0.211s');
        const theme = await page.getByLabel('Theme CSS').inputValue();
        for (const token of ['strength: 60%', 'bloom: 5%', 'tint: 50%', 'rise: 211ms', 'fade: 240ms'])
            assert.ok(theme.includes('--neo-liquid-editor-focus-'+token+';'), token);
        await page.keyboard.press('Tab');
        await checkFocus(caption);
        assert.equal(await duration(),'0.24s');
        const outline = () => title.evaluate(el=>getComputedStyle(el).outlineStyle);
        await title.fill('');
        await scene.getByRole('alert').waitFor();
        assert.equal(await outline(),'solid');
        await title.fill('East Pier');
        await scene.getByRole('alert').waitFor({state:'detached'});
        if (!wk) {
            await page.emulateMedia({forcedColors:'active'});
            await title.focus();
            assert.equal(await outline(),'solid');
            assert.equal(await title.evaluate(el=>getComputedStyle(el.nextElementSibling).display),'none');
            await page.emulateMedia({forcedColors:'none'});
        }
        for (const name of ['Frosted','Sculpted','Classic']) {
            await preset(name);
            await title.focus();
            assert.equal(await outline(),'solid');
            assert.equal(await title.evaluate(el=>getComputedStyle(el).cursor),'text');
        }
    }));

test('Liquid focus presets follow the active palette and distinguish keyboard from pointer focus',()=>
    lab('editors',async(page,scene)=>{
        await page.emulateMedia({reducedMotion:'reduce'});
        const button=name=>page.getByRole('button',{name,exact:true});
        const title=scene.getByLabel('Photo title');
        const caption=scene.getByLabel('Caption',{exact:true});
        const picked=async name=>assert.equal(await button(name).getAttribute('aria-pressed'),'true');
        const cue=field=>field.evaluate(input=>{
            const chrome=input.nextElementSibling;
            const focus=getComputedStyle(chrome.firstElementChild,'::after');
            const cue=getComputedStyle(chrome);
            // Chromium can report a medium width even when outline-style is none.
            return [focus.opacity,focus.outlineWidth,cue.outlineStyle==='none'?'0px':cue.outlineWidth,
                getComputedStyle(input).getPropertyValue('--neo-liquid-editor-focus-line').trim()];
        });
        await picked('Natural');
        await title.click();
        assert.deepEqual(await cue(title),['1','0px','0px','0']);
        await page.keyboard.press('Tab');
        assert.deepEqual(await cue(caption),['1','0px','2px','0']);
        await caption.click();
        assert.deepEqual(await cue(caption),['1','0px','0px','0']);
        await button('Accent').click();
        await page.locator('#studio-editor-focus-strength').fill('74');
        await title.click();
        assert.deepEqual(await cue(title),['1','0px','0px','1']);
        await button('Dark').click();
        await picked('Accent');
        await button('Ring').click();
        await title.click();
        assert.deepEqual(await cue(title),['1','2px','0px','0']);
        await page.keyboard.press('Tab');
        assert.deepEqual(await cue(caption),['1','2px','0px','0']);
        await button('Light').click();
        await picked('Accent');
        await button('Natural').click();
        await button('Accent').click();
        assert.equal(await page.locator('#studio-editor-focus-strength').inputValue(),'74');
        await button('Reset').click();
        await picked('Natural');
        await button('Dark').click();
        await picked('Ring');
        await button('Use light settings').click();
        await picked('Natural');
    }));

test('Liquid focus presets reach Card and portal editors without leaking between profiles',()=>
    lab('containers',async(page,scene)=>{
        await page.emulateMedia({reducedMotion:'reduce'});
        const button=name=>page.getByRole('button',{name,exact:true});
        const go=name=>page.getByRole('link',{name,exact:true}).click();
        const choose=async name=>{
            await button('Controls').click();
            const summary=page.locator('summary').filter({hasText:'Focus style'});
            if (!await summary.evaluate(el=>el.parentElement.open)) await summary.click();
            assert.equal(await button('Natural').getAttribute('aria-pressed'),'true');
            await button(name).click();
        };
        const check=async (field,line,ring)=>{
            await field.click();
            assert.deepEqual(await field.evaluate(input=>{
                const effect=getComputedStyle(input.nextElementSibling.firstElementChild,'::after');
                return [getComputedStyle(input).getPropertyValue('--neo-liquid-editor-focus-line').trim(),
                    effect.outlineWidth,effect.opacity];
            }),[line,ring,'1']);
        };
        await choose('Ring');
        await check(scene.locator('#album-name'),'0','2px');
        await go('Settings');
        await button('Liquid').click();
        await choose('Accent');
        await check(scene.locator('#store-name'),'1','0px');
        await go('Dialogs');
        await button('Dark').click();
        await choose('Ring');
        const field=page.getByRole('dialog').getByLabel('Album name');
        await button('Edit album').click();
        await check(field,'0','2px');
        await page.keyboard.press('Escape');
        await field.waitFor({state:'detached'});
        await go('Sheet & Drawer');
        await choose('Accent');
        await button('Drawer').click();
        await choose('Ring');
        for (const [name,line,ring] of [['Open sheet','1','0px'],['Open drawer','0','2px']]) {
            await button(name).click();
            await check(field,line,ring);
            await page.keyboard.press('Escape');
            await field.waitFor({state:'detached'});
        }
        const css=await page.getByLabel('Theme CSS').inputValue();
        assert.match(css,/:root\.dark \{[^}]*--neo-liquid-sheet-control-editor-focus-line: 1;/);
        assert.match(css,/:root\.dark \{[^}]*--neo-liquid-drawer-control-editor-focus-ring: 1;/);
    }));

test('Liquid focus preview, ring and color overrides stay independent of real focus',()=>
    lab('editors',async (page,scene)=>{
        const title = scene.getByLabel('Photo title');
        const caption = scene.getByLabel('Caption',{exact:true});
        const faces = scene.locator('[data-neo-chrome=editor] neo-material-face[data-glass-ready]');
        await faces.nth(1).waitFor();
        const preview = page.getByLabel('Preview focus');
        const enabled = page.getByLabel('Focus style enabled');
        const color = page.getByLabel('Focus color');
        const css = page.getByLabel('Theme CSS');
        const visible = index => page.waitForFunction(active=>
            [...document.querySelectorAll('.studio-editors neo-material-face')].every((el,i)=>
                Number(getComputedStyle(el,'::after').opacity)===(active===i ? 1 : 0)),index);
        await preview.selectOption('caption');
        await visible(1);
        assert.equal(await caption.evaluate(el=>el.matches(':focus')),false);
        await title.click();
        await visible(0);
        await page.getByLabel('Lower reflection').uncheck();
        assert.ok(await page.getByLabel('Reflection length').isDisabled());
        await page.getByLabel('Focus ring',{exact:true}).check();
        await page.getByLabel('Ring width').press('ArrowRight');
        await visible(1);
        assert.equal(await faces.nth(1).evaluate(el=>getComputedStyle(el,'::after').outlineWidth),'3px');
        await color.evaluate(el=>{
            el.value='#9060ef';
            el.dispatchEvent(new Event('input',{bubbles:true}));
        });
        assert.match(await css.inputValue(),/--neo-liquid-editor-focus: #9060ef;/);
        assert.doesNotMatch(await css.inputValue(),/preview-focus/);
        await enabled.uncheck();
        await title.click();
        await visible(-1);
        assert.match(await css.inputValue(),/--neo-liquid-editor-focus-enabled: 0;/);
        await enabled.check();
        await page.getByRole('button',{name:'Dark',exact:true}).click();
        assert.equal(await color.inputValue(),'#9060ef');
        await page.getByRole('button',{name:'Theme',exact:true}).click();
        assert.match(await css.inputValue(),/:root.dark[^}]*--neo-liquid-editor-focus: initial;/);
        await page.getByRole('button',{name:'Use light value for Focus color'}).click();
        assert.equal(await color.inputValue(),'#9060ef');
        await page.getByRole('button',{name:'Light',exact:true}).click();
        await page.getByRole('button',{name:'Reset',exact:true}).click();
        assert.equal(await page.getByLabel('Focus ring',{exact:true}).isChecked(),false);
        assert.doesNotMatch(await css.inputValue(),/--neo-liquid-editor-focus:/);
        await page.emulateMedia({reducedMotion:'reduce'});
        await title.click();
        await visible(0);
        assert.equal(await faces.first().evaluate(el=>getComputedStyle(el,'::after').transitionDuration),'0s');
    }));

test('Text fields keep native selection, draft and validation while the material changes',()=>
    lab('editors',async (page,scene,preset)=>{
        const title = scene.getByLabel('Photo title');
        const caption = scene.getByLabel('Caption',{exact:true});
        const faces = scene.locator('[data-neo-chrome=editor] neo-material-face[data-glass-ready]');
        await faces.nth(1).waitFor();
        const aligned = () => page.waitForFunction(()=>{
            const fields = [...document.querySelectorAll('.studio-editors [data-neo-editor]')];
            return fields.length === 2 && fields.every(field=>{
                const a = field.getBoundingClientRect(), b = field.nextElementSibling.getBoundingClientRect();
                return ['x','y','width','height'].every(k=>Math.abs(a[k]-b[k])<1);
            });
        });
        await aligned();
        await page.locator('#studio-editor-radius').evaluate(el=>{
            el.value='19';
            el.dispatchEvent(new Event('input',{bubbles:true}));
        });
        await page.waitForFunction(()=>[...document.querySelectorAll('.studio-editors input,.studio-editors neo-material-face')]
            .every(el=>getComputedStyle(el).borderTopLeftRadius==='19px'));
        assert.match(await page.getByLabel('Theme CSS').inputValue(), /--neo-liquid-editor-radius:\s*19px/);
        const mode = page.getByLabel('Field state');
        await mode.selectOption('readonly');
        await scene.locator('textarea[readonly]').waitFor();
        assert.equal(await title.isEditable(),false);
        await mode.selectOption('disabled');
        await scene.locator('input:disabled').waitFor();
        assert.equal(await caption.isEnabled(),false);
        await mode.selectOption('editable');
        await scene.locator('textarea:enabled:not([readonly])').waitFor();
        await title.fill('');
        await scene.getByRole('alert').waitFor();
        assert.equal(await title.getAttribute('aria-invalid'),'true');
        await title.fill('North beach');
        await scene.getByRole('alert').waitFor({state:'detached'});
        await title.press('Tab');
        assert.ok(await caption.evaluate(el=>document.activeElement===el && el.matches(':focus-visible')));
        await caption.fill('A walk by the water');
        await scene.locator('output',{hasText:'19 / 160'}).waitFor();
        const original = await caption.elementHandle();
        await caption.evaluate(el=>el.setSelectionRange(2,6));
        for (const material of ['Frosted','Sculpted','Classic','Liquid']) {
            await preset(material);
            assert.ok(await caption.evaluate((el,node)=>el===node,original));
            assert.deepEqual(await caption.evaluate(el=>[el.value,el.selectionStart,el.selectionEnd]),
                ['A walk by the water',2,6]);
            if (material === 'Classic') {
                assert.equal(await scene.locator('[data-neo-editor],[data-neo-chrome=editor]').count(),0);
            } else await aligned();
        }
        await faces.nth(1).waitFor();
        await page.setViewportSize({width:390,height:844});
        await caption.evaluate(el=>el.style.height='143px');
        await aligned();
        // Composition stays on the same native textarea. Only the committed
        // value reaches the live counter.
        await caption.evaluate(el=>{
            el.focus();
            el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
            el.value='海';
            el.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));
        });
        assert.equal(await scene.locator('output').textContent(),'19 / 160');
        await caption.evaluate(el=>{
            el.value='海岸';
            el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}));
            el.blur();
        });
        await scene.locator('output',{hasText:'2 / 160'}).waitFor();
        await title.fill('');
        await scene.getByRole('alert').waitFor();
        assert.equal(await caption.inputValue(),'海岸');
    }));

test('Liquid Card isolates parent, treatment and palette edits without replacing its controls',()=>
    lab('containers',async (page,scene,preset)=>{
        const button = name=>page.getByRole('button',{name,exact:true});
        const title = scene.getByLabel('Album name');
        const face = scene.locator('[data-neo-chrome=card] > neo-material-face[data-glass-ready]');
        const group = scene.locator('[data-neo-selection=segments][data-selection-ready]');
        const theme = page.getByLabel('Theme CSS');
        const tint = async value=>page.locator('#studio-tint').evaluate((el,value)=>{
            el.value=value;
            el.dispatchEvent(new Event('input',{bubbles:true}));
        },value);
        await face.waitFor();
        await group.waitFor();
        assert.equal(await button('Full Liquid').getAttribute('aria-pressed'),'true');
        assert.deepEqual(await bezel(face),['12px','1']);
        const child = group.locator(':scope > neo-material-face');
        const contrast = lens => lens.evaluate(el=>getComputedStyle(el).getPropertyValue('--neo-liquid-tint-contrast').trim());
        assert.deepEqual(await bezel(child),['10px','0']);
        assert.equal(await contrast(face),'80%');
        assert.equal(await contrast(child),'15%');
        assert.equal(await scene.getByRole('button',{name:'Save changes'}).evaluate(el=>getComputedStyle(el).borderRadius),'22px');
        const initial = await theme.inputValue();
        for (const token of ['light-intensity: 0.89','light-bevel: 6px','shadow-offset: 22px',
            'shadow-depth: 12px','shadow-intensity: 0.3'])
            assert.ok(initial.includes('--neo-liquid-card-'+token+';'), token);
        await button('Dark').click();
        assert.deepEqual(await bezel(face),['12px','0']);
        assert.equal(await button('Subtle glass').getAttribute('aria-pressed'),'true');
        assert.deepEqual(await bezel(child),['4px','0']);
        assert.equal(await contrast(child),'75%');
        assert.match(initial,/:root:not\(\.dark\) \[data-neo-card=Liquid\] \{[^}]*--neo-liquid-tint: 35%;/);
        assert.match(initial,/:root\.dark \[data-neo-card=Liquid\] \{[^}]*--neo-liquid-tint: 36%;[^}]*--neo-liquid-frost: 2px;[^}]*--neo-liquid-rim: 16%;/);
        await button('Recessed').click();
        await button('Light').click();
        assert.equal(await button('Full Liquid').getAttribute('aria-pressed'),'true');
        assert.deepEqual(await bezel(child),['10px','0']);
        await button('Dark').click();
        assert.equal(await button('Recessed').getAttribute('aria-pressed'),'true');
        await button('Subtle glass').click();
        await button('Light').click();
        await title.fill('After the rain');
        const original = await title.elementHandle();
        await page.locator('#studio-rim-reach').fill('56');
        await page.locator('#studio-rim-bottom-reduction').fill('34');
        await page.locator('#studio-adaptive-rim').check();
        await page.locator('#studio-rim-chroma').fill('125');
        await scene.locator('[data-neo-chrome=card] > neo-material-face[data-chroma]').waitFor();
        await tint(84);
        await button('Controls').click();
        const neutral = button('Revert');
        const primary = button('Save changes');
        const fill = control=>control.locator('.neo-glass-surface').evaluate(el=>getComputedStyle(el).color);
        assert.deepEqual(await embeddedPaint(neutral),fullButton);
        // Neutral fill adjusts the tint while the card's child lens stays active.
        const lens = neutral.locator('neo-material-face[data-glass-mode=enhanced]');
        const optics = () => lens.evaluate(el => {
            const style = getComputedStyle(el);
            return [el.dataset.glassRenderer, ...['bend','frost'].map(key =>
                style.getPropertyValue('--neo-liquid-'+key).trim())];
        });
        const expected = [wk ? 'webgl-picture' : 'native-svg-backdrop', '200%', '4px'];
        assert.deepEqual(await optics(),expected);
        const initialNeutral = await fill(neutral);
        const initialPrimary = await fill(primary);
        await page.locator('#studio-button-ink').fill('32');
        assert.notEqual(await fill(neutral),initialNeutral);
        assert.deepEqual(await optics(),expected);
        assert.equal(await fill(primary),initialPrimary);
        await page.locator('#studio-tint-contrast').fill('26');
        assert.equal(await contrast(child),'26%');
        assert.equal(await contrast(face),'80%');
        await button('Reset').click();
        assert.equal(await contrast(child),'15%');
        assert.equal(await fill(neutral),initialNeutral);
        assert.match(await theme.inputValue(),/--neo-liquid-button-ink: 0%;/);
        assert.match(await theme.inputValue(),/--neo-liquid-button-tint-contrast: 90%;/);
        assert.match(await theme.inputValue(),/--neo-liquid-button-shade: 10%;/);
        await button('Subtle glass').click();
        assert.equal(await contrast(child),'75%');
        assert.equal(await page.locator('#studio-rim-reach').inputValue(),'80');
        assert.ok(await page.locator('#studio-adaptive-rim').isChecked());
        assert.equal(await page.locator('#studio-rim-chroma').inputValue(),'100');
        assert.match(await theme.inputValue(),/--neo-liquid-card-rim-chroma: 125%;/);
        assert.match(await theme.inputValue(),/--neo-liquid-card-rim-reach: 56deg;/);
        assert.equal(await page.locator('#studio-rim-bottom-reduction').inputValue(),'20');
        assert.match(await theme.inputValue(),/--neo-liquid-card-rim-bottom-reduction: 34%;/);
        await tint(17);
        await button('Dark').click();
        await tint(44);
        await button('Light').click();
        await button('Full Liquid').click();
        assert.equal(await page.locator('#studio-tint').inputValue(),'35');
        assert.equal(await page.locator('#studio-tint-contrast').inputValue(),'15');
        assert.equal(await page.locator('#studio-rim-reach').inputValue(),'90');
        assert.equal(await page.locator('#studio-rim-width').inputValue(),'10');
        assert.equal(await page.locator('#studio-zoom').inputValue(),'150');
        assert.equal(await page.locator('#studio-bend').inputValue(),'200');
        await button('Subtle glass').click();
        assert.equal(await page.locator('#studio-tint').inputValue(),'17');
        assert.match(await theme.inputValue(),/--neo-liquid-card-tint: 84%;/);
        assert.match(await theme.inputValue(),/:root \[data-neo-card=Liquid\] \{[^}]*--neo-liquid-tint: 17%;/);
        assert.match(await theme.inputValue(),/:root.dark \[data-neo-card=Liquid\] \{[^}]*--neo-liquid-tint: 44%;/);
        for (const treatment of ['Translucent','Recessed']) {
            await button(treatment).click();
            await page.waitForFunction(()=>document.querySelectorAll('[data-slot=card-content] neo-material-face[data-glass-mode=frost]').length===4);
            assert.equal(await face.getAttribute('data-glass-mode'),'enhanced');
            assert.equal(await scene.locator('[data-slot=card-content] .neo-glass-surface').first()
                .evaluate(el=>getComputedStyle(el).backdropFilter),'none');
            assert.equal(await original.evaluate(el=>el.isConnected),true);
        }
        await drag(page,group,.5,.86);
        await scene.locator('[role=radio][aria-checked=true]',{hasText:'Anyone'}).waitFor();
        await button('Save changes').click();
        await scene.getByText('Saved',{exact:true}).waitFor();
        await title.fill('A different title');
        await scene.getByText('12 photos',{exact:true}).waitFor();
        await button('Revert').click();
        await page.waitForFunction(()=>document.querySelector('#album-name').value==='After the rain');
        await button('Reset').click();
        await button('Card').click();
        assert.equal(await page.locator('#studio-tint').inputValue(),'84');
        await page.setViewportSize({width:375,height:812});
        // The previous frame's SVG map can still have desktop dimensions
        // until the resize observer has refitted it.
        await page.waitForFunction(()=>{
            const scene = document.querySelector('.studio-scene');
            const bounds = scene.getBoundingClientRect();
            const card = scene.querySelector('[data-slot=card]').getBoundingClientRect();
            return card.left>=bounds.left && card.right<=bounds.right && card.top>=bounds.top && card.bottom<=bounds.bottom
                && document.documentElement.scrollWidth<=innerWidth;
        });
        await preset('Classic');
        assert.equal(await scene.locator('[data-neo-card],[data-neo-chrome=card]').count(),0);
        assert.equal(await title.inputValue(),'After the rain');
    }));

test('WebGL child lenses sample the Card fill and release their canvases independently',()=>
    lab('containers',async (page,scene)=>{
        const button = name=>page.getByRole('button',{name,exact:true});
        const forceWebGL = async ()=>{
            await page.locator('#studio-renderer').evaluate(el=>{
                el.value='1';
                el.dispatchEvent(new Event('change',{bubbles:true}));
            });
        };
        await forceWebGL();
        const parent = scene.locator('[data-neo-chrome=card] canvas.neo-glass-webgl');
        await parent.waitFor();
        await button('Controls').click();
        // Inspect the card beneath the child tint.
        await page.locator('#studio-adaptive-rim').uncheck();
        await page.locator('#studio-tint-contrast').fill('0');
        await forceWebGL();
        await scene.locator('[data-slot=card-content] canvas.neo-glass-webgl').nth(3).waitFor();
        const canvas = await parent.elementHandle();
        await button('Card').click();
        await page.locator('#studio-tint').evaluate(el=>{
            el.value='100';
            el.dispatchEvent(new Event('input',{bubbles:true}));
        });
        // The center of the child canvas must be white even above dark artwork.
        await page.waitForFunction(()=>{
            const c = document.querySelector('[data-neo-chrome=editor] canvas.neo-glass-webgl');
            return c && c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data.every(n=>n>=250);
        });
        const before = await canvas.evaluate(el=>[el.dataset.textureUploads,el.dataset.draws]);
        await button('Translucent').click();
        await page.waitForFunction(()=>document.querySelectorAll('canvas.neo-glass-webgl').length===1);
        await button('Recessed').click();
        await button('Full Liquid').click();
        await scene.locator('[data-slot=card-content] canvas.neo-glass-webgl').nth(3).waitFor();
        assert.ok(await canvas.evaluate(el=>el.isConnected));
        assert.deepEqual(await canvas.evaluate(el=>[el.dataset.textureUploads,el.dataset.draws]),before);
    }));

async function pictureRenderer(page) {
    await page.locator('#studio-renderer').evaluate(el=>{
        el.value='1';
        el.dispatchEvent(new Event('change',{bubbles:true}));
    });
}

test('Notification optics inherit light settings and export a scoped Card profile',()=>
    lab('notifications',async (page,scene)=>{
        const face=scene.locator('.neo-notification neo-material-face[data-glass-mode=enhanced]');
        await face.waitFor();
        assert.deepEqual(await bezel(face),['16px','0']);
        await page.getByRole('button',{name:'Optics grid'}).click();
        await scene.locator('.neo-notification button').click();
        await scene.locator('#studio-notice-detail').waitFor();
        const width=page.locator('#studio-rim-width');
        await width.fill('20');
        await page.getByRole('button',{name:'Dark',exact:true}).click();
        await page.locator('.neo-studio.dark').waitFor();
        assert.deepEqual(await bezel(face),['20px','0']);
        await width.fill('24');
        await page.getByRole('button',{name:'Light',exact:true}).click();
        await page.locator('.neo-studio.dark').waitFor({state:'detached'});
        assert.deepEqual(await bezel(face),['20px','0']);
        const css=await page.getByLabel('Theme CSS').inputValue();
        assert.match(css,/:root \.neo-notification \{[^}]*--neo-liquid-card-rim-width: 20px/);
        assert.match(css,/:root\.dark \.neo-notification \{[^}]*--neo-liquid-card-rim-width: 24px/);
    }));

// Compare the actual displacement image, independently of spring position and scale.
async function liftedMap(page,control,source) {
    let map;
    await control.scrollIntoViewIfNeeded();
    await drag(page,control,.7,.45,async()=>{
        const lens=source.locator('[style*="neo-selection-"]').first();
        await lens.waitFor();
        map=await lens.evaluate(el=>{
            const id=el.style.filter.match(/neo-selection-\d+/)[0];
            return document.getElementById(id).querySelector('feImage').getAttribute('href');
        });
        assert.ok(map);
    });
    await source.locator('[style*="neo-selection-"]').first().waitFor({state:'detached'});
    return map;
}

test('Lifted navigation zoom and width refit the lens without replacing the resting texture',()=>
    lab('selection',async (page,scene)=>{
        await pictureRenderer(page);
        const nav=scene.locator('.studio-nav');
        const face=nav.locator('neo-material-face[data-glass-renderer=webgl-picture]');
        // Either bar can be first to upload the shared image.
        const canvases=scene.locator('canvas[data-texture-uploads]');
        await canvases.nth(1).waitFor();
        const original=await face.locator('canvas').first().elementHandle();
        const uploads=()=>canvases.evaluateAll(nodes=>nodes.reduce((sum,c)=>sum+Number(c.dataset.textureUploads),0));
        assert.equal(await uploads(),1);
        await page.getByText('Lifted glass',{exact:true}).click();
        const read=()=>liftedMap(page,nav,nav.locator('neo-material-face'));
        const before=await read();
        await page.locator('#studio-lift-zoom').fill('143');
        const after=await read();
        assert.ok(before!==after);
        await page.locator('#studio-lift-rim-width').fill('4');
        assert.ok(after!==await read());
        assert.equal(await face.evaluate(el=>getComputedStyle(el).getPropertyValue('--neo-liquid-zoom').trim()),'110%');
        assert.ok(await original.evaluate(c=>c.isConnected));
        assert.equal(await uploads(),1);
    }));

test('Thumb optics refit the switch track on the next drag',()=>
    lab('fields',async(page,scene)=>{
        const toggle=scene.getByRole('switch');
        await scene.locator('neo-field-face[data-ready]').first().waitFor();
        const read=()=>liftedMap(page,toggle,scene);
        const before=await read();
        await page.locator('#studio-thumb-zoom').fill('145');
        const after=await read();
        assert.ok(before!==after);
        await page.locator('#studio-thumb-rim-width').fill('4');
        assert.ok(after!==await read());
    }));

test('Elastic press optics redraw on press and release and sleep through the hold',()=>
    lab('buttons',async(page,scene)=>{
        await pictureRenderer(page);
        const button=scene.locator('.studio-play');
        const canvas=button.locator('canvas[data-draws]');
        await canvas.waitFor();
        await page.getByText('Lifted glass',{exact:true}).click();
        await page.locator('#studio-press-lens').check();
        await page.locator('#studio-lift-zoom').fill('146');
        await button.hover();
        const draws=async()=>Number(await canvas.getAttribute('data-draws'));
        const redraw=async old=>page.waitForFunction(n=>Number(document.querySelector('.studio-play canvas').dataset.draws)>n,old);
        const pixels=()=>canvas.evaluate(el=>el.toDataURL());
        const resting=await pixels();
        const uploads=await canvas.getAttribute('data-texture-uploads');
        const initial=await draws();
        await page.mouse.down();
        await redraw(initial);
        const held=await draws();
        assert.ok(await pixels()!==resting);
        await page.waitForTimeout(280);
        assert.equal(await draws(),held);
        await page.mouse.up();
        await redraw(held);
        assert.ok(await pixels()===resting, "The same image crop should return on release");
        assert.equal(await canvas.getAttribute('data-texture-uploads'),uploads);
    }));

const treatment = (page,name)=>page.getByRole('group',{name:'Neutral buttons'})
    .getByRole('button',{name,exact:true});
const mutedButton = ['90%','32%','35%'];
const clearButton = ['0%','0%','35%'];

test('Neutral treatments apply to a group or individual Liquid button and leave selection and dark mode alone',()=>
    lab('buttons',async (page,scene)=>{
        const play=scene.locator('.studio-play');
        const favorite=scene.locator('.studio-favorite');
        const shade=()=>play.evaluate(el=>getComputedStyle(el).getPropertyValue('--button-neutral-shade').trim());
        assert.deepEqual(await embeddedPaint(play),fullButton);
        assert.equal(await shade(),'10%');
        await treatment(page,'Muted').click();
        assert.deepEqual(await embeddedPaint(play),mutedButton);
        assert.equal(await shade(),'0%');
        assert.match(await page.getByLabel('Theme CSS').inputValue(),/neo-glass-muted/);
        await play.evaluate(el=>el.classList.add('neo-glass-clear'));
        assert.deepEqual(await embeddedPaint(play),clearButton);
        await play.evaluate(el=>el.classList.replace('neo-glass-clear','neo-glass-adaptive'));
        assert.deepEqual(await embeddedPaint(play),fullButton);
        await favorite.click();
        await scene.locator('.studio-favorite[aria-pressed=true]').waitFor();
        await treatment(page,'Clear').click();
        assert.equal((await embeddedPaint(favorite))[2],'70%');
        await play.evaluate(el=>el.classList.remove('neo-glass-adaptive'));
        assert.deepEqual(await embeddedPaint(play),clearButton);
        await page.getByRole('button',{name:'Dark',exact:true}).click();
        assert.equal(await treatment(page,'Clear').count(),0);
        const dark=await embeddedPaint(play);
        await play.evaluate(el=>el.classList.add('neo-glass-muted'));
        assert.deepEqual(await embeddedPaint(play),dark);
    }));

test('Resting fields shade the dimmed dialog while retaining the color of its launcher',()=>
    lab('dialogs',async page=>{
        const button=name=>page.getByRole('button',{name,exact:true});
        await button('White').click();
        await button('Edit album').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
        await button('Edit album').click();
        const dialog=page.getByRole('dialog');
        const field=dialog.locator('[data-neo-chrome=editor] > neo-material-face[data-glass-ready]');
        await field.waitFor();
        await dialog.focus();
        await page.mouse.move(0,0);
        await dialog.evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished)));
        const fieldShade=()=>field.evaluate(el=>getComputedStyle(el).getPropertyValue('--field-shade').trim());
        const uniform=()=>field.evaluate(el=>getComputedStyle(el).getPropertyValue('--uniform-control-shade').trim());
        assert.equal(await fieldShade(),'8%');
        assert.equal(await uniform(),'1');
        const rect=await field.boundingBox();
        const box=await dialog.boundingBox();
        const panel=await facePixel(page,dialog,Math.round(rect.x-box.x)+240,Math.round(rect.y-box.y)-10);
        const rest=await facePixel(page,field,240);
        assert.ok(rest[1]<panel[1] && rest[1]>=panel[1]-20,JSON.stringify({rest,panel}));
        // The live SVG backdrop sees the actual teal launcher. Picture lenses sample artwork only.
        if (await field.getAttribute('data-glass-renderer')==='native-svg-backdrop') {
            const patch=await facePixel(page,field,9);
            assert.ok(patch[1]-patch[0]>4,JSON.stringify(patch));
        }
        await dialog.locator('#dialog-name').click();
        await field.evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished)));
        assert.equal(await fieldShade(),'6%');
        assert.equal(await uniform(),'0');
        const focus=await facePixel(page,field,240);
        assert.ok(focus[1]>rest[1]+5,JSON.stringify({rest,focus}));
        await page.keyboard.press('Tab');
        assert.equal(await fieldShade(),'8%');
        assert.equal(await uniform(),'1');
        const limit=()=>dialog.locator('button:focus-visible').evaluate(el=>
            getComputedStyle(el).getPropertyValue('--focus-shade-limit').trim());
        assert.equal(await limit(),'10%');
        await button('Save changes').click();
        await dialog.waitFor({state:'detached'});
    },page=>page.setViewportSize({width:433,height:830})));

test('Mist keeps its hue and responds to both resting shade controls inside dialogs',()=>
    lab('dialogs',async page=>{
        const button=name=>page.getByRole('button',{name,exact:true});
        await button('Mist').click();
        await button('Edit album').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
        await button('Edit album').click();
        const dialog=page.getByRole('dialog');
        const field=dialog.locator('[data-neo-chrome=editor] > neo-material-face[data-glass-ready]');
        const action=button('Discard').locator('neo-material-face[data-glass-ready]');
        await field.waitFor();
        await dialog.focus();
        await page.mouse.move(0,0);
        const sample=async()=>{
            await dialog.evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished)));
            return [await facePixel(page,field,240),await facePixel(page,action)];
        };
        const shaded=await sample();
        await dialog.evaluate(el=>{
            el.style.setProperty('--neo-liquid-field-shade','0%');
            el.style.setProperty('--neo-liquid-button-shade','0%');
        });
        const clear=await sample();
        for (const [i,rgb] of shaded.entries()) {
            assert.ok(rgb[2]>rgb[0],JSON.stringify(rgb));
            assert.ok(clear[i][1]>rgb[1]+5,JSON.stringify({shaded,clear}));
        }
        await button('Save changes').click();
        await dialog.waitFor({state:'detached'});
    },page=>page.setViewportSize({width:433,height:830})));

test('Neutral treatments default to Adaptive in light dialogs and can be reset independently of launchers',()=>
    lab('dialogs',async page=>{
        await page.emulateMedia({reducedMotion:'reduce'});
        const button=name=>page.getByRole('button',{name,exact:true});
        const dialog=page.getByRole('dialog');
        await button('White').click();
        await button('Controls').click();
        assert.equal(await treatment(page,'Adaptive').getAttribute('aria-pressed'),'true');
        const theme=await page.getByLabel('Theme CSS').inputValue();
        assert.match(theme,/--neo-liquid-dialog-control-button-ink: 0%;/);
        assert.match(theme,/--neo-liquid-dialog-control-button-shade: 14%;/);
        assert.match(theme,/--neo-liquid-dialog-control-field-shade: 8%;/);
        const checkDefaults=async()=>{
            assert.equal(await page.locator('#studio-field-shade').inputValue(),'8');
            assert.equal(await page.locator('#studio-button-shade').inputValue(),'14');
        };
        await checkDefaults();
        for (const [name,paint] of [['Muted',mutedButton],['Clear',clearButton],['Adaptive',fullButton]]) {
            await treatment(page,name).click();
            if (name==='Adaptive') await checkDefaults();
            assert.deepEqual(await embeddedPaint(button('Details')),fullButton);
            await button('Edit album').click();
            await dialog.locator('[data-dialog][data-glass-ready]').waitFor();
            assert.deepEqual(await embeddedPaint(button('Discard')),paint);
            assert.deepEqual(await embeddedPaint(button('Who can see this?')),paint);
            assert.equal((await embeddedPaint(button('Save changes')))[2],'70%');
            if (name==='Adaptive') {
                // Exercise the library default without the Lab's portal overrides.
                await dialog.evaluate(el=>{
                    for (const key of ['ink','tint-contrast','shade']) el.style.removeProperty('--neo-liquid-button-'+key);
                    el.style.removeProperty('--neo-liquid-field-shade');
                });
                assert.equal(await dialog.evaluate(el=>getComputedStyle(el).getPropertyValue('--neo-liquid-field-shade').trim()),'8%');
                assert.deepEqual(await embeddedPaint(button('Discard')),fullButton);
                assert.equal(await button('Discard').evaluate(el=>getComputedStyle(el).getPropertyValue('--button-neutral-shade').trim()),'14%');
            }
            await button('Discard').click();
            await page.getByRole('alertdialog').locator('[data-dialog][data-glass-ready]').waitFor();
            assert.deepEqual(await embeddedPaint(button('Keep editing')),paint);
            assert.equal(await button('Keep editing').evaluate(el=>getComputedStyle(el).getPropertyValue('--button-neutral-shade').trim()),
                name==='Adaptive'?'14%':'0%');
            assert.equal((await embeddedPaint(button('Discard changes')))[2],'94%');
            await button('Discard changes').press('Enter');
            await dialog.waitFor({state:'detached'});
        }
        await page.locator('#studio-button-ink').fill('17');
        assert.equal(await page.getByText(/Custom mix/).count(),1);
        await page.locator('#studio-field-shade').fill('3');
        await button('Reset').click();
        await checkDefaults();
        assert.equal(await treatment(page,'Adaptive').getAttribute('aria-pressed'),'true');
        await treatment(page,'Clear').click();
        await button('Dark').click();
        await button('Edit album').click();
        await dialog.locator('[data-dialog][data-glass-ready]').waitFor();
        assert.deepEqual(await embeddedPaint(button('Discard')),subtleButton);
        await page.keyboard.press('Escape');
        await dialog.waitFor({state:'detached'});
    },page=>page.emulateMedia({colorScheme:'dark'})));

test('Neutral treatments keep Sheet and Drawer actions independent',()=>
    lab('sheets',async page=>{
        await page.emulateMedia({reducedMotion:'reduce'});
        const button=name=>page.getByRole('button',{name,exact:true});
        await button('Controls').click();
        assert.equal(await treatment(page,'Adaptive').getAttribute('aria-pressed'),'true');
        const open = async (name,paint,shade='14%')=>{
            await button(name).click();
            const face=page.getByRole('dialog').locator('[data-dialog][data-glass-ready]');
            await face.waitFor();
            assert.equal(await face.evaluate(el=>getComputedStyle(el).getPropertyValue('--glass-tint').trim()),'70%',name);
            assert.equal(await face.evaluate(el=>getComputedStyle(el).getPropertyValue('--neo-liquid-field-shade').trim()),
                paint===subtleButton?'6%':'8%',name);
            assert.deepEqual(await embeddedPaint(button('Cancel')),paint);
            assert.equal(await button('Cancel').evaluate(el=>getComputedStyle(el).getPropertyValue('--button-neutral-shade').trim()),
                shade,name);
            await button('Cancel').click();
            await page.getByRole('dialog').waitFor({state:'detached'});
        };
        await open('Open sheet',fullButton);
        await treatment(page,'Clear').click();
        await button('Drawer').click();
        assert.equal(await treatment(page,'Adaptive').getAttribute('aria-pressed'),'true');
        await open('Open drawer',fullButton);
        await open('Open sheet',clearButton,'0%');
        await button('Dark').click();
        await open('Open sheet',subtleButton,'10%');
        await open('Open drawer',subtleButton,'10%');
    }));

test('Liquid launchers and portal actions use the same press highlight with a stale inherited default',()=>
    lab('dialogs',async (page,scene)=>{
        await page.emulateMedia({reducedMotion:'reduce'});
        // Simulate a cached material.css from before the light press default changed.
        await page.addStyleTag({content:'.neo-studio[data-palette=light] { --neo-liquid-press-intensity:72% }'});
        const button=name=>page.getByRole('button',{name,exact:true});
        const check=async (root,expected)=>{
            const faces=root.locator('button[data-neo-material=Liquid] > neo-material-face');
            await faces.first().waitFor();
            const actual=await faces.evaluateAll(els=>els.map(el=>
                getComputedStyle(el).getPropertyValue('--neo-liquid-press-intensity').trim()));
            assert.ok(actual.length && actual.every(x=>x===expected),JSON.stringify(actual));
        };
        const open=async (name,role='dialog')=>{
            await button(name).click();
            const modal=page.getByRole(role);
            await modal.locator('[data-dialog][data-glass-ready]').waitFor();
            return modal;
        };
        await check(scene,'40%');
        await button('Controls').click();
        await page.locator('summary').filter({hasText:'Press & stretch'}).click();
        const highlight=page.locator('#studio-press-intensity');
        assert.equal(await highlight.inputValue(),'40');
        await highlight.fill('25');
        await check(scene,'40%');
        const dialog=await open('Edit album');
        await check(dialog,'25%');
        const alert=await open('Discard','alertdialog');
        await check(alert,'25%');
        await button('Discard changes').press('Enter');
        await dialog.waitFor({state:'detached'});
        await button('Dark').click();
        await check(scene,'30%');
        await check(await open('Edit album'),'30%');
        await page.keyboard.press('Escape');
        await dialog.waitFor({state:'detached'});
        await button('Light').click();
        await page.getByRole('link',{name:'Sheet & Drawer'}).click();
        await button('Open drawer').waitFor();
        await check(scene,'40%');
        for (const name of ['Open sheet','Open drawer']) {
            await check(await open(name),'40%');
            await button('Cancel').click();
            await dialog.waitFor({state:'detached'});
        }
    }));

test('Light Liquid controls ignore the outer dark theme and keep a keyboard focus indicator',()=>
    lab('dialogs',async (page,scene)=>{
        const button = name=>page.getByRole('button',{name,exact:true});
        const face = name=>button(name).locator('neo-material-face[data-glass-ready]');
        const paint = name=>face(name).evaluate(el=>getComputedStyle(el.querySelector('.neo-glass-surface')).color);
        await page.locator('html.dark .neo-studio[data-palette=light]').waitFor();
        await button('Mist').click();
        for (const name of ['Details','More']) assert.deepEqual(await embeddedPaint(face(name)),fullButton);
        const neutral = await paint('Details');
        assert.equal(await paint('More'),neutral);
        await page.getByRole('link',{name:'Sheet & Drawer'}).click();
        const drawer = button('Open drawer');
        assert.deepEqual(await embeddedPaint(face('Open drawer')),fullButton);
        assert.equal(await paint('Open drawer'),neutral);
        const border = () => drawer.evaluate(el=>getComputedStyle(el).borderTopColor);
        assert.equal(await border(),'rgba(0, 0, 0, 0)');
        await button('Open sheet').focus();
        await page.keyboard.press('Tab');
        assert.ok(await drawer.evaluate(el=>el.matches(':focus-visible') && getComputedStyle(el).outlineStyle==='solid'));
        await button('Dark').click();
        assert.deepEqual(await embeddedPaint(face('Open drawer')),subtleButton);
        await button('Light').click();
        assert.equal(await paint('Open drawer'),neutral);
        await page.emulateMedia({contrast:'more'});
        assert.notEqual(await border(),'rgba(0, 0, 0, 0)');
        await page.emulateMedia({contrast:'no-preference'});
    },page=>page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'})));

test('Dark dialog controls separate neutral fills, field focus and semantic actions',()=>
    lab('dialogs',async page=>{
        await page.emulateMedia({reducedMotion:'reduce'});
        const button = name=>page.getByRole('button',{name,exact:true});
        const slider = key=>page.locator('#studio-'+key);
        const values = ()=>Promise.all(['button-white','editor-white','editor-focus-white','rim'].map(key=>slider(key).inputValue()));
        const face = name=>button(name).locator('neo-material-face[data-glass-ready]');
        const field = page.locator('[role=dialog] [data-neo-chrome=editor] > neo-material-face[data-glass-ready]');
        const finish = control=>control.evaluate(el=>{
            const css=getComputedStyle(el);
            return [css.getPropertyValue('--glass-rim').trim(),getComputedStyle(el.querySelector('.neo-glass-surface')).color];
        });
        const focusColor = ()=>field.evaluate(el=>getComputedStyle(el,'::after').backgroundColor);
        const close = async ()=>{
            await page.keyboard.press('Escape');
            await page.getByRole('dialog').waitFor({state:'detached'});
        };
        await button('Controls').click();
        assert.deepEqual(await values(),['0','0','0','35']);
        for (const name of ['Details','More']) assert.deepEqual(await embeddedPaint(face(name)),fullButton);
        await button('Dark').click();
        assert.deepEqual(await values(),['32','18','8','22']);
        await page.locator('summary').filter({hasText:'Focus style'}).click();
        assert.deepEqual(await embeddedPaint(face('More')),subtleButton);
        const launcher=await finish(face('Details'));
        assert.equal(launcher[0],'16%');
        await button('Edit album').click();
        const neutral=await finish(face('Discard'));
        const primary=await finish(face('Save changes'));
        const editor=await finish(field);
        const focused=await focusColor();
        assert.equal(neutral[0],'22%');
        assert.notEqual(neutral[1],editor[1]);
        assert.notEqual(editor[1],launcher[1]);
        await button('Discard').click();
        assert.deepEqual(await finish(face('Keep editing')),neutral);
        const destructive=await finish(face('Discard changes'));
        await button('Discard changes').click();
        await page.getByRole('dialog').waitFor({state:'detached'});

        await slider('button-white').fill('14');
        await slider('editor-focus-white').fill('0');
        const css=await page.getByLabel('Theme CSS').inputValue();
        assert.match(css,/:root.dark \{[^}]*--neo-liquid-dialog-control-button-white: 14%;/);
        assert.match(css,/:root.dark \{[^}]*--neo-liquid-dialog-control-editor-focus-white: 0%;/);
        await button('Edit album').click();
        const adjusted=await finish(face('Discard'));
        assert.notEqual(adjusted[1],neutral[1]);
        assert.deepEqual(await finish(face('Save changes')),primary);
        assert.deepEqual(await finish(field),editor);
        assert.notEqual(await focusColor(),focused);
        await button('Discard').click();
        assert.deepEqual(await finish(face('Keep editing')),adjusted);
        assert.deepEqual(await finish(face('Discard changes')),destructive);
        await button('Keep editing').click();
        await page.getByRole('alertdialog').waitFor({state:'detached'});
        await close();
        assert.deepEqual(await finish(face('Details')),launcher);
        await button('Use light settings').click();
        assert.deepEqual(await values(),['0','0','0','35']);
        await button('Reset').click();
        assert.deepEqual(await values(),['32','18','8','22']);
    }));

test('Dialog and AlertDialog play the NeoUI zoom and fade through dismissal',()=>
    lab('dialogs',async (page,scene,preset)=>{
        const button=name=>page.getByRole('button',{name,exact:true});
        // Hold real CSS animations so the test can inspect even a slow first render.
        await page.addStyleTag({content:'.neo-dialog-motion[data-state] { animation-play-state:paused!important }'});
        const check=async(role,state,scale)=>{
            const modal=page.locator('[role='+role+'][data-state='+state+']');
            await modal.waitFor({state:'attached'});
            const closed=state==='closed';
            const result=await modal.evaluate(panel=>{
                const closed=panel.dataset.state==='closed';
                return [panel,panel.previousElementSibling].map(el=>{
                    const a=el.getAnimations().find(a=>a.animationName===(closed?'exit':'enter'));
                    const duration=a.effect.getTiming().duration;
                    a.currentTime=closed ? duration : 0;
                    const style=getComputedStyle(el);
                    const scale=style.transform==='none' ? 1 : new DOMMatrix(style.transform).a;
                    const frame=[el.inert,duration,Number(style.opacity),scale];
                    a.finish();
                    return frame;
                });
            });
            assert.deepEqual(result,[[closed,300,0,scale],[closed,200,0,1]]);
            if(closed) await modal.waitFor({state:'detached'});
        };
        for(const material of ['Liquid','Classic']){
            await preset(material);
            await button('Edit album').click();
            await check('dialog','open',.75);
            await button('Discard').click();
            await check('alertdialog','open',.9);
            await button('Keep editing').click();
            await check('alertdialog','closed',.95);
            assert.equal(await button('Discard').evaluate(el=>el===document.activeElement),true,material+' focus');
            await page.keyboard.press('Escape');
            await check('dialog','closed',.95);
        }
    }));

test('Discarding a nested alert closes both panels and scrims in the same render',()=>
    lab('dialogs',async page=>{
        const button=name=>page.getByRole('button',{name,exact:true});
        await button('Edit album').click();
        await button('Discard').click();
        await button('Discard changes').waitFor();
        // A serial dismissal cannot pass this check. Neither exit can finish
        // until both have started and we have sampled their midpoints.
        await page.addStyleTag({content:'.neo-dialog-motion[data-state=closed] {animation-play-state:paused!important}'});
        await button('Discard changes').click();
        await page.locator('[role=dialog][data-state=closed]').waitFor({state:'attached'});
        const result=await page.locator('[aria-modal=true]').evaluateAll(panels=>panels.flatMap(panel=>
            [panel,panel.previousElementSibling].map(el=>{
                const exit=el.getAnimations().find(a=>a.animationName==='exit');
                if (!exit) return [el.dataset.state,el.inert,false];
                exit.currentTime=exit.effect.getTiming().duration/2;
                const opacity=Number(getComputedStyle(el).opacity);
                return [el.dataset.state,el.inert,opacity>0 && opacity<1];
            })));
        assert.deepEqual(result,Array(4).fill(['closed',true,true]));
        // Simulate a shorter parent duration. Its portal owns the child's
        // declaration, so it must survive until the alert finishes too.
        const finish=role=>page.locator('[role='+role+'][data-state=closed]').evaluate(async panel=>{
            for (const node of [panel,panel.previousElementSibling])
                node.getAnimations().forEach(a=>a.finish());
            await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        });
        await finish('dialog');
        assert.equal(await page.locator('[role=alertdialog][data-state=closed]').count(),1);
        await finish('alertdialog');
        await page.waitForFunction(()=>!document.body.style.overflow && !document.querySelector('[aria-modal=true],[data-neo-scrim]'));
        assert.equal(await button('Edit album').evaluate(el=>document.activeElement===el),true);
        await page.getByText('Discarded',{exact:true}).waitFor();
    }));

test('Liquid dialogs isolate portal settings, preserve the draft and dismiss one layer at a time',()=>
    lab('dialogs',async (page,scene)=>{
        const button = name=>page.getByRole('button',{name,exact:true});
        const dialog = page.getByRole('dialog');
        const alert = page.getByRole('alertdialog');
        const surface = parent=>parent.locator(':scope > [data-neo-chrome=card] > [data-dialog][data-glass-ready]');
        const tokens = face=>face.evaluate(el=>{
            const css=getComputedStyle(el);
            return ['--glass-tint','--neo-liquid-frost','--neo-liquid-rim-width','--lamp-on'].map(key=>css.getPropertyValue(key).trim());
        });
        const launcher = scene.locator('.dialog-launch [data-neo-chrome=card] > neo-material-face[data-glass-ready]');
        const launcherFinish = () => launcher.evaluate(face=>{
            const css=getComputedStyle(face);
            const lamp=getComputedStyle(face.querySelector('.neo-glass-surface'),'::before');
            return [css.getPropertyValue('--glass-tint').trim(),css.getPropertyValue('--glass-rim').trim(),lamp.opacity];
        });
        const focused = async control=>page.waitForFunction(el=>el===document.activeElement,await control.elementHandle());
        const unlocked = ()=>page.waitForFunction(()=>!document.body.style.overflow && !document.querySelector('[data-neo-dialog],[data-neo-scrim]'));
        assert.equal(await page.locator('#studio-tint').inputValue(),'70');
        await page.locator('#studio-tint').fill('72');
        // Editing the modal profile must leave the launcher on the shared Card defaults.
        assert.deepEqual(await launcherFinish(),['60%','35%','1']);
        await button('AlertDialog').click();
        await page.locator('#studio-frost').fill('7');
        await button('Controls').click();
        await page.locator('#studio-frost').fill('3');
        await button('Backdrop').click();
        await page.locator('#studio-scrim').fill('37');
        await page.locator('#studio-blur').fill('5');
        const css=await page.getByLabel('Theme CSS').inputValue();
        assert.match(css,/--neo-liquid-dialog-tint: 72%;/);
        assert.match(css,/--neo-liquid-alert-frost: 7px;/);
        assert.match(css,/--neo-liquid-dialog-control-frost: 3px;/);
        assert.match(css,/--neo-liquid-dialog-scrim: 37%;/);
        assert.match(css,/:root.dark \{[^}]*--neo-liquid-dialog-tint: 70%;/);
        await button('Edit album').click();
        await surface(dialog).waitFor();
        assert.deepEqual(await tokens(surface(dialog)),['72%','9px','12px','1']);
        assert.equal((await tokens(button('Save changes').locator('neo-material-face')))[1],'3px');
        assert.equal(await page.locator('[data-neo-scrim]').evaluate(el=>getComputedStyle(el).backdropFilter),'blur(5px)');
        const title=dialog.getByLabel('Album name');
        await focused(title);
        await title.fill('New album');
        await title.evaluate(el=>el.setSelectionRange(1,4));
        await button('Who can see this?').click();
        const access=page.getByRole('group',{name:'Album access'});
        await access.waitFor();
        await page.keyboard.press('Escape');
        await access.waitFor({state:'hidden'});
        await focused(button('Who can see this?'));
        await button('Discard').click();
        await surface(alert).waitFor();
        assert.deepEqual(await tokens(surface(alert)),['70%','7px','12px','1']);
        await focused(button('Keep editing'));
        await page.mouse.click(10,10);
        assert.equal(await alert.isVisible(),true);
        await focused(button('Keep editing'));
        await page.keyboard.press('Escape');
        await alert.waitFor({state:'detached'});
        await focused(button('Discard'));
        assert.equal(await page.evaluate(()=>document.body.style.overflow),'hidden');
        assert.equal(await title.inputValue(),'New album');
        assert.deepEqual(await title.evaluate(el=>[el.selectionStart,el.selectionEnd]),[1,4]);
        await button('Save changes').click();
        await unlocked();
        await focused(button('Edit album'));
        await scene.getByText('New album',{exact:true}).waitFor();
        await button('Edit album').click();
        await title.fill('Unsaved');
        await button('Discard').click();
        await button('Discard changes').click();
        await unlocked();
        await scene.getByText('New album',{exact:true}).waitFor();
        await button('Dark').click();
        assert.deepEqual(await launcherFinish(),['68%','32%','0']);
        assert.deepEqual(await tokens(button('Details').locator('neo-material-face')),['36%','2px','4px','0']);
        await button('Details').click();
        await surface(dialog).waitFor();
        assert.deepEqual(await tokens(surface(dialog)),['70%','9px','12px','0']);
        assert.deepEqual((await tokens(button('Done').locator('neo-material-face'))).slice(1),['2px','4px','0']);
        await page.keyboard.press('Escape');
        await unlocked();
        await focused(button('Details'));
        await button('More').click();
        await page.getByRole('menuitem',{name:'Remove album…'}).click();
        await surface(alert).waitFor();
        assert.deepEqual(await tokens(surface(alert)),['70%','7px','12px','0']);
        assert.deepEqual((await tokens(button('Cancel').locator('neo-material-face'))).slice(1),['2px','4px','0']);
        await button('Cancel').click();
        await unlocked();
    }));

test('WebGL dialog frosts the Card and picture boundaries and bends the picture at the rim',()=>
    lab('dialogs',async (page,scene)=>{
        await page.setViewportSize({width:1140,height:820});
        await page.emulateMedia({reducedMotion:'reduce'});
        const button=name=>page.getByRole('button',{name,exact:true});
        await button('Ink').click();
        await pictureRenderer(page);
        await button('Edit album').click();
        const canvas=page.locator('[data-dialog] canvas.neo-glass-webgl');
        await canvas.waitFor();
        const sample=()=>canvas.evaluate(c=>{
            const box=c.getBoundingClientRect();
            const card=document.querySelector('.dialog-launch').getBoundingClientRect();
            const image=document.querySelector('.studio-scene img').getBoundingClientRect();
            const ctx=c.getContext('2d');
            const red=(x,y)=>ctx.getImageData(Math.round((x-box.x)*c.width/box.width),
                Math.round((y-box.y)*c.height/box.height),1,1).data[0];
            const across=(x,y)=>[-9,-3,3,9].map(dx=>red(x+dx,y));
            return {
                clip:getComputedStyle(c).clipPath,
                frost:getComputedStyle(c.parentElement).backdropFilter,
                card:across(card.right,card.y+card.height/2),
                picture:across(image.right,box.y+55),
                rim:red(box.right-2,box.y+box.height/2),
                draws:c.dataset.draws
            };
        });
        const first=await sample();
        assert.equal(first.clip,'none');
        assert.match(first.frost,/blur\(9px\)/);
        // White Card over Ink, then Ink over a pale page. Each boundary
        // should span multiple pixels on both sides, with opposite slopes.
        for (const ramp of [first.card.reverse(),first.picture])
            assert.ok(ramp.every((value,i)=>!i || value>ramp[i-1]),JSON.stringify(ramp));

        // Move the picture edge into the right bezel and compare an
        // identical pixel with displacement on and off.
        const redraw=draws=>page.waitForFunction(old=>{
            const c=document.querySelector('[data-dialog] canvas.neo-glass-webgl');
            return c && c.dataset.draws!==old;
        },draws);
        const right=await canvas.evaluate(c=>c.getBoundingClientRect().right);
        await scene.evaluate((el,end)=>el.style.width=(end-el.getBoundingClientRect().left-8)+'px',right);
        await redraw(first.draws);
        const bent=await sample();
        await scene.evaluate(el=>el.style.setProperty('--neo-liquid-dialog-bend','0%'));
        await redraw(bent.draws);
        const straight=await sample();
        assert.ok(bent.rim+5<straight.rim,JSON.stringify([bent,straight]));
        await page.keyboard.press('Escape');
        await canvas.waitFor({state:'detached'});
    }));

test('Liquid dialog WebGL sleeps at rest, respects size limits and falls back for nested alerts',()=>
    lab('dialogs',async (page,scene,preset)=>{
        const button = name=>page.getByRole('button',{name,exact:true});
        await page.emulateMedia({reducedMotion:'reduce'});
        await pictureRenderer(page);
        await button('AlertDialog').click();
        await pictureRenderer(page);
        await button('Edit album').click();
        const dialog=page.getByRole('dialog');
        const face=dialog.locator('[data-dialog]');
        const lens=face.locator('canvas.neo-glass-webgl');
        await lens.waitFor();
        assert.equal(await face.evaluate(el=>getComputedStyle(el).getPropertyValue('--glass-tint').trim()),'70%');
        assert.equal(await dialog.evaluate(el=>getComputedStyle(el).animationName),'none');
        const counters=()=>lens.evaluate(el=>[el.dataset.textureUploads,el.dataset.draws]);
        const before=await counters();
        await page.waitForTimeout(300);
        assert.deepEqual(await counters(),before);
        await button('Discard').click();
        await page.getByRole('alertdialog').locator('[data-dialog][data-glass-mode=frost]').waitFor();
        await button('Keep editing').click();
        await dialog.evaluate(el=>el.style.height='500px');
        await dialog.locator('[data-dialog][data-glass-mode=frost]').waitFor();
        assert.equal(await lens.count(),0);
        await dialog.evaluate(el=>el.style.removeProperty('height'));
        await lens.waitFor();
        await page.keyboard.press('Escape');
        await dialog.waitFor({state:'detached'});
        await preset('Classic');
        await button('Details').click();
        await dialog.waitFor();
        assert.equal(await page.locator('[data-neo-dialog],[data-neo-scrim],[data-dialog]').count(),0);
        await button('Done').click();
        await dialog.waitFor({state:'detached'});
    }));

test('WebGL Sheet follows the picture boundary during entry and stops drawing at rest',()=>
    lab('sheets',async page=>{
        await page.setViewportSize({width:1120,height:810});
        await page.emulateMedia({reducedMotion:'no-preference'});
        await pictureRenderer(page);
        // Seek the real slide so slow software rendering cannot skip the samples.
        await page.addStyleTag({content:`
            [data-neo-modal=sheet] { animation-duration: 100s !important; animation-timing-function: linear !important; }
        `});
        await page.getByRole('button',{name:'Open sheet'}).click();
        const panel=page.locator('[data-neo-modal=sheet]');
        await panel.locator('[data-dialog][data-glass-ready]').waitFor();
        const seek=ms=>panel.evaluate((el,ms)=>{
            const slide=el.getAnimations().find(a=>a.animationName==='neo-edge-enter');
            if (ms===null) slide.finish();
            else slide.currentTime=ms;
            // Capture the count on the seek itself. A draw between the last
            // sample and this seek still represents the previous position.
            return Number(el.querySelector('[data-dialog] canvas')?.dataset.draws ?? 0);
        },ms);
        const canvas=panel.locator('[data-dialog] canvas.neo-glass-webgl');
        const sample=()=>canvas.evaluate(c=>({
            uploads:c.dataset.textureUploads, draws:Number(c.dataset.draws),
            alpha:c.getContext('2d').getImageData(c.width*.6,c.height/2,1,1).data[3],
            moving:c.closest('[data-neo-modal]').getAnimations().some(a=>a.playState==='running')
        }));
        await seek(35000);
        await canvas.waitFor();
        const first=await sample();
        assert.ok(first.moving && first.alpha===0,JSON.stringify(first));
        const previous=await seek(80000);
        await page.waitForFunction(n=>Number(document.querySelector('[data-dialog] canvas')?.dataset.draws)>n,previous);
        const next=await sample();
        assert.ok(next.moving && next.alpha===255,JSON.stringify(next));
        assert.equal(next.uploads,first.uploads);
        await seek(null);
        const settle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
        await settle();
        const rest=await sample();
        await settle();
        assert.ok(!rest.moving && rest.draws>next.draws);
        assert.deepEqual(await sample(),rest);
        await page.getByRole('button',{name:'Cancel',exact:true}).click();
        await panel.waitFor({state:'detached'});
    }));

test('Liquid Sheet and Drawer isolate settings, preserve edits and clean up their portals',()=>
    lab('sheets',async (page,scene,preset)=>{
        await page.emulateMedia({reducedMotion:'reduce'});
        const button=name=>page.getByRole('button',{name,exact:true});
        const panel=page.getByRole('dialog');
        const face=panel.locator('[data-dialog][data-glass-ready]');
        const title=panel.getByLabel('Album name');
        const checkEditorScroll=async()=>title.evaluate(input=>{
            const body=input.closest('[data-neo-panel-body]');
            const glass=input.nextElementSibling;
            const top=el=>el.getBoundingClientRect().top;
            const start=top(input);
            // Read in the same frame. Waiting for a paint hides anchor scroll lag.
            body.scrollTop=32;
            const aligned=Math.abs(start-top(input)-32)<1 && Math.abs(top(glass)-top(input))<1;
            body.scrollTop=0;
            return aligned;
        });
        const closed=()=>page.waitForFunction(()=>!document.body.style.overflow &&
            !document.querySelector('[data-neo-scrim],[data-neo-dialog],[data-dialog],[role=dialog]'));
        const optics=()=>face.evaluate(el=>{
            const css=getComputedStyle(el);
            const body=el.closest('[role=dialog]').querySelector('[data-neo-panel-body]');
            return [css.getPropertyValue('--glass-tint').trim(),css.getPropertyValue('--lamp-on').trim(),
                getComputedStyle(body).getPropertyValue('--neo-liquid-editor-focus-white').trim()];
        });
        assert.deepEqual(await embeddedPaint(button('Open drawer')),fullButton);
        await button('Dark').click();
        assert.deepEqual(await embeddedPaint(button('Open drawer')),subtleButton);
        await page.locator('#studio-edge').selectOption('Right');
        await page.locator('#studio-inset').fill('16');
        await page.locator('summary').filter({hasText:'Surface'}).click();
        assert.equal(await page.locator('#studio-tint').inputValue(),'70');
        await page.locator('#studio-tint').fill('73');
        await button('Backdrop').click();
        await page.locator('#studio-blur').fill('5');
        await button('Drawer').click();
        await button('Controls').click();
        await page.locator('summary').filter({hasText:'Focus style'}).click();
        await page.locator('#studio-editor-focus-white').fill('12');
        const css=await page.getByLabel('Theme CSS').inputValue();
        assert.match(css,/:root.dark \{[^}]*--neo-liquid-sheet-tint: 73%;/);
        assert.match(css,/--neo-liquid-sheet-blur: 5px;/);
        assert.match(css,/--neo-liquid-drawer-control-editor-focus-white: 12%;/);
        assert.doesNotMatch(css,/--neo-liquid-dialog-/);
        await button('Open sheet').click();
        assert.deepEqual(await optics(),['73%','0','8%']);
        assert.equal(await panel.getAttribute('data-neo-edge'),'right');
        const box=await panel.boundingBox();
        assert.equal(Math.round(box.x+box.width),page.viewportSize().width-16);
        assert.equal(await panel.evaluate(el=>getComputedStyle(el).animationName),'none');
        assert.equal(await page.locator('[data-neo-scrim]').evaluate(el=>getComputedStyle(el).backdropFilter),'blur(5px)');
        await title.fill('Discard this');
        assert.ok(await checkEditorScroll(),'Sheet editor glass should scroll with its input');
        await page.keyboard.press('Escape');
        await closed();
        assert.ok(await button('Open sheet').evaluate(el=>el===document.activeElement));

        await button('Open drawer').click();
        assert.deepEqual(await optics(),['70%','0','12%']);
        assert.equal(await title.inputValue(),'After the rain');
        assert.equal(await page.locator('[data-neo-scrim]').evaluate(el=>getComputedStyle(el).backdropFilter),'blur(2px)');
        await title.fill('New album');
        assert.ok(await checkEditorScroll(),'Drawer editor glass should scroll with its input');
        await button('Save changes').click();
        await closed();
        await scene.getByText('New album',{exact:true}).waitFor();
        assert.ok(await button('Open drawer').evaluate(el=>el===document.activeElement));
        await preset('Classic');
        for (const name of ['Open sheet','Open drawer']) {
            await button(name).click();
            await panel.waitFor();
            assert.equal(await page.locator('[data-neo-dialog],[data-neo-scrim],[data-dialog]').count(),0);
            await button('Cancel').click();
            await closed();
        }
    }));

test('Liquid Drawer snaps from a nonzero index, cancels capture and resizes without losing the draft',()=>
    lab('sheets',async page=>{
        const button=name=>page.getByRole('button',{name,exact:true});
        const panel=page.getByRole('dialog');
        const handle=panel.locator('[data-drawer-handle]');
        const body=panel.locator('[data-neo-panel-body]');
        const title=panel.getByLabel('Album name');
        await page.setViewportSize({width:390,height:720});
        await button('Drawer').click();
        await page.locator('#studio-snap-index').selectOption('1');
        await pictureRenderer(page);
        await button('Open drawer').click();
        const height=async fraction=>page.waitForFunction(f=>{
            const el=document.querySelector('[data-neo-modal=drawer]');
            return el && !el.hasAttribute('data-neo-resizing') && Math.abs(el.getBoundingClientRect().height-innerHeight*f)<2;
        },fraction);
        await height(.65);
        const canvas=panel.locator('[data-dialog] canvas.neo-glass-webgl');
        await canvas.waitFor();
        assert.ok(await panel.locator('[data-dialog]').evaluate(el=>el.neoAnchor.closest('[data-neo-card=Liquid]') !== null));
        await title.fill('Keep my draft');
        await body.evaluate(el=>el.scrollTop=84);
        const pull=async delta=>{
            const rect=await handle.boundingBox();
            await page.mouse.move(rect.x+110,rect.y+12);
            await handle.evaluate(el=>el.addEventListener('pointerdown',e=>el.pointer=e.pointerId,{once:true}));
            await page.mouse.down();
            await page.mouse.move(1,rect.y+12+delta,{steps:4});
            await page.locator('[data-neo-modal=drawer][data-neo-resizing]').waitFor({state:'attached'});
        };
        await pull(-160);
        await handle.evaluate(el=>el.dispatchEvent(new PointerEvent('pointercancel',{pointerId:el.pointer})));
        await page.mouse.up();
        await height(.65);
        await pull(177);
        await page.mouse.up();
        await height(.4);
        await panel.getByText(/40\s*% open/).waitFor();
        assert.ok(await body.evaluate(el=>el.scrollTop>0));
        const counts=()=>canvas.evaluate(el=>[el.dataset.textureUploads,el.dataset.draws]);
        await canvas.waitFor();
        await page.waitForTimeout(250);
        const idle=await counts();
        await page.waitForTimeout(250);
        assert.deepEqual(await counts(),idle);
        await page.setViewportSize({width:390,height:460});
        await height(.4);
        assert.equal(await title.inputValue(),'Keep my draft');
        assert.equal(await page.evaluate(()=>document.body.style.overflow),'hidden');
        await page.mouse.click(8,30);
        await panel.waitFor({state:'detached'});
        await page.waitForFunction(()=>!document.body.style.overflow);
    }));
