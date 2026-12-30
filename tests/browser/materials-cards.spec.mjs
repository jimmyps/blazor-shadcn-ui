import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium, webkit} from 'playwright';

const base=process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179';
const wk=process.env.NEOUI_WEBKIT==='1';
async function visit(demo,run) {
    const browser=wk ? await webkit.launch({executablePath:webkit.executablePath()}) :
        await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
    try {
        const page=await browser.newPage({viewport:{width:1280,height:900}});
        const errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        page.on('console',m=>{if (/Unhandled exception/i.test(m.text())) errors.push(m.text());});
        await page.route('https://**/*',r=>r.abort());
        await page.goto(base+'/experiments/neoui?demo='+demo);
        const scene=page.locator('.studio-scene');
        await scene.locator('.card-workspace').waitFor();
        const button=name=>page.getByRole('button',{name,exact:true});
        await run(page,scene,button);
        assert.deepEqual(errors,[]);
    } finally {await browser.close();}
}

test('Dashboard compares independent Card profiles and shares edits only with Store settings',()=>
    visit('dashboard',async(page,scene,button)=>{
        const cards=scene.locator('[data-slot=card]');
        const radius=page.locator('#studio-radius');
        const treatment=()=>scene.getAttribute('data-card-treatment');
        const css=()=>page.getByLabel('Theme CSS').inputValue();
        const paint=()=>cards.first().evaluate(e=>{
            const s=getComputedStyle(e);
            return [s.borderRadius,s.boxShadow,s.backgroundColor];
        });
        assert.equal(await treatment(),'Liquid');
        assert.ok(await scene.evaluate(el=>el.classList.contains('neo-card-lighting-sm')));
        assert.equal(await scene.locator('[data-neo-card=Liquid]').count(),6);
        await button('Elevated').click();
        assert.equal(await treatment(),'Elevated');
        assert.equal(await cards.count(),6);
        assert.notEqual((await paint())[1],'none');
        await button('7 days').click();
        await scene.getByText('$12,840').waitFor();
        await radius.fill('23');
        await page.getByText('Elevation',{exact:true}).click();
        await page.locator('#studio-strength').fill('21');
        assert.match((await paint())[1],/0\.21/);
        await button('Solid').click();
        assert.deepEqual((await paint()).slice(0,2),['14px','none']);
        const fill=page.locator('#studio-fill');
        await fill.fill('#efe1d0');
        assert.match(await css(),/background: color-mix.*#efe1d0/);
        await button('Dark').click();
        assert.equal(await fill.inputValue(),'#efe1d0');
        await fill.fill('#142324');
        await button('Light').click();
        assert.equal(await fill.inputValue(),'#efe1d0');
        await page.locator('#studio-tone').fill('13');
        await page.locator('#studio-border-width').fill('3');
        assert.equal(await cards.first().evaluate(e=>getComputedStyle(e).borderTopWidth),'3px');
        assert.match(await css(),/\.neo-card-solid[^}]*13%/);
        await button('Liquid').click();
        await scene.locator('[data-neo-chrome=card] [data-glass-ready]').first().waitFor();
        assert.equal(await scene.locator('[data-neo-card=Liquid]').count(),6);
        await button('Quiet coast').click();
        await page.waitForFunction(()=>document.querySelectorAll('.card-workspace [data-neo-chrome=card] [data-glass-mode=enhanced]').length===6);
        await radius.fill('17');
        await button('Dark').click();
        assert.equal(await radius.inputValue(),'17');
        await radius.fill('33');
        assert.match(await css(),/:root.dark .neo-card-liquid[^}]*--neo-liquid-card-radius: 33px/);
        await button('Elevated').click();
        assert.equal(await radius.inputValue(),'23');
        await radius.fill('32');
        await button('Use light value for Card radius').click();
        assert.equal(await radius.inputValue(),'23');
        await button('Light').click();
        await button('Solid').click();
        assert.equal(await page.locator('#studio-tone').inputValue(),'13');
        await button('Reset').click();
        assert.equal(await page.locator('#studio-tone').inputValue(),'0');
        assert.equal(await fill.inputValue(),'#ffffff');
        await button('Dark').click();
        assert.equal(await fill.inputValue(),'#142324');
        await button('Use light settings').click();
        assert.equal(await fill.inputValue(),'#1b2322');
        await button('Light').click();
        assert.equal(await scene.locator('neo-material-face').count(),0);
        await scene.getByText('$12,840').waitFor();
        await button('Liquid').click();
        await page.getByRole('link',{name:'Settings',exact:true}).click();
        await scene.locator('#store-name').waitFor();
        assert.equal(await treatment(),'Liquid');
        assert.equal(await radius.inputValue(),'17');
        await page.getByRole('link',{name:'Containers',exact:true}).click();
        await scene.locator('.studio-album').waitFor();
        assert.equal(await radius.inputValue(),'28');
        assert.ok(await scene.evaluate(el=>el.classList.contains('neo-card-lighting-md')));
    }));

test('Settings retains edits across treatments, reverts locally and fits narrow screens',()=>
    visit('settings',async(page,scene,button)=>{
        assert.equal(await scene.getAttribute('data-card-treatment'),'Liquid');
        assert.ok(await scene.evaluate(el=>el.classList.contains('neo-card-lighting-sm')));
        await button('Solid').click();
        assert.equal(await scene.getAttribute('data-card-treatment'),'Solid');
        assert.equal(await scene.locator('[data-slot=card]').count(),3);
        const name=scene.locator('#store-name'), stock=scene.locator('#store-stock');
        const email=scene.locator('#store-email');
        await email.fill('incomplete');
        assert.ok(await button('Save changes').isDisabled());
        await email.fill('hello@sample.example');
        await name.fill('The print shop');
        await stock.click();
        await scene.locator('#store-schedule').selectOption({label:'Monthly'});
        await button('Elevated').click();
        await button('Liquid').click();
        await button('Dark').click();
        assert.equal(await email.inputValue(),'hello@sample.example');
        assert.equal(await name.inputValue(),'The print shop');
        assert.equal(await stock.getAttribute('aria-checked'),'true');
        await button('Save changes').click();
        await scene.getByText('Saved in this demo').waitFor();
        await name.fill('Discard this');
        await stock.click();
        const schedule=scene.getByRole('combobox',{name:/Email summary/});
        await schedule.getByText('Monthly',{exact:true}).filter({visible:true}).waitFor();
        await schedule.click();
        await page.getByRole('option',{name:'Off',exact:true}).click();
        await schedule.getByText('Off',{exact:true}).filter({visible:true}).waitFor();
        await button('Solid').click();
        await button('Revert').click();
        assert.equal(await email.inputValue(),'hello@sample.example');
        assert.equal(await name.inputValue(),'The print shop');
        assert.equal(await stock.getAttribute('aria-checked'),'true');
        assert.equal(await scene.locator('#store-schedule').inputValue(),'Monthly');
        assert.ok(await button('Save changes').isDisabled());
        await page.setViewportSize({width:375,height:812});
        for (const demo of ['Settings','Dashboard']) {
            if (demo==='Dashboard') await page.getByRole('link',{name:demo,exact:true}).click();
            for (const choice of ['Solid','Elevated','Liquid']) {
                await button(choice).click();
                const fits=await scene.locator('.card-workspace').evaluate(el=>
                    el.scrollWidth<=el.clientWidth && document.body.scrollWidth<=window.innerWidth);
                assert.ok(fits,demo+' '+choice);
            }
        }
    }));

test('Liquid Cards keep the same WebGL tint on Mist across both scroll clips',()=>
    visit('settings',async(page,scene,button)=>{
        await page.setViewportSize({width:960,height:610});
        await button('Liquid').click();
        await button('Mist').click();
        await page.locator('#studio-renderer').evaluate(el=>{
            el.value='1';
            el.dispatchEvent(new Event('change',{bubbles:true}));
        });
        const list=scene.locator('.card-workspace');
        const sample=async fraction=>{
            await list.evaluate((el,f)=>el.scrollTop=f*(el.scrollHeight-el.clientHeight),fraction);
            await page.waitForFunction(f=>{
                const cards=document.querySelectorAll('[data-neo-chrome=card] > neo-material-face canvas');
                if(cards.length!==3)return false;
                const clipped=c=>c.style.clipPath!=='inset(0px)';
                return clipped(cards[0])===(f>0) && clipped(cards[2])===(f<1);
            },fraction);
            return list.locator('[data-neo-chrome=card] > neo-material-face canvas').evaluateAll(cards=>
                cards.map(c=>Array.from(c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data)));
        };
        const start=await sample(0), middle=await sample(.5), end=await sample(1);
        assert.deepEqual(middle[0],start[0]);
        assert.deepEqual(middle[2],end[2]);
        assert.deepEqual(middle[0],middle[1]);
        assert.deepEqual(middle[1],middle[2]);
    }));

test('Liquid workspace separates Card and embedded profiles and preserves action foregrounds',()=>
    visit('settings',async(page,scene,button)=>{
        const save=button('Save changes'), field=scene.locator('#store-name');
        const tint=page.locator('#studio-tint');
        const token=(loc,key)=>loc.evaluate((el,key)=>getComputedStyle(el).getPropertyValue('--neo-liquid-'+key).trim(),key);
        const checkLabels=async()=>{
            for (const name of ['Save changes','Revert']) {
                const styles=await button(name).evaluate(el=>{
                    const read=node=>[getComputedStyle(node).color,getComputedStyle(node).fontSize];
                    return [read(el),read(el.querySelector('.neo-material-label'))];
                });
                assert.deepEqual(styles[1],styles[0],name);
            }
        };
        await button('Liquid').click();
        const lens=save.locator('neo-material-face[data-glass-ready]');
        await lens.waitFor();
        const checkFill=async()=>{
            const paint=await lens.evaluate(face=>{
                const style=getComputedStyle(face.querySelector('.neo-glass-surface'));
                return [style.backgroundColor,style.color];
            });
            assert.equal(paint[0],await save.isDisabled() ? paint[1] : 'rgba(0, 0, 0, 0)');
        };
        const native=await lens.getAttribute('data-glass-renderer')==='native-svg-backdrop';
        await checkLabels();
        assert.ok(await save.isDisabled());
        if(native) await checkFill();
        await field.fill('Another store');
        await checkLabels();
        assert.ok(await save.isEnabled());
        if(native) await checkFill();
        await tint.fill('72');
        await button('Controls').click();
        assert.equal(await button('Full Liquid').getAttribute('aria-pressed'),'true');
        await tint.fill('47');
        assert.equal(await token(field,'tint'),'47%');
        await button('Muted').click();
        assert.equal(await token(button('Revert'),'button-ink'),'32%');
        await checkLabels();
        await button('Dark').click();
        await checkLabels();
        assert.equal(await button('Subtle glass').getAttribute('aria-pressed'),'true');
        assert.equal(await token(field,'tint'),'36%');
        await tint.fill('43');
        for(const style of ['Translucent','Recessed']){
            await button(style).click();
            await save.locator('neo-material-face[data-glass-mode=frost]').waitFor();
            assert.equal(await token(field,'renderer'),'css');
            assert.equal(await token(field,'embedded-depth'),style==='Recessed'?'4px':'0px');
        }
        await button('Subtle glass').click();
        assert.equal(await tint.inputValue(),'43');
        await button('Light').click();
        assert.equal(await field.inputValue(),'Another store');
        assert.equal(await tint.inputValue(),'47');
        const css=await page.getByLabel('Theme CSS').inputValue();
        assert.match(css,/:root \.neo-card-liquid [^{]*\{[^}]*--neo-liquid-card-tint: 72%;/);
        assert.match(css,/:root:not\(\.dark\) \.neo-card-liquid [^{]*\{[^}]*--neo-liquid-tint: 47%;/);
        assert.match(css,/:root\.dark \.neo-card-liquid [^{]*\{[^}]*--neo-liquid-tint: 43%;/);
        await page.getByRole('link',{name:'Dashboard',exact:true}).click();
        const period=scene.locator('[data-neo-selection=segments]');
        await period.locator('neo-material-face[data-glass-ready]').first().waitFor();
        assert.equal(await token(period,'tint'),'47%');
        await scene.getByRole('radio',{name:'7 days'}).click();
        await scene.getByText('$12,840').waitFor();
        await button('Reset').click();
        assert.equal(await tint.inputValue(),'35');
        await button('Card').click();
        assert.equal(await tint.inputValue(),'72');
        await page.getByRole('link',{name:'Containers',exact:true}).click();
        await button('Controls').click();
        assert.equal(await button('Adaptive').getAttribute('aria-pressed'),'true');
    }));

test('Liquid lighting sizes follow Card settings across workspaces without changing the rim or child controls',()=>
    visit('settings',async(page,scene,button)=>{
        const light=page.locator('#studio-lighting');
        const sizes=page.getByRole('group',{name:'Card lighting'});
        const card=scene.locator('[data-neo-chrome=card]');
        const styles=()=>card.evaluateAll(nodes=>nodes.map(node=>{
            const css=getComputedStyle(node);
            return ['--lamp-bevel','--cast-depth','--cast-intensity','--lamp-on','--neo-liquid-rim-width','--lamp-dark-intensity']
                .map(k=>parseFloat(css.getPropertyValue(k)));
        }));
        const child=()=>scene.locator('[data-neo-chrome=editor]').first().evaluate(el=>{
            const css=getComputedStyle(el);
            return ['--lamp-bevel','--cast-depth','--cast-intensity','--lamp-dark-intensity'].map(k=>css.getPropertyValue(k));
        });
        const regular=[6,12,.3,1,12,.35], small=[3,8,.15,1,12,.22];
        await page.locator('summary').filter({hasText:'Lighting'}).click();
        assert.equal(await button('Small').getAttribute('aria-pressed'),'true');
        assert.deepEqual(await styles(),Array(3).fill(small));
        await button('Regular').click();
        assert.equal(await button('Regular').getAttribute('aria-pressed'),'true');
        assert.deepEqual(await styles(),Array(3).fill(regular));
        const embedded=await child();
        // A card can opt into either size independently of its group.
        const first=scene.locator('[data-neo-card=Liquid]').first();
        await first.evaluate(el=>el.classList.add('neo-card-lighting-sm'));
        assert.deepEqual(await styles(),[small,regular,regular]);
        // The modifier can share an element with either size.
        await first.evaluate(el=>el.classList.add('neo-card-bevel-unshaded'));
        assert.deepEqual(await styles(),[[3,8,.15,1,12,0],regular,regular]);
        await first.evaluate(el=>el.classList.remove('neo-card-lighting-sm'));
        assert.deepEqual(await styles(),[[6,12,.3,1,12,0],regular,regular]);
        await first.evaluate(el=>el.classList.remove('neo-card-bevel-unshaded'));
        await button('Small').click();
        assert.deepEqual(await styles(),Array(3).fill(small));
        assert.deepEqual(await child(),embedded);
        const css=await page.getByLabel('Theme CSS').inputValue();
        for (const value of ['light-direction: 315deg','light-intensity: 0.89','light-bevel: 3px',
            'shadow-offset: 22px','shadow-depth: 8px','shadow-intensity: 0.15'])
            assert.ok(css.includes('--neo-liquid-card-'+value+';'),value);
        await first.evaluate(el=>el.classList.add('neo-card-lighting-md'));
        assert.deepEqual(await styles(),[regular,small,small]);
        await first.evaluate(el=>el.classList.remove('neo-card-lighting-md'));
        await page.locator('#studio-shadow-depth').fill('10');
        assert.equal(await sizes.locator('[aria-pressed=true]').count(),0);
        assert.deepEqual((await styles())[0],[3,10,.15,1,12,.22]);
        await page.locator('#studio-shadow-offset').fill('14');
        await button('Small').click();
        assert.equal(await page.locator('#studio-shadow-offset').inputValue(),'14');
        await button('Dark').click();
        assert.ok(!await light.isChecked());
        assert.ok(await button('Small').isDisabled());
        await light.check();
        await button('Regular').click();
        assert.deepEqual(await styles(),Array(3).fill(regular));
        await button('Light').click();
        assert.deepEqual(await styles(),Array(3).fill(small));
        await button('Controls').click();
        assert.equal(await sizes.count(),0);
        assert.deepEqual(await styles(),Array(3).fill(small));
        await button('Card').click();
        await page.getByRole('link',{name:'Dashboard',exact:true}).click();
        await card.nth(5).waitFor();
        assert.deepEqual(await styles(),Array(6).fill(small));
        await page.locator('summary').filter({hasText:'Lighting'}).click();
        await button('Regular').click();
        assert.deepEqual(await styles(),Array(6).fill(regular));
        await button('Reset').click();
        assert.deepEqual(await styles(),Array(6).fill(small));
        await button('Dark').click();
        assert.deepEqual(await styles(),Array(6).fill(regular));
        await button('Reset').click();
        assert.ok(!await light.isChecked());
        assert.equal(await button('Small').getAttribute('aria-pressed'),'true');
        await light.check();
        assert.deepEqual(await styles(),Array(6).fill(small));
    }));

test('Dark bevel color and intensity only shade the opposite inner edge of the Card',()=>
    visit('settings',async(page,scene,button)=>{
        await button('Liquid').click();
        await page.locator('summary').filter({hasText:'Lighting'}).click();
        const strength=page.getByLabel('Dark bevel intensity',{exact:true});
        const color=page.getByLabel('Dark bevel color',{exact:true});
        const paint=()=>scene.locator('.store-profile').evaluate(card=>{
            const surface=card.querySelector('[data-neo-chrome=card] .neo-glass-surface');
            const lamp=getComputedStyle(surface,'::before');
            // Resolve both rgba() and color(srgb ...) without depending on engine serialization.
            const colors=lamp.boxShadow.match(/(?:rgba?|color)\([^)]+\)/g);
            const ctx=document.createElement('canvas').getContext('2d');
            ctx.fillStyle=colors[2];
            ctx.fillRect(0,0,1,1);
            const editor=getComputedStyle(card.querySelector('[data-neo-chrome=editor]'));
            return {
                shade:Array.from(ctx.getImageData(0,0,1,1).data),
                other:[...colors.slice(0,2),lamp.backgroundImage,getComputedStyle(surface.parentElement).boxShadow,
                    editor.getPropertyValue('--lamp-dark-color'),editor.getPropertyValue('--lamp-dark-intensity')]
            };
        });
        assert.equal(await strength.inputValue(),'22');
        const defaults=await paint();
        await button('Regular').click();
        assert.equal(await strength.inputValue(),'35');
        assert.equal(await color.inputValue(),'#3d4838');
        const initial=await paint();
        assert.ok(Math.abs(initial.shade[3]-255*.35*.89)<=1);
        await strength.fill('0');
        assert.equal((await paint()).shade[3],0);
        await strength.fill('100');
        await color.fill('#ff0000');
        const full=await paint();
        assert.deepEqual(full.shade.slice(0,3),[255,0,0]);
        assert.ok(Math.abs(full.shade[3]-255*.89)<=1);
        assert.deepEqual(full.other,initial.other);
        await button('Small').click();
        assert.equal(await strength.inputValue(),'22');
        const small=await paint();
        assert.ok(Math.abs(small.shade[3]-255*.22*.89)<=1);
        const css=await page.getByLabel('Theme CSS').inputValue();
        assert.match(css,/--neo-liquid-card-light-bevel-dark-intensity: 0\.22;/);
        assert.match(css,/--neo-liquid-card-light-bevel-dark-color: #ff0000;/);
        await button('Unshaded bevel').click();
        assert.ok(await scene.evaluate(el=>el.classList.contains('neo-card-bevel-unshaded')));
        assert.equal(await strength.inputValue(),'0');
        assert.deepEqual(await paint(),{shade:[0,0,0,0],other:small.other});
        assert.match(await page.getByLabel('Theme CSS').inputValue(),/--neo-liquid-card-light-bevel-dark-intensity: 0;/);
        await button('Regular').click();
        assert.equal(await strength.inputValue(),'35');
        assert.deepEqual((await paint()).other,initial.other);
        await button('Dark').click();
        assert.ok(await strength.isDisabled());
        assert.ok(await color.isDisabled());
        await page.locator('#studio-lighting').check();
        await page.getByTitle('Restore default color').click();
        assert.equal(await color.inputValue(),'#3d4838');
        await button('Light').click();
        assert.equal(await color.inputValue(),'#ff0000');
        await button('Reset').click();
        assert.deepEqual(await paint(),defaults);
    }));
