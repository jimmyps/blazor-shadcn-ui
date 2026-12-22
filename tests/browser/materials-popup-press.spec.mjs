import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';

const host=process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179';
const launch=()=>process.env.NEOUI_WEBKIT==='1' ? webkit.launch({executablePath:webkit.executablePath()}) :
    chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});

test('Liquid transfers a held press into the positioned popup and settles once',async()=>{
    const browser=await launch();
    try {
        const page=await browser.newPage({viewport:{width:1024,height:880}});
        page.setDefaultTimeout(12000);
        const errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        await page.addInitScript(()=>{
            // Record the first painted shape before the press spring advances.
            window.transfers=[];
            const animate=Element.prototype.animate;
            Element.prototype.animate=function(...args){
                const a=animate.apply(this,args);
                const panel=this.closest('.material-popup,.note-popup');
                if(!panel || !this.matches('.material-sheet,.note-menu')) return a;
                const trigger=document.querySelector('[aria-controls="'+panel.id+'"]');
                const rect=trigger.getBoundingClientRect();
                const pose=()=>new DOMMatrix(getComputedStyle(trigger).getPropertyValue('--press-transform') || undefined);
                const {a:sx,d:sy,e:dx,f:dy}=pose();
                const sheet=this.getBoundingClientRect();
                const log={sx,dx,width:rect.width*sx,height:rect.height*sy,
                    x:rect.x+rect.width/2+dx,y:rect.y+rect.height/2+dy,
                    sheet:sheet.toJSON(),scales:[]};
                window.transfers.push(log);
                function sample(){
                    log.scales.push(pose().a);
                    if(trigger.style.getPropertyValue('--press-transform')) requestAnimationFrame(sample);
                    else log.done=true;
                }
                sample();
                return a;
            };
        });
        const press=async (trigger,child=false)=>{
            const before=await trigger.boundingBox();
            const x=before.x+before.width/2,y=before.y+before.height/2;
            const index=await page.evaluate(()=>window.transfers.length);
            await page.mouse.move(x,y);
            await page.mouse.down();
            await page.mouse.move(x+14,y+2);
            // WebKit may still be uploading the initial artwork when the
            // control becomes visible. Wait for an actual stretched frame.
            if (child) await page.waitForFunction(i=>window.transfers.length>i,index);
            else await page.waitForFunction(el=>{
                const pose=el.style.getPropertyValue('--press-transform');
                return pose && new DOMMatrix(pose).e>.45;
            },await trigger.elementHandle());
            await page.mouse.up();
            await page.waitForFunction(i=>window.transfers[i]?.done,index);
            const records=await page.evaluate(()=>window.transfers);
            assert.equal(records.length,index+1);
            const t=records[index], r=t.sheet;
            const near=(a,b)=>assert.ok(Math.abs(a-b)<1,JSON.stringify(t));
            assert.ok(t.sx>1.005 && t.dx>.1,JSON.stringify(t));
            near(r.height,t.height);
            if(child) {
                near(r.y+r.height/2,t.y);
                near(r.x<t.x ? r.right : r.left,t.x+(r.x<t.x ? -1 : 1)*t.width/2);
            } else {
                near(r.width,t.width);
                near(r.x+r.width/2,t.x);
                near(r.y<t.y ? r.bottom : r.top,t.y+(r.y<t.y ? -1 : 1)*t.height/2);
            }
            assert.ok(t.scales.every((v,i)=>v>=1 && (!i || v<=t.scales[i-1]+.00001)),JSON.stringify(t));
            assert.equal(t.scales.at(-1),1);
            assert.deepEqual(await trigger.boundingBox(),before);
            assert.equal(await trigger.evaluate(el=>el.hasAttribute('data-pressed') || !!el.querySelector('[data-pressed]')),false);
        };
        const close=async trigger=>{
            await page.keyboard.press('Escape');
            await page.waitForFunction(el=>el===document.activeElement && el.getAttribute('aria-expanded')==='false',
                await trigger.elementHandle());
        };
        await page.goto(host+'/experiments/glass/materials/');
        await page.waitForSelector('.material-trigger [data-glass-ready]');
        for(const name of ['trip-select','trip-menu','trip-details']) {
            const trigger=page.locator('[data-popup="'+name+'"]');
            await press(trigger);
            await close(trigger);
        }
        // The very first contact must work while the optional optics
        // module is still downloading on a cold visit to Notes.
        let resume;
        const pending=new Promise(resolve=>{ resume=resolve; });
        // Server's import map resolves the module to a fingerprinted asset.
        const optics = /\/glass\/glass(?:\.[\w-]+)?\.js(?:\?.*)?$/;
        const requested = page.waitForRequest(optics);
        await page.route(optics,async route=>{ await pending; await route.continue(); });
        await page.goto(host+'/experiments/glass/notes/');
        const more=page.locator('.note-more[data-state]');
        await more.waitFor();
        await page.waitForFunction(()=>window.FloatingUIDOM!=null);
        await requested;
        assert.equal(await page.evaluate(()=>!!customElements.get('neo-lab-edge')),false);
        try { await press(more); } finally { resume(); }
        await page.waitForFunction(()=>!!customElements.get('neo-lab-edge'));
        const row=page.getByRole('menuitem',{name:'Recent Notes'});
        await press(row,true);
        await close(row);
        await close(more);
        await page.waitForSelector('.note-return',{state:'detached'});
        assert.equal(await page.locator('[data-pressed],[style*="--press-transform"]').count(),0);
        assert.deepEqual(errors,[]);
    } finally {await browser.close();}
});

test('reopening during return retains the visible shape and text opacity',async()=>{
    const browser=await launch();
    try {
        const page=await browser.newPage({viewport:{width:1100,height:850}});
        page.setDefaultTimeout(16000);
        await page.addInitScript(()=>{
            const animate=Element.prototype.animate;
            Element.prototype.animate=function(...args){
                const a=animate.apply(this,args);
                if(this.closest('.material-flight,.note-return') || window.freezeOpening) a.pause();
                return a;
            };
        });
        for(const [route,button,panel,closing] of [
            ['materials','[data-popup=trip-menu]','.trip-menu[data-state=open]','.material-flight'],
            ['notes','.note-more','.note-popup[data-state=open] .note-frame','.note-return']
        ]) {
            await page.goto(host+'/experiments/glass/'+route+'/');
            await page.waitForFunction(()=>window.FloatingUIDOM!=null);
            const trigger=page.locator(button+'[data-state]');
            await trigger.press('Enter');
            const menu=page.locator(panel);
            await menu.waitFor();
            await menu.evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished)));
            await page.keyboard.press('Escape');
            const ghost=page.locator(closing);
            const before=await ghost.evaluate(el=>{
                for(const a of el.getAnimations({subtree:true})) a.currentTime=a.effect.getTiming().duration*.25;
                window.freezeOpening=true;
                return [(el.querySelector('.note-menu') ?? el).getBoundingClientRect().height,
                    +getComputedStyle(el.querySelector('.material-return-labels,.note-rows')).opacity];
            });
            assert.ok(before[1]>0 && before[1]<1);
            await trigger.press('Enter');
            const after=await menu.evaluate(el=>[
                el.querySelector('.material-sheet,.note-menu').getBoundingClientRect().height,
                +getComputedStyle(el.querySelector('.note-rows') ?? el.firstElementChild).opacity
            ]);
            assert.ok(Math.abs(before[0]-after[0])<1,JSON.stringify({before,after}));
            assert.ok(Math.abs(before[1]-after[1])<.01,JSON.stringify({before,after}));
            assert.equal(await ghost.count(),0);
            await page.emulateMedia({reducedMotion:'reduce'});
            await page.waitForFunction(el=>!el.getAnimations({subtree:true}).length,await menu.elementHandle());
            await page.keyboard.press('Escape');
            await menu.waitFor({state:'hidden'});
            assert.equal(await ghost.count(),0);
            await page.emulateMedia({reducedMotion:'no-preference'});
        }
    } finally {await browser.close();}
});
