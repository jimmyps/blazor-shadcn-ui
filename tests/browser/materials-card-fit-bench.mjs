// Isolate the cold SVG displacement map work from layout, blur and compositing.
// Compare the served versions in one browser, with unique cache keys per trial.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';

const hosts = [process.env.NEOUI_BASE_URL,process.env.NEOUI_DEMO_URL];
assert(hosts.every(Boolean),'Set NEOUI_BASE_URL and NEOUI_DEMO_URL to the two demo servers');
const modules = await Promise.all(hosts.map(async host=>{
    const url = new URL('/_content/NeoUI.Blazor/glass/packed.js',host);
    const response = await fetch(url);
    assert(response.ok,url.href);
    return 'data:text/javascript;base64,'+Buffer.from(await response.arrayBuffer()).toString('base64');
}));
const browser = await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']});
try {
    const page = await browser.newPage();
    const result = await page.evaluate(async modules=>{
        const versions = await Promise.all(modules.map(m=>import(m)));
        // The six Dashboard cards share three sizes at the benchmark viewport.
        const sizes = [[780,228],[249,129],[382,180]];
        const samples = [[],[]];
        for (let trial=-2;trial<20;trial++) {
            const output = [];
            for (const index of trial%2 ? [1,0] : [0,1]) {
                const {packedMap,maps} = versions[index];
                const start = performance.now();
                output[index] = sizes.map(([w,h])=>{
                    const fit = (cols,rows)=>maps(w,h,24/h,2,28,1,cols,rows);
                    return packedMap(trial+':'+w,fit,w,h,1.7,1,index ? 28 : 0);
                });
                if (trial>=0) samples[index].push(performance.now()-start);
            }
            if (output[0].some((m,i)=>m.url!==output[1][i].url || m.scale!==output[1][i].scale))
                throw Error('Card map or displacement scale changed');
        }
        return samples.map(times=>{
            const sorted = [...times].sort((a,b)=>a-b);
            return {medianMs:sorted[9],p95Ms:sorted[18],times};
        });
    },modules);
    console.log(JSON.stringify({version:browser.version(),previous:result[0],liquid:result[1]}));
} finally { await browser.close(); }
