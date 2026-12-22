// Run against each build separately. This measures the CSS pose sampled by
// rAF, not input-to-display latency. No DevTools tracing or pixel readback.
import {chromium, webkit} from 'playwright';

const url = new URL('/experiments/glass/interactions/?demo=selection',
    process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179');
const wk = process.env.NEOUI_WEBKIT === '1';
const browser = wk ? await webkit.launch({executablePath:webkit.executablePath()}) :
    await chromium.launch({executablePath:process.env.CHROMIUM || undefined, args:['--enable-unsafe-swiftshader']});
try {
    const page = await browser.newPage({viewport:{width:1240,height:850},deviceScaleFactor:1.5});
    await page.goto(url.href);
    await page.waitForSelector('.stop-nav[data-selection-ready]');
    await page.waitForTimeout(500);
    const nav = page.locator('.stop-nav');
    const r = await nav.boundingBox();
    const x = Math.round(r.x+60), y = Math.round(r.y+r.height/2);
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+8,y);
    await page.waitForTimeout(600);
    const result = await nav.evaluate(async (bar,{x,y})=>{
        const face=bar.querySelector('.neo-glass-active');
        const half=face.offsetWidth/2, origin=bar.querySelector('a').offsetLeft+half;
        const next=()=>new Promise(requestAnimationFrame);
        const frames=[], errors=[], steps=90;
        const rect=Element.prototype.getBoundingClientRect, set=Element.prototype.setAttribute;
        let reads=0, writes=0;
        Element.prototype.getBoundingClientRect=function(){reads++;return rect.call(this)};
        Element.prototype.setAttribute=function(...args){
            if(this instanceof SVGElement)writes++;
            return set.apply(this,args);
        };
        try {
            let t=await next();
            for(let i=0;i<steps;i++){
                const dx=8+Math.abs(40-(i+40)%80)*4.8;
                bar.dispatchEvent(new PointerEvent('pointermove',{
                    bubbles:true,pointerId:1,isPrimary:true,clientX:x+dx,clientY:y,buttons:1
                }));
                const now=await next();
                frames.push(now-t);
                t=now;
                const center=new DOMMatrix(face.style.transform).e+half;
                errors.push(Math.abs(center-origin-dx));
            }
        } finally {
            Element.prototype.getBoundingClientRect=rect;
            Element.prototype.setAttribute=set;
        }
        const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)];
        return {renderer:bar.dataset.glassRenderer,rectReadsPerFrame:reads/steps,svgWritesPerFrame:writes/steps,
            medianOffsetPx:median(errors),medianGapMs:median(frames),p95GapMs:frames[Math.floor(.95*steps)]};
    },{x,y});
    await page.mouse.up();
    console.log(result);
} finally { await browser.close(); }
