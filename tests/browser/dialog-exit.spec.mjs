import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const url=process.env.NEOUI_TEST_URL??'http://localhost:5198';
let browser;
before(async()=>{browser=await chromium.launch({channel:process.env.CHROMIUM?undefined:process.env.NEOUI_BROWSER_CHANNEL??'msedge',executablePath:process.env.CHROMIUM,headless:true});});
after(async()=>browser?.close());

async function fixture(run,prepare,query='dialogexit') {
    const page=await browser.newPage(),errors=[];
    page.setDefaultTimeout(10000);
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
    try {
        await prepare?.(page);
        await page.goto(url+'/?'+query+'=true');
        await page.locator('[data-testid="test-host-ready"][data-ready="true"]').waitFor({state:'attached'});
        await run(page);
        // A failed render ends the circuit, so later page updates stop.
        const count=Number(await page.getByTestId('renders').textContent());
        await page.getByRole('button',{name:'Render page',exact:true}).click();
        await page.getByTestId('renders').filter({hasText:new RegExp(`^${count+1}$`)}).waitFor();
        assert.deepEqual(errors,[]);
    } finally { await page.close(); }
}

const cases=[
    ['dialog','Open dialog','dialog','Edit Ada',page=>page.getByRole('button',{name:'Done',exact:true}).click()],
    ['dialog, clearing the model directly','Open dialog','dialog','Edit Ada',page=>page.getByRole('button',{name:'Clear model',exact:true}).click()],
    ['dialog, Escape','Open dialog','dialog','Edit Ada',page=>page.keyboard.press('Escape')],
    ['alert','Open alert','alertdialog','Delete Ada',page=>page.getByRole('button',{name:'Keep',exact:true}).click()],
];
for(const [name,opener,role,title,dismiss] of cases) {
    test(`closing keeps the last content when its model is cleared: ${name}`,()=>fixture(async page=>{
        // Reopen once: the next model must render again after the held exit.
        for(let i=0;i<2;i++) {
            await page.getByRole('button',{name:opener,exact:true}).click();
            const panel=page.locator(`[role=${role}]`);
            await panel.getByText(title,{exact:true}).waitFor();
            // Escape is handled inside the panel, once the focus trap is ready.
            await page.waitForFunction(role=>document.querySelector(`[role=${role}]`)?.contains(document.activeElement),role);
            // Pause the exit once it starts so the closing frame can be read reliably.
            await page.addStyleTag({content:`[role=${role}][data-state=closed]{animation-play-state:paused!important}`});
            await dismiss(page);
            const closing=page.locator(`[role=${role}][data-state=closed]`);
            await closing.waitFor();
            assert.match(await closing.textContent(),new RegExp(title));
            await closing.evaluate(el=>el.getAnimations().forEach(animation=>animation.finish()));
            await closing.waitFor({state:'detached'});
        }
    }));
}

test('a dialog still closes when the cached module has no exit helper',()=>fixture(async page=>{
    await page.getByRole('button',{name:'Open dialog',exact:true}).click();
    await page.getByRole('button',{name:'Done',exact:true}).click();
    await page.locator('[role=dialog]').waitFor({state:'detached'});
},page=>page.route('**/js/primitives/dialog.js',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace('export async function waitForExit','async function waitForExit')});
})));

for(const kind of ['drawer','sheet']) {
    test(`${kind} releases its scroll lock once when disposal overlaps close`,()=>fixture(async page=>{
        const button=name=>page.getByRole('button',{name,exact:true});
        await button('Open '+kind).click();
        await page.waitForFunction(()=>document.body.style.overflow==='hidden');
        await button('Dismiss '+kind).click();
        await page.waitForFunction(()=>window.unlockCount===1);
        await button('Unmount panels').click();
        await page.getByTestId('unmounted').waitFor();
        await page.evaluate(()=>window.releaseLock());
        await page.waitForFunction(()=>document.body.style.overflow!=='hidden');
        assert.equal(await page.evaluate(()=>window.unlockCount),1);
    },page=>page.route('**/js/primitives/portal.js',async route=>{
        const response=await route.fetch();
        // Hold the real unlock until the component has left the render tree.
        const body=(await response.text()).replace('export function lockBodyScroll() {',`
            export function lockBodyScroll() {
                const lock=realLock();
                window.unlockCount=0;
                const pending=new Promise(resolve=>window.releaseLock=resolve);
                return {async apply() {
                    window.unlockCount++;
                    await pending;
                    lock.apply();
                }};
            }
            function realLock() {`);
        await route.fulfill({response,body});
    })));
}

const browserDialog = run => fixture(async page => {
    await page.waitForFunction(()=>document.querySelectorAll('[data-neo-dialog-ready]').length===3);
    const button=name=>page.getByRole('button',{name,exact:true});
    const state=async(name,locked)=>{
        await page.waitForFunction(({name,locked})=>
            document.activeElement?.textContent?.trim()===name &&
            (document.body.style.overflow==='hidden')===locked,{name,locked});
    };
    await run(page,button,state);
},null,'dialogbrowser');

test('Browser nested alert retains the parent lock and restores the exact trigger',()=>browserDialog(async(page,button,state)=>{
    await button('Open editor').click();
    await page.getByLabel('Draft').fill('Preserved');
    await page.keyboard.press('Shift+Tab');
    await state('Done',true);
    await button('Discard').click();
    await state('Keep editing',true);
    await page.mouse.click(4,4);
    await state('Keep editing',true);
    await page.keyboard.press('Escape');
    await state('Discard',true);
    assert.equal(await page.getByLabel('Draft').inputValue(),'Preserved');
    await button('Done').click();
    await state('Open editor',false);
    await page.getByTestId('changes').getByText('parent+,child+,child-,parent-',{exact:true}).waitFor();
}));

test('Browser Escape policy, immediate reopen and removal release exactly the live lock',()=>browserDialog(async(page,button,state)=>{
    const opener=button('Open locked');
    await opener.click();
    await page.keyboard.press('Escape');
    await state('Close locked',true);
    // No .NET acknowledgement or animation frame between these commands.
    const result=await opener.evaluate(trigger=>{
        document.activeElement.click();
        const unlocked=document.body.style.overflow!=='hidden';
        trigger.click();
        return [unlocked,document.body.style.overflow,document.activeElement.textContent.trim()];
    });
    assert.deepEqual(result,[true,'hidden','Close locked']);
    await page.waitForTimeout(450);
    await state('Close locked',true);
    await button('Toggle mount').evaluate(el=>el.click());
    await page.waitForFunction(()=>!document.querySelector('[data-neo-dialog-ready]') && document.body.style.overflow!=='hidden');
}));

test('Browser command closes both portals together and ignores old exits',()=>browserDialog(async(page,button,state)=>{
    await button('Open editor').click();
    await button('Discard').click();
    await page.getByTestId('changes').getByText('parent+,child+',{exact:true}).waitFor();
    await page.addStyleTag({content:'[aria-modal=true][data-state=closed]{animation-play-state:paused!important}'});
    await button('Close both').click();
    await state('Open editor',false);
    const pair=page.locator('[aria-modal=true][data-state=closed]:not([hidden])');
    assert.equal(await pair.count(),2);
    assert.ok(await pair.evaluateAll(panels=>panels.every(p=>p.inert)));
    await pair.evaluateAll(panels=>panels.forEach(p=>p.getAnimations().forEach(a=>a.finish())));
    await page.waitForFunction(()=>!document.querySelector('[aria-modal=true]:not([hidden])'));
}));

test('Browser dialog stays local while the Server binding is pending', {
    skip: process.env.NEOUI_TEST_RENDERER === 'wasm'
},()=>browserDialog(async(page,button,state)=>{
    // Hold outbound messages on the established test circuit, then flush
    // them in order so the binding and the next render can be checked.
    await page.evaluate(()=>{
        const send=WebSocket.prototype.send, pending=[];
        WebSocket.prototype.send=function(data){pending.push(()=>send.call(this,data));};
        window.resumeCircuit=()=>{
            WebSocket.prototype.send=send;
            pending.forEach(flush=>flush());
            return pending.length;
        };
    });
    await button('Open editor').click();
    await page.getByLabel('Draft').waitFor();
    await page.keyboard.press('Escape');
    await state('Open editor',false);
    assert.equal(await page.getByTestId('changes').textContent(),'');
    assert.ok(await page.evaluate(()=>window.resumeCircuit())>0);
    await page.getByTestId('changes').getByText('parent+,parent-',{exact:true}).waitFor();
    await state('Open editor',false);
    await page.waitForFunction(()=>!document.querySelector('[aria-modal=true]:not([hidden])'));
}));
