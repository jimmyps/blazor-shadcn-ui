import {chromium} from 'playwright';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const files = 'demo/NeoUI.Demo.Shared/wwwroot/glass/';
const root = fileURLToPath(new URL('../../',import.meta.url));
const fixture = `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><title>Glass material comparison</title>
<style>
body{margin:0;--paper:#f8f9f0;--ink:#172928;--glass-rim:80%;font-family:Arial,sans-serif}
#scene {position:relative;width:100%;height:1450px;background:#bae2de}
img {width:100%;height:100%;object-fit:cover;display:block}
body .plate {position:fixed;display:block;isolation:isolate;box-sizing:border-box;padding:0;border-radius:999px}
.line {position:absolute;left:0;width:100%;font:bold 72px/1 Arial;color:#132c4d;white-space:nowrap;overflow:hidden;letter-spacing:1px}
.line:nth-child(odd){color:#fff4d7}
</style>
<div id="scene"><img src="/live/landscape.svg"></div>
<script>
const [name,mode,count]=location.search.slice(1).split('-');
const scene=document.getElementById("scene");
const picture=scene.firstElementChild;
if(mode==='image')picture.dataset.glassBackdrop='';

if(mode!=='image') {
 for(let i=0;i<14;i++){
  const line=document.createElement('div');line.className='line';
  line.style.top=(100*i+20)+'px';line.textContent='Coast '+(i+1)+'  /  Waves  •  Field notes  /  Journey';
  scene.append(line);
 }
}
const hosts=[],height=+count===1?58:52,width=+count===1?464:208;
for(let i=0;i<+count;i++){
 const host=document.createElement('div');host.className="plate";
 const x=+count===1?368:88+(i%4)*272,y=+count===1?540:270+Math.floor(i/4)*230;
 Object.assign(host.style,{top:y+'px',left:x+'px',width:width+'px',height:height+'px'});
 document.body.append(host);hosts.push(host);
}

</script>
<script type="module">
const dir = name==='baseline' ? '/old/' : '/live/';
const css=document.createElement('link');
css.rel='stylesheet';
css.href=dir+'glass.css';
await new Promise(resolve=>{css.onload=resolve;document.head.append(css)});
await picture.decode();
const {mount}=await import(dir+'glass.js');
for(const host of hosts){
  host.classList.add('neo-glass-pill');
  host.style.setProperty('--glass-tint','12%');
  host.innerHTML='<span class="neo-glass-surface"></span>';
  mount(host,{surfaceOnly:true,enhanced:true,quality:name});
}
window.ready=true;
</script>`;
const http=createServer((req,res)=>{
    const url=new URL(req.url,'http://localhost');
    if(url.pathname==='/'){res.setHeader('Content-Type','text/html');res.end(fixture);return}
    const asset=url.pathname.match(/^\/NeoUI\.Blazor\/glass\/([a-z.-]+\.js)$/);
    if(asset){
        res.setHeader('Content-Type','text/javascript');
        return res.end(readFileSync(root+'src/NeoUI.Blazor/wwwroot/glass/'+asset[1]));
    }
    const match=url.pathname.match(/^\/(live|old)\/((?:upstream\/)?[a-z.-]+\.(js|css|svg))$/);
    if(!match){res.writeHead(404);res.end();return}
    const [,which,path,ext]=match;
    res.setHeader('Content-Type',({js:'text/javascript',css:'text/css',svg:'image/svg+xml'})[ext]);
    res.end(which==='old'?execFileSync('git',['show',(process.env.GLASS_BASE || 'b466591')+':'+files+path],{cwd:root}):readFileSync(root+files+path));
});
await new Promise(resolve=>http.listen(0,'127.0.0.1',resolve));
const server='http://127.0.0.1:'+http.address().port+'/';
const cases=['baseline-dom-8','standard-dom-8','advanced-dom-8'];
const probe=process.argv[2]==='probe';
mkdirSync('images',{recursive:true});
function monitor(){
 window.m={frames:0,draws:0,uploads:0,contexts:0};
 const raf=window.requestAnimationFrame;
 window.requestAnimationFrame=fn=>raf.call(window,t=>{m.frames++;fn(t)});
 const contexts=new Set();
 for(const cls of [WebGLRenderingContext,WebGL2RenderingContext]){
  for(const key of ['drawArrays','drawElements','texImage2D','texSubImage2D']){
   const original=cls.prototype[key];
   cls.prototype[key]=function(...args){
    contexts.add(this);m.contexts=contexts.size;
    if(key.startsWith('draw'))m.draws++;else m.uploads++;
    return original.apply(this,args);
   };
  }
 }
}
function mem(procs){
 try{return procs.reduce((s,p)=>s+Number(readFileSync('/proc/'+p.id+'/smaps_rollup','utf8').match(/^Pss:\s+(\d+)/m)[1])/1024,0)}catch{return null}
}
async function run(test,round) {
 const b=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
 try {
 const sys=await b.newBrowserCDPSession();
 const page=await b.newPage({viewport:{width:1200,height:800},deviceScaleFactor:2});
 const cdp=await page.context().newCDPSession(page);
 const errs=[];
 page.on('pageerror',e=>errs.push(e.message));page.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,120))});
 await page.addInitScript(monitor);
 await page.goto(server+'?'+test);
 await page.waitForFunction(()=>window.ready,null,{timeout:5000});
 await wait(900);
 const info=await page.evaluate(()=>{
 const h=document.querySelector('.plate');
 return [h.offsetWidth,h.offsetHeight,h.dataset.glassRenderer,h.dataset.glassReady,document.querySelectorAll('canvas').length,document.querySelectorAll('feDisplacementMap').length,
 [...document.querySelectorAll('.plate,.plate *')].map(e=>getComputedStyle(e).backdropFilter).find(s=>s!=='none')?.slice(0,90),m.contexts]
 });
 if(test.startsWith('standard')){
    const variance=await page.evaluate(async()=>{
      const map=document.querySelector('[data-map="xy"]');
      const image=new Image();image.src=map.getAttribute('href');await image.decode();
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
      ctx.drawImage(image,0,0);
      const pixels=ctx.getImageData(0,0,208,52).data;
      return [0,1].map(n=>new Set(pixels.filter((_,i)=>i%4===n)).size);
    });
    assert(variance.every(count=>count>10),'Empty or constant displacement map');
 }
 assert.equal(info[2],'native-svg-backdrop');
 assert.equal(info[5],test.startsWith('standard')?8:48);
 assert.deepEqual(errs,[]);
 const gesture=(distance,speed)=>cdp.send('Input.synthesizeScrollGesture',{x:600,y:120,yDistance:-distance,speed,gestureSourceType:'mouse',preventFling:true});
 const reset=async()=>{await page.evaluate(()=>scrollTo(0,0));await wait(420)};
 if(probe){
 console.log(test,info,errs);
 await page.screenshot({path:'images/'+test+'.png',clip:test.endsWith('1')?{x:315,y:492,width:570,height:150}:{x:45,y:220,width:1100,height:390},scale:'css'});
 return;
 }
 const procs=async()=> (await sys.send('SystemInfo.getProcessInfo')).processInfo;
 async function sample(action){
  const m0=await page.evaluate(()=>m),p0=await procs(),t0=performance.now();
  await action();
  const seconds=(performance.now()-t0)/1000,p1=await procs(),m1=await page.evaluate(()=>m);
  const cpu={};
  for(const p of p1){
   const prev=p0.find(x=>x.id===p.id);
   if(prev)cpu[p.type]=(cpu[p.type]??0)+(p.cpuTime-prev.cpuTime)/seconds;
  }
  return {seconds,cores:Object.values(cpu).reduce((a,b)=>a+b,0),cpu,callbacks:m1.frames-m0.frames,draws:m1.draws-m0.draws,uploads:m1.uploads-m0.uploads,contexts:m1.contexts};
 }
 await gesture(400,1000);await reset();
 const idle=await sample(()=>wait(1600));
 const scroll=await sample(()=>gesture(480,240));
 const pss=mem(await procs());
 await reset();
 await cdp.send('Tracing.start',{categories:'benchmark',transferMode:'ReturnAsStream'});
 await gesture(480,240);
 await wait(250);
 assert.equal(await page.evaluate(()=>scrollY),480);
 const finished=new Promise(resolve=>cdp.once('Tracing.tracingComplete',resolve));
 await cdp.send('Tracing.end');
 const {stream,dataLossOccurred}=await finished;
 assert(!dataLossOccurred);
 let content='';
 for(;;){const {data,eof}=await cdp.send('IO.read',{handle:stream});content+=data;if(eof)break;}
 const times=[...new Set(JSON.parse(content).traceEvents.filter(e=>e.name==='Presentation'&&e.args.scroll_jank_v4).map(e=>e.ts))].sort((a,b)=>a-b);
 assert(times.length>4);
 const intervals=times.slice(1).map((v,i)=>(v-times[i])/1000);
 const fps=1e6*intervals.length/(times.at(-1)-times[0]);
 const p95=[...intervals].sort((a,b)=>a-b)[Math.ceil(intervals.length*.95)-1];
 return {test,round,info,idle,scroll,pss,fps,p95,intervals,errs};
 }finally{await b.close()}
}
async function testPool() {
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
 try {
    const page=await browser.newPage({viewport:{width:1200,height:800},deviceScaleFactor:2});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(monitor);
    await page.goto(server+'?standard-image-8');
    await page.waitForFunction(()=>window.ready);
    const stats=()=>page.evaluate(()=>({
        ...m, clients:document.querySelectorAll('.plate canvas').length,
        samples:hosts.map(h=>h.querySelector('canvas')?.dataset.draws)
    }));
    const first=await stats();
    assert.equal(first.clients,8);
    assert.equal(first.contexts,1);
    assert.equal(first.uploads,1);
    assert.equal(await page.evaluate(()=>hosts.every(h=>{
        const canvas=h.querySelector('canvas');
        return canvas.getContext('2d').getImageData(208,52,1,1).data[3]>0;
    })),true);
    await page.evaluate(()=>scrollTo(0,150));
    await page.waitForFunction(()=>hosts.every(h=>+h.querySelector('canvas').dataset.draws>1));
    const moved=await stats();
    assert.equal(moved.uploads,1);
    await wait(500);
    assert.equal((await stats()).draws,moved.draws);
    await page.evaluate(()=>hosts.slice(1).forEach(h=>h.remove()));
    await page.evaluate(()=>scrollTo(0,250));
    await page.waitForFunction(()=>+hosts[0].querySelector('canvas').dataset.draws>2);
    assert.equal((await stats()).uploads,1);
    await page.evaluate(()=>hosts[0].remove());
    await page.waitForFunction(()=>hosts.every(h=>!h.querySelector('canvas')));
    await page.evaluate(async()=>{
        document.body.append(hosts[0]);
        const {mount}=await import('/live/glass.js');
        mount(hosts[0],{surfaceOnly:true,enhanced:true});
    });
    const remounted=await stats();
    assert.equal(remounted.contexts,2);
    assert.equal(remounted.uploads,2);
    assert.equal(remounted.clients,1);
    assert.deepEqual(errors,[]);
    console.log({first,moved,remounted});
    writeFileSync('pool.json',JSON.stringify({first,moved,remounted},null,2));
 } finally {await browser.close()}
}

const pool=process.argv[2]==='pool';
const output='runs.json';
const rows=[];
try {
if(pool) await testPool();
else for(let round=0;round<(probe?1:3);round++){
 for(let i=0;i<cases.length;i++){
  const name=cases[(i+round)%cases.length];
  const row=await run(name,round+1);
  if(!probe){rows.push(row);writeFileSync(output,JSON.stringify(rows));console.log(round+1,name,row.fps.toFixed(1),row.scroll.cores.toFixed(2),row.scroll.draws,row.idle.callbacks,row.errs)}
 }
}

} finally {http.close()}
if(!probe && !pool) {
 const median=values=>values.sort((a,b)=>a-b)[1];
 const results=cases.map(test=>{
    const group=rows.filter(r=>r.test===test);
    const value=fn=>+median(group.map(fn)).toFixed(2);
    return {test,fps:value(r=>r.fps),p95:value(r=>r.p95),idleCallbacks:value(r=>r.idle.callbacks/r.idle.seconds),cpu:value(r=>r.scroll.cores)};
 });
 console.table(results);
 assert.equal(results[1].idleCallbacks,0);
 assert.equal(results[2].idleCallbacks,0);
 assert(results[1].fps>results[0].fps && results[1].p95<results[0].p95);
}
