import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium, webkit} from 'playwright';

const url = new URL('/experiments/glass/interactions/', process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179');
const wk = process.env.NEOUI_WEBKIT === '1';
const launch = () => wk ? webkit.launch({executablePath:webkit.executablePath()}) :
    chromium.launch({executablePath:process.env.CHROMIUM || undefined, args:['--enable-unsafe-swiftshader']});

test('glass press stretches the label with the face, tracks contact and returns to idle', async () => {
    const browser = await launch();
    try {
        const page = await browser.newPage({viewport:{width:1260,height:840}});
        const errors = [];
        page.on('pageerror', e=>errors.push(e.message));
        const button = name => page.getByRole('button',{name, exact:true});
        await page.goto(url.href);
        await page.waitForSelector('.press-scene [data-glass-ready]');
        const save = button('Save stop');
        const face = save.locator('neo-material-face');
        const rect = await save.boundingBox();
        const label = await save.locator('.neo-material-label').boundingBox();
        const x = rect.x+rect.width/2, y = rect.y+rect.height/2;
        const optics = () => face.evaluate(el=>{
            const surface = el.firstElementChild;
            const canvas = surface.querySelector('canvas');
            return [el.dataset.glassRenderer,surface.style.backdropFilter,canvas?.dataset.textureUploads,canvas?.dataset.draws];
        });
        const before = await optics();
        assert.equal(before[0],wk?'webgl-picture':'native-svg-backdrop');
        const transform = () => face.evaluate(el=>{
            const m = new DOMMatrix(getComputedStyle(el.firstElementChild).transform);
            return [m.a,m.d,m.e,m.f];
        });
        // Wait for the actual spring pose. Headless WebKit can delay the
        // first animation frame while the page is still loading.
        const pose = async kind => page.waitForFunction(([el, kind])=>{
            const m = new DOMMatrix(getComputedStyle(el.firstElementChild).transform);
            if (kind==='touch') return m.a>1.08;
            if (kind==='mouse') return m.a>1.03;
            return kind==='horizontal' ? m.e>4 && m.a>1.13 : m.f>4 && m.d>1.13;
        },[await face.elementHandle(),kind]);
        const hold = async kind=>{
            await page.mouse.move(x,y);
            await page.mouse.down();
            await pose(kind);
        };
        await hold('touch');
        const growth = (await transform())[0];
        assert(growth>1.06);
        await page.mouse.move(x+90,y);
        await pose('horizontal');
        const [sx,sy,dx] = await transform();
        assert(sx>growth && sy<growth && dx>0 && dx<=8);
        assert(parseFloat(await face.evaluate(el=>el.style.getPropertyValue('--glass-contact-x'))) > 150);
        assert.deepEqual(await save.boundingBox(),rect);
        // Read both layers within one frame, including the translation.
        const checkContent = async axis => {
            const pose = await save.evaluate(el=>{
                const label = el.querySelector('.neo-material-label');
                const surface = el.querySelector('.neo-glass-surface');
                const {width,height} = label.getBoundingClientRect();
                return {glass:getComputedStyle(surface).transform, content:getComputedStyle(label).transform,width,height};
            });
            assert.equal(pose.content,pose.glass);
            assert(pose[axis] > label[axis]*1.1);
        };
        await checkContent('width');
        await page.mouse.move(x,y+85);
        await pose('vertical');
        const [vx,vy,,dy] = await transform();
        assert(vy>vx && dy>0 && dy<=8);
        await checkContent('height');
        await page.mouse.up();
        await page.waitForFunction(()=>!document.querySelector('.press-scene [style*="--press-transform"]'));
        assert(await save.isVisible(), 'releasing off the mouse target must not save');
        assert.deepEqual(await save.locator('.neo-material-label').boundingBox(),label);
        assert.deepEqual(await optics(),before);
        await button('Mouse').click();
        await page.getByLabel('Stretch enabled').uncheck();
        await page.getByLabel('Track pointer').uncheck();
        // Blazor Server applies the checkbox value to the inherited gesture
        // settings asynchronously. A new press samples it only at contact.
        await page.waitForFunction(el=>getComputedStyle(el).getPropertyValue('--press-track').trim()==='0',
            await save.elementHandle());
        await hold('mouse');
        await page.mouse.move(x+45,y);
        await page.waitForTimeout(200);
        const still = await transform();
        assert(still[0]<growth && still[0]>1);
        assert.deepEqual(still,[still[0],still[0],0,0]);
        assert.equal(await face.evaluate(el=>el.style.getPropertyValue('--glass-contact-x')),'50%');
        await page.mouse.up();
        await button('Saved').waitFor();
        await button('Reset interactions').click();
        await page.getByRole('checkbox',{name:'Stretch enabled',checked:true}).waitFor();
        await page.emulateMedia({reducedMotion:'reduce'});
        await button('Saved').focus();
        await page.keyboard.down('Space');
        await page.waitForSelector('[data-pressed]');
        assert.equal(await page.locator('[data-pressed] .neo-glass-surface').evaluate(el=>getComputedStyle(el).transform),'none');
        assert.equal(await button('Saved').locator('.neo-material-label').evaluate(el=>getComputedStyle(el).transform),'none');
        await page.keyboard.up('Space');
        await save.waitFor();
        assert(await save.evaluate(el=>document.activeElement===el));
        await button('Next stop').press('Enter');
        await page.getByText('Harbor Point').waitFor();
        await button('Frosted').click();
        await face.waitFor({state:'detached'});
        await button('Liquid').click();
        await face.locator('.neo-glass-surface').waitFor();
        await page.getByRole('link',{name:'Materials',exact:true}).click();
        await page.waitForSelector('.neo-glass-pill[data-glass-ready]');
        await page.getByRole('link',{name:'Interactions'}).click();
        await page.waitForSelector('.press-scene [data-glass-ready]');
        assert.equal(await page.locator('.press-scene [data-pressed]').count(),0);
        assert.deepEqual(errors,[]);
    } finally { await browser.close(); }
});

test('phone can switch stops, cancel a stretch and keep the real button usable',async()=>{
    const browser = await launch();
    try {
        const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
        await page.goto(url.href);
        await page.waitForSelector('.press-scene [data-glass-ready]');
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        const next = page.getByRole('button',{name:'Next stop'});
        await next.tap();
        await page.getByText('Harbor Point').waitFor();
        await page.getByLabel('Free drag').check();
        await page.locator('[data-free-drag=true]').waitFor();
        await page.waitForTimeout(150);
        await page.waitForFunction(()=>!document.querySelector('.press-scene [style*="--press-transform"]'));
        const rect = await next.boundingBox();
        const icon = next.locator('.neo-material-label svg');
        const originalIcon = await icon.boundingBox();
        const pointer = (type, dy=0) => next.dispatchEvent(type,{
            pointerType:'touch',pointerId:7,isPrimary:true,button:0,
            clientX:rect.x+24,clientY:rect.y+24+dy
        });
        await pointer('pointerdown');
        await pointer('pointermove',65);
        await page.waitForFunction(el=>{
            const m = new DOMMatrix(getComputedStyle(el.querySelector('.neo-glass-surface')).transform);
            return m.d>m.a && m.f>0;
        },await next.elementHandle());
        await page.waitForFunction(([icon,original])=>icon.getBoundingClientRect().height>original.height*1.15,
            [await icon.elementHandle(),originalIcon]);
        assert.deepEqual(await next.boundingBox(),rect);
        await pointer('pointercancel');
        await page.waitForSelector('[data-pressed]',{state:'detached'});
        await page.waitForFunction(()=>!document.querySelector('.press-scene [style*="--press-transform"]'));
        assert.deepEqual(await icon.boundingBox(),originalIcon);
        await next.tap();
        await page.getByText('Pine Island').waitFor();
    } finally { await browser.close(); }
});
