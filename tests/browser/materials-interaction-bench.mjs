// Warm interactions on the shared Liquid demo. See docs/experiments/glass-interactions.md.
import assert from 'node:assert/strict';
import {createServer, connect} from 'node:net';
import {once} from 'node:events';
import {chromium} from 'playwright';

const trials = Number(process.env.MATERIAL_TRIALS ?? 5);
const delays = (process.env.MATERIAL_RTT ?? '0,50,100,200').split(',').map(Number);
assert(Number.isInteger(trials) && trials>0 && delays.every(d=>Number.isInteger(d) && d>=0));

// Delay both directions of the live SignalR socket as well as HTTP. DevTools
// HTTP throttling alone would miss Blazor's persistent WebSocket. Never forward
// off the local machine. Load the app and establish its circuit before shaping.
async function relay(origin) {
    const url = new URL(origin);
    assert.equal(url.protocol,'http:');
    assert.equal(url.hostname,'127.0.0.1');
    const sockets = new Set();
    let latency = 0;
    const server = createServer({allowHalfOpen:true},client=>{
        const upstream = connect({host:url.hostname,port:Number(url.port),allowHalfOpen:true});
        function pipe(from,to) {
            sockets.add(from);
            from.setNoDelay();
            from.on('error',()=>{from.destroy();to.destroy();});
            from.on('close',()=>sockets.delete(from));
            let next = 0;
            // Prevent a newly lowered delay from overtaking already queued bytes.
            function schedule(work) {
                const now = performance.now();
                next = Math.max(next,now+latency/2);
                if (next<=now) work();
                else setTimeout(work,Math.ceil(next-now));
            }
            from.on('data',chunk=>schedule(()=>{if (!to.destroyed) to.write(chunk);}));
            from.on('end',()=>schedule(()=>to.end()));
        }
        pipe(client,upstream);
        pipe(upstream,client);
    });
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    return {
        origin:'http://127.0.0.1:'+server.address().port,
        setRTT(ms) { latency=ms; },
        close() { for (const s of sockets) s.destroy(); server.close(); }
    };
}

// Capture in the page clock. Playwright locator waits and Node communication
// are outside the interval. A .NET-rendered marker reports the bound value.
function instrument() {
    // In P6e focus could arrive before the Blazor menu keyboard handler.
    // A negative listener offset means the handler was already registered.
    const listening = new WeakMap();
    const add=HTMLElement.prototype.addEventListener;
    HTMLElement.prototype.addEventListener=function(type,...args) {
        const result=add.call(this,type,...args);
        if (type==='keydown' && this.matches('[role=menu]')) listening.set(this,performance.now());
        return result;
    };
    window.keyboardReady=()=>listening.get(document.activeElement?.closest('[role=menu]'));
    const read = selector=>document.querySelector(selector);
    const visible = selector=>{
        const item=read(selector);
        if (!item?.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})) return false;
        const b=item.getBoundingClientRect();
        return b.width>0 && b.height>0 && b.right>0 && b.bottom>0 && b.top<innerHeight && b.left<innerWidth;
    };
    window.measureAction = ({kind,value})=>{
        const trigger=()=>read('.store-settings [role=combobox]');
        const bound=()=>read('[data-orders]').dataset;
        const checks={
            toggle:{local:()=>read('#store-orders').getAttribute('aria-checked')===value,
                    bound:()=>bound().orders.toLowerCase()===value},
            input:{local:()=>read('#store-name').value===value,bound:()=>bound().name===value},
            select:{local:()=>visible('[role=listbox] [role=option]')},
            choose:{local:()=>trigger().textContent.includes(value),bound:()=>bound().schedule===value},
            dialogOpen:{local:()=>visible('[role=dialog][data-state=open]') &&
                document.body.style.overflow==='hidden' && document.activeElement.closest('[role=dialog]')},
            dialogEscape:{local:()=>document.body.style.overflow!=='hidden' &&
                document.activeElement===window.dialogOpener && !read('[role=dialog][data-state=open]')},
            menu:{local:()=>visible('[role=menu] [role=menuitem]')},
            escape:{local:()=>read('[aria-label="Store profile"]').getAttribute('aria-expanded')==='false'}
        }[kind];
        const result={};
        window.actionResult=null;
        const event=kind==='escape'||kind==='dialogEscape'?'keydown':kind==='input'?'input':'pointerdown';
        window.addEventListener(event,()=>{
            const start=window.actionStart=performance.now();
            const observer=new MutationObserver(sample);
            let frame;
            function sample() {
                const elapsed=performance.now()-start;
                for (const [name,ready] of Object.entries(checks)) {
                    if (!(name in result) && ready()) result[name]=+(performance.now()-start).toFixed(1);
                }
                if (Object.keys(result).length===Object.keys(checks).length || elapsed>10000) {
                    observer.disconnect();
                    cancelAnimationFrame(frame);
                    window.actionResult={...result,timeout:elapsed>10000};
                }
            }
            function tick() {frame=requestAnimationFrame(tick);sample();}
            observer.observe(document.body,{subtree:true,childList:true,attributes:true,characterData:true});
            tick();
        },{once:true,capture:true});
    };
}

async function measure(page,kind,action,value) {
    await page.evaluate(args=>window.measureAction(args),{kind,value});
    await action();
    await page.waitForFunction(()=>window.actionResult,null,{timeout:14000});
    const {timeout,...times}=await page.evaluate(()=>window.actionResult);
    assert(!timeout,kind+' timeout '+JSON.stringify(times));
    return times;
}
const wait = ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function settings(page,rtt,i) {
    // The component renders before the Browser controller initializes its ARIA state.
    await page.waitForFunction(()=>{
        const saved=document.querySelector('[data-orders]').dataset;
        return document.querySelector('#store-orders').getAttribute('aria-checked')===saved.orders.toLowerCase()
            && document.querySelector('#store-name').value===saved.name
            && document.querySelector('.store-settings [role=combobox]').textContent.includes(saved.schedule);
    });
    const on = (await page.locator('#store-orders').getAttribute('aria-checked'))==='false';
    const toggle=await measure(page,'toggle',()=>page.locator('#store-orders').click(),String(on));
    const name='Northlight '+i;
    const input=await measure(page,'input',()=>page.locator('#store-name').fill(name),name);
    const trigger=page.locator('.store-settings [role=combobox]');
    const next=(await trigger.innerText()).includes('Daily')?'Weekly':'Daily';
    const select=await measure(page,'select',()=>trigger.click());
    const option=page.getByRole('option',{name:next,exact:true});
    await option.waitFor();
    await wait(200+rtt);
    const choose=await measure(page,'choose',()=>option.click(),next);
    await page.locator('[role=listbox]').waitFor({state:'hidden'});
    await wait(200+rtt);
    assert.equal(await page.locator('#store-orders').isChecked(),on);
    assert.equal(await page.locator('#store-name').inputValue(),name);
    assert((await trigger.innerText()).includes(next));
    return {toggle,input,select,choose};
}

async function application(page,rtt) {
    const trigger=page.getByRole('button',{name:'Store profile'});
    const menu=await measure(page,'menu',()=>trigger.click());
    await page.getByRole('menuitem',{name:'Notifications'}).waitFor();
    await page.waitForFunction(()=>document.activeElement?.closest('[role=menu]'));
    if (await page.locator('[data-interaction=Blazor]').count()) {
        await page.waitForFunction(()=>window.keyboardReady());
        menu.listener=await page.evaluate(()=>+(window.keyboardReady()-window.actionStart).toFixed(1));
    }
    await wait(200);
    const escape=await measure(page,'escape',()=>page.keyboard.press('Escape'));
    await page.locator('[role=menu]').waitFor({state:'hidden'});
    await wait(200+rtt);
    const restored=await page.waitForFunction(()=>document.activeElement===document.querySelector('[aria-label="Store profile"]'),
        null,{timeout:1000}).then(()=>true,e=>{if (e.name==='TimeoutError') return false;throw e;});
    return {menu,escape,restored};
}

// Details has no application callbacks. In Browser mode even a delayed
// Server circuit should never be required to complete this entire sequence.
async function dialogs(page) {
    const trigger=page.getByRole('button',{name:'Details',exact:true});
    await trigger.evaluate(el=>window.dialogOpener=el);
    const dialogOpen=await measure(page,'dialogOpen',()=>trigger.click());
    const panel=page.getByRole('dialog',{name:'After the rain',exact:true});
    await panel.waitFor();
    await panel.evaluate(el=>Promise.allSettled(el.getAnimations().map(a=>a.finished)));
    const dialogEscape=await measure(page,'dialogEscape',()=>page.keyboard.press('Escape'));
    await page.locator('[role=dialog]:visible').waitFor({state:'hidden'});
    return {dialogOpen,dialogEscape};
}

// A separate full-range scroll per latency level. Record outbound frames
// independently so a SignalR heartbeat cannot be mistaken for a lens draw.
async function scroll(page) {
    return page.locator('.application-scroll').evaluate(async el=>{
        const face=el.querySelector('header [data-neo-chrome=appbar] neo-material-face');
        const renderer=face.dataset.glassRenderer;
        const travel=el.scrollHeight-el.clientHeight;
        const frame=()=>new Promise(requestAnimationFrame);
        let last=await frame(),switches=0;
        const gaps=[];
        for (let i=1;i<=24;i++) {
            el.scrollTop=Math.round(travel*(1-Math.abs(1-i/12)));
            const now=await frame();
            if (face.dataset.glassRenderer!==renderer || face.dataset.glassMode!=='enhanced') switches++;
            if (i===12 && Math.abs(el.scrollTop-travel)>1) throw Error('Missed end of scroll');
            gaps.push(+(now-last).toFixed(1));
            last=now;
        }
        return {travel,renderer,switches,gaps};
    });
}
const samples=[],scrolls=[];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
async function run(host,mode) {
    const proxy=await relay(host==='Server'?process.env.NEOUI_SERVER_URL:process.env.NEOUI_WASM_URL);
    const page=await browser.newPage({viewport:{width:1100,height:820}});
    page.setDefaultTimeout(25000);
    const errors=[];
    let circuit=false, outgoing=0;
    page.on('websocket',socket=>{
        if (socket.url().includes('/_blazor')) {
            circuit=true;
            socket.on('framesent',()=>outgoing++);
        }
    });
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error' && /Unhandled exception|circuit|disconnect/i.test(m.text())) errors.push(m.text());});
    await page.route('**/*',route=>new URL(route.request().url()).origin===proxy.origin?route.continue():route.abort());
    await page.addInitScript(instrument);
    try {
        console.error(host,mode,'loading');
        await page.goto(proxy.origin+'/experiments/neoui/benchmark?preset=liquid&interaction='+mode.toLowerCase(),{timeout:90000});
        await page.locator('[data-host="'+host+'"][data-interaction="'+mode+'"]').waitFor({timeout:90000});
        await page.locator('[data-variant=Liquid] .store-bar [data-glass-renderer]').first().waitFor();
        assert.equal(circuit,host==='Server');
        const scene=page.locator('main > label select');
        for (const workload of (process.env.MATERIAL_WORKLOADS??'application,settings').split(',')) {
            proxy.setRTT(0);
            if (await scene.inputValue()!==workload) await scene.selectOption(workload);
            await page.locator('[data-scenario="'+workload+'"]').waitFor();
            await page.evaluate(()=>document.fonts.ready);
            await wait(650);
            const execute={application,settings,dialogs}[workload];
            assert(execute,'Unknown workload');
            if (workload==='dialogs' && mode==='Browser')
                await page.locator('[role=dialog][data-neo-dialog-ready]').first().waitFor({state:'attached'});
            console.error(host,mode,workload,'warm-up');
            await execute(page,0,'warm');
            if (workload==='settings') {
                assert.equal(await page.locator('#store-orders[data-neo-field-item]').count(),mode==='Browser'?1:0);
                assert.equal(await page.locator('[data-neo-browser-content]').count()>0,mode==='Browser');
            }
            const sequence = mode==='Browser'?[...delays].reverse():delays;
            for (const rtt of sequence) {
                proxy.setRTT(rtt);
                const probe=await page.evaluate(async()=>{
                    const t=performance.now();
                    const resp=await fetch('/_content/NeoUI.Demo.Shared/glass/positioning.js',{cache:'no-store'});
                    if(!resp.ok) throw Error('HTTP probe failed');
                    await resp.arrayBuffer();
                    return +(performance.now()-t).toFixed(1);
                });
                assert(probe>=rtt-3,'Latency proxy bypassed');
                if (workload==='application') {
                    await wait(300+2*rtt);
                    const before=outgoing;
                    const sweep=await scroll(page);
                    const frames=outgoing-before;
                    assert(sweep.travel>600 && sweep.renderer==='native-svg-backdrop' && sweep.switches===0);
                    scrolls.push({host,mode,rtt,frames,...sweep});
                }
                const start=outgoing;
                for (let i=0;i<trials;i++) {
                    const before=outgoing;
                    const data=await execute(page,rtt,rtt+'-'+i);
                    if (workload==='dialogs') data.frames=outgoing-before;
                    const row={host,mode,workload,rtt,probe,i,...data};
                    samples.push(row);
                    console.error(JSON.stringify(row));
                    assert.deepEqual(errors,[]);
                }
                if (host==='Server' && !(workload==='dialogs' && mode==='Browser')) assert(outgoing>start,'Expected SignalR activity');
            }
        }
    } catch(e) {
        console.error('Browser errors',errors,await page.evaluate(()=>[document.body.innerText.slice(0,230),
            document.activeElement?.outerHTML.slice(0,180),window.actionResult, document.querySelector('#store-orders')?.getAttribute('aria-checked'), document.querySelector('[data-orders]')?.outerHTML]).catch(()=>null));
        throw e;
    } finally {
        proxy.setRTT(0);
        await page.close();
        proxy.close();
    }
}
try {
    for (const host of (process.env.MATERIAL_HOSTS??'Server,WebAssembly').split(',')) {
        for (const mode of (process.env.MATERIAL_MODES??'Blazor,Browser').split(',')) await run(host,mode);
    }
    console.log(JSON.stringify({version:browser.version(),trials,delays,samples,scrolls}));
} finally {await browser.close();}
