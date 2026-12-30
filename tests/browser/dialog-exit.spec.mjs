import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const url=process.env.NEOUI_TEST_URL??'http://localhost:5198';
let browser;
before(async()=>{browser=await chromium.launch({channel:process.env.NEOUI_BROWSER_CHANNEL??'msedge',headless:true});});
after(async()=>browser?.close());

async function fixture(run,prepare) {
    const page=await browser.newPage(),errors=[];
    page.setDefaultTimeout(10000);
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
    try {
        await prepare?.(page);
        await page.goto(url+'/?dialogexit=true');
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
