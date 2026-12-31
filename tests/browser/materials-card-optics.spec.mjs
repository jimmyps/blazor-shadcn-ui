import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium, webkit} from 'playwright';

// Exercise the production modules on real browser canvases without a demo server.
async function optics(name, check) {
    const file = new URL('../../src/NeoUI.Blazor/wwwroot/glass/'+name+'.js',import.meta.url);
    const module = 'data:text/javascript;base64,'+(await readFile(file)).toString('base64');
    const browser = process.env.NEOUI_WEBKIT==='1' ? await webkit.launch({executablePath:webkit.executablePath()}) :
        await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
    try {
        const page = await browser.newPage({deviceScaleFactor:2});
        return await page.evaluate(check,module);
    } finally { await browser.close(); }
}

test('Mirrored card displacement and contrast maps match a full fit byte for byte',async()=>{
    const mismatches = await optics('packed',async module=>{
        const {maps,packedMap} = await import(module);
        const failures = [];
        for (const [w,h,radius,band,curve,bend] of [
            [780,228,28,12,2,1.7],[249,129,28,12,2,1.7],[382,180,28,12,2,1.7],
            [77,80,15.25,19,3.1,-.7],[81,41,20.5,10.5,4,1],[90,40,0,7,2,0]
        ]) for (const contrast of [-1,0,1]) for (const zoom of [1,1.1]) {
            const key = [w,h,contrast,zoom].join(':');
            const fit = (cols,rows)=>maps(w,h,2*band/h,curve,radius,contrast,cols,rows);
            const full = packedMap(key,fit,w,h,bend,zoom);
            const card = packedMap(key+'-card',fit,w,h,bend,zoom,Math.max(radius,band));
            if (full.scale!==card.scale || full.url!==card.url) failures.push(key);
        }
        return failures;
    });
    assert.deepEqual(mismatches,[]);
});

test('Scrolling WebGL cards retain full-resolution refraction and invalidate changed crops',async()=>{
    const results = await optics('picture',async module=>{
        const {createPictureLens} = await import(module);
        const art = document.createElement('canvas');
        art.width=640;
        art.height=640;
        const pen = art.getContext('2d');
        const gradient = pen.createLinearGradient(0,0,640,640);
        for (let i=0;i<=10;i++) gradient.addColorStop(i/10,`hsl(${i*81},80%,50%)`);
        pen.fillStyle=gradient;
        pen.fillRect(0,0,640,640);
        const image = new Image();
        image.src = art.toDataURL();
        await image.decode();
        document.body.append(image);
        const lens = card=>{
            const surface = document.createElement('div');
            document.body.append(surface);
            const instance = createPictureLens(surface,image,()=>{},card);
            if (!instance) throw Error(surface.dataset.webglFallback);
            return instance;
        };
        const full = lens(false), card = lens(true);
        const gl = WebGL2RenderingContext.prototype;
        const scissor = gl.scissor;
        const drawImage = CanvasRenderingContext2D.prototype.drawImage;
        let selfCopies=0, liveBuffers=0;
        CanvasRenderingContext2D.prototype.drawImage=function(...args) {
            if (this.canvas===args[0]) selfCopies++;
            return drawImage.apply(this,args);
        };
        const allocate = gl.createRenderbuffer, release = gl.deleteRenderbuffer;
        gl.createRenderbuffer=function() {
            const buffer=allocate.call(this);
            if (buffer) liveBuffers++;
            return buffer;
        };
        gl.deleteRenderbuffer=function(buffer) {
            if (buffer) liveBuffers--;
            return release.call(this,buffer);
        };
        let bands = 0;
        gl.scissor = function(...args) { bands++; return scissor.apply(this,args); };
        const pixels = c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        const settings = {renderer:true,control:true,depth:.2,radius:18,bend:1.7,zoom:1,
            squircle:.3,dispersion:1.4,lensBlur:5,saturation:120,edgeContrast:1};
        const sequence = [];
        for (const [top,zoom=1,width=180,local=true] of [
            [10],[16],[12.5],[12.75],[100],[103,1.15],[105,1.15],[90],[89,1,155],[87,1,155],[80,1,155,false]
        ]) {
            const source = {box:{top,left:34,width,height:120},at:{top:0,left:0,width:320,height:320},local};
            const options = {...settings,zoom};
            bands = 0;
            if (!card.draw(options,source) || !full.draw(options,source)) throw Error('Draw failed');
            const a = pixels(card.canvas), b = pixels(full.canvas);
            if (a.length!==b.length || !a.some(n=>n)) throw Error('Empty or incorrectly sized card');
            let max = 0;
            for (let i=0;i<a.length;i++) max = Math.max(max,Math.abs(a[i]-b[i]));
            sequence.push({top,bands,max});
        }
        if (selfCopies!==0) throw Error('Unexpected 2D self-copy with GPU storage available');
        card.destroy();
        if (liveBuffers) throw Error('Leaked card framebuffer storage');
        // Simulate optional storage being unavailable on the same shared stage.
        gl.createRenderbuffer=()=>null;
        const fallback=lens(true);
        for (const top of [30,38]) {
            const source={box:{top,left:34,width:180,height:120},at:{top:0,left:0,width:320,height:320},local:true};
            if (!fallback.draw(settings,source) || !full.draw(settings,source)) throw Error('Fallback failed');
            const a=pixels(fallback.canvas), b=pixels(full.canvas);
            if (a.some((v,i)=>Math.abs(v-b[i])>1)) throw Error('Fallback pixels changed');
        }
        if (selfCopies!==1) throw Error('2D fallback did not reuse the overlap');
        fallback.destroy();
        full.destroy();
        return sequence;
    });
    assert.deepEqual(results.map(r=>r.bands),[0,2,2,0,0,0,0,0,0,2,0]);
    for (const {top,max} of results) assert.ok(max<=1,`crop ${top} channel error ${max}`);
});

test('Native cards share filters until their optics change and release them on last unmount',
    {skip:process.env.NEOUI_WEBKIT==='1'}, async()=>{
    const browser = await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
    try {
        const page = await browser.newPage();
        await page.route('http://lens.test/**',async route=>{
            const file = new URL(route.request().url()).pathname.slice(1);
            if (!file) return route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'});
            assert.match(file,/^[a-z-]+\.js$/);
            const src = new URL('../../src/NeoUI.Blazor/wwwroot/glass/'+file,import.meta.url);
            await route.fulfill({contentType:'text/javascript',body:await readFile(src)});
        });
        await page.goto('http://lens.test/');
        const checks = await page.evaluate(async()=>{
            const {mount,update,cleanup} = await import('/renderer.js');
            const options = {control:true,enhanced:true,renderer:'auto',quality:'standard',zoom:1,
                lensBlur:9,rimWidth:12,bend:1.7,saturation:120,edgeContrast:1};
            const create = ()=>{
                const host = document.createElement('div');
                host.dataset.neoCard='Liquid';
                host.innerHTML='<div data-neo-chrome="card"><neo-material-face style="display:block;width:320px;height:150px;border-radius:28px"><div class="neo-glass-surface"></div></neo-material-face></div>';
                document.body.append(host);
                const face = host.querySelector('neo-material-face');
                const id = mount(face,options);
                return {id,filter:()=>face.firstElementChild.style.backdropFilter};
            };
            const a=create(), b=create(), original=a.filter();
            const allLive = css=>[...css.matchAll(/#([\w-]+)/g)].every(m=>document.getElementById(m[1]));
            const same = original.includes('neo-glass-lens') && original===b.filter();
            const firstCount = document.querySelectorAll('filter').length;
            update(a.id,{...options,lensBlur:6});
            const split = a.filter()!==original && b.filter()===original && allLive(original) && allLive(a.filter());
            update(a.id,options);
            const rejoined = a.filter()===original && document.querySelectorAll('filter').length===firstCount;
            cleanup(a.id);
            const retained = allLive(b.filter());
            cleanup(b.id);
            return [same,split,rejoined,retained,document.querySelectorAll('filter').length];
        });
        assert.deepEqual(checks,[true,true,true,true,0]);
    } finally { await browser.close(); }
});

test('A regional scene can retain an existing texture without owning the stage',async()=>{
    const result = await optics('picture',async module=>{
        const {createPictureLens,retainPicture} = await import(module);
        const source = document.createElement('canvas');
        const image = new Image();
        image.src = source.toDataURL();
        await image.decode();
        document.body.append(image);
        function mount() {
            const el = document.createElement('div');
            document.body.append(el);
            return createPictureLens(el,image,()=>{});
        }
        const other = mount(), a = mount();
        if (retainPicture(image)) throw Error('Retained an unrendered image');
        const rect = new DOMRect(0,0,90,36);
        function draw(lens) {
            if (!lens.draw({renderer:true,control:true,depth:.2,radius:18,bend:1,zoom:1,
                squircle:0,dispersion:0,lensBlur:5,saturation:110},{box:rect,at:rect})) throw Error('Draw failed');
            return Number(lens.canvas.dataset.textureUploads);
        }
        const counts = [draw(a)];
        const release = retainPicture(image);
        a.destroy();
        const b = mount();
        counts.push(draw(b));
        release();
        release();
        b.destroy();
        if (retainPicture(image)) throw Error('Leaked the texture after the last owner');
        counts.push(draw(other));
        const stale = retainPicture(image);
        other.destroy();
        if (retainPicture(image)) throw Error('Leaked the stage');
        stale();
        return counts;
    });
    assert.deepEqual(result,[1,0,1]);
});

test('Scrolling bar crops match independent full-size draws at every offset',async()=>{
    const result=await optics('picture',async module=>{
        const {createPictureLens}=await import(module);
        const art=document.createElement('canvas');
        art.width=1024;
        art.height=1024;
        const pen=art.getContext('2d');
        for(let i=0;i<1024;i+=7) {
            pen.fillStyle='hsl('+i*43+',90%,50%)';
            pen.fillRect(0,i,1024,7);
        }
        pen.fillStyle='#173430';
        for(let i=0;i<1024;i+=13) pen.fillRect(i,0,5,1024);
        const lens=bar=>{
            const surface=document.createElement('div');
            document.body.append(surface);
            return createPictureLens(surface,art,()=>{},false,bar);
        };
        const pairs=[[503.5,56],[44,44],[151,44]].map(([width,height])=>
            ({width,height,grouped:lens(true),single:lens(false)}));
        const pixels=c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        let max=0,frames=0,crops=0;
        const draw=CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage=function(...args) {
            if (args.length===9) crops++;
            return draw.apply(this,args);
        };
        const deltas=[];
        for (const top of [0,3,17.5,95,95,44,3,0]) {
            const drawsForOffset=pairs.map(({grouped,width,height},i)=>{
                const options={renderer:true,control:true,depth:28/height,radius:height/2,bend:2,
                    zoom:1.1,squircle:0,dispersion:1.4,lensBlur:6,saturation:120,edgeContrast:1};
                const source={box:{left:29+i*50,top:top+i*80,width,height},at:{left:0,top:0,width:580,height:580},
                    local:true,rasterKey:'bars'};
                if (!pairs[i].single.draw(options,source)) throw Error('Reference draw failed');
                return ()=>grouped.draw(options,source);
            });
            for (const draw of drawsForOffset) if (!draw()) throw Error('Grouped draw failed');
            for (const {grouped,single} of pairs) {
                const a=pixels(grouped.canvas),b=pixels(single.canvas);
                if (!a.some(v=>v) || a.length!==b.length) throw Error('Missing lens');
                let diff=0;
                for (let k=0;k<a.length;k++) diff=Math.max(diff,Math.abs(a[k]-b[k]));
                deltas.push(diff);
                max=Math.max(max,diff);
                frames++;
            }
        }
        const draws=pairs.map(p=>Number(p.grouped.canvas.dataset.draws));
        for (const {grouped,single} of pairs) {grouped.destroy();single.destroy();}
        return {frames,crops,max,draws,deltas};
    });
    assert.equal(result.frames,24);
    assert.equal(result.crops,14);
    assert.deepEqual(result.draws,[7,7,7]);
    assert.equal(result.max,0,JSON.stringify(result));
});

test('One scrolling bar can switch between artwork and a captured region without a stale frame',async()=>{
    const result=await optics('picture',async module=>{
        const {createPictureLens,retainPicture}=await import(module);
        const region=document.createElement('canvas');
        const fill=region.getContext('2d');
        fill.fillStyle='red';
        fill.fillRect(0,0,region.width,region.height);
        const image=new Image();
        image.src=region.toDataURL();
        await image.decode();
        fill.fillStyle='blue';
        fill.fillRect(0,0,region.width,region.height);
        const surface=document.createElement('div');
        document.body.append(image,surface);
        const lens=createPictureLens(surface,image,()=>{},false,true);
        const rect=new DOMRect(0,0,100,48);
        const options={renderer:true,control:true,depth:.3,radius:24,bend:1,zoom:1.1,
            squircle:0,dispersion:1,lensBlur:5,saturation:100};
        const frames=[];
        function draw(source) {
            if (!lens.draw(options,{box:rect,at:rect,...source})) throw Error('Draw failed');
            const canvas=surface.querySelector('canvas');
            frames.push([...canvas.getContext('2d').getImageData(100,48,1,1).data]);
        }
        draw({image});
        const release=retainPicture(image);
        draw({image:region,rasterKey:'overview'});
        draw({image});
        release();
        const uploads=Number(lens.canvas.dataset.textureUploads);
        lens.destroy();
        return {frames,uploads};
    });
    assert.deepEqual(result,{frames:[[255,0,0,255],[0,0,255,255],[255,0,0,255]],uploads:2});
});
