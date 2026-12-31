// P6 store experiment. Capture only the known scrolling sections.
// Sticky chrome, portals and the vertical Sidebar stay outside these bitmaps.
import {bindBarScene} from '../../NeoUI.Blazor/glass/material.js';
import {retainPicture} from '../../NeoUI.Blazor/glass/picture.js';

let serial = 0;
const margin = 96;
const pixelBudget = 4_500_000;

function region(first,last) {
    const before = first.previousElementSibling, after = last.nextElementSibling;
    const previous = before?.matches('img.store-art') ? before : null;
    const next = after?.matches('img.store-art') ? after : null;
    const sources = [previous,first,first!==last && last,next].filter(Boolean);
    return {first,last,previous,next,sources};
}

function paint(pen,view,part,changed,paintRegion) {
    // Captions and the space reserved below the last print are transparent.
    // Reconstruct the store background without painting the sticky tools.
    if (part.first.matches('.store-feature')) {
        pen.fillStyle = getComputedStyle(view.closest('.studio-scene')).backgroundColor;
        pen.fillRect(0,0,pen.canvas.width,pen.canvas.height);
    }
    const {left,top,d} = part;
    pen.setTransform(d,0,0,d,-left*d,-top*d);
    for (const source of part.sources) paintRegion(pen,source,changed);
    if (!part.last.matches('.store-catalog')) return;
    // The Glisse painter draws fills and glyphs. Restore the CSS hairlines.
    for (const el of view.querySelectorAll(':scope > .store-summary .store-metrics > div,:scope > .store-catalog > .print-row')) {
        const r = el.getBoundingClientRect(), css = getComputedStyle(el);
        const w = parseFloat(css.borderTopWidth);
        if (!w) continue;
        pen.strokeStyle = css.borderTopColor;
        pen.lineWidth = w;
        pen.beginPath();
        if (el.matches('.print-row')) {
            pen.moveTo(r.left,r.top+w/2);
            pen.lineTo(r.right,r.top+w/2);
        } else pen.roundRect(r.left+w/2,r.top+w/2,r.width-w,r.height-w,parseFloat(css.borderRadius)-w/2);
        pen.stroke();
    }
}

function createStoreRegion(view, wake, paintRegion) {
    const catalog = view.querySelector(':scope > .store-catalog');
    const summary = view.querySelector(':scope > .store-summary');
    const overview = region(summary ?? catalog,catalog);
    const parts = [overview,...Array.from(view.querySelectorAll(':scope > .store-feature'),el=>region(el,el))];
    const sources = new Set(parts.flatMap(part=>part.sources));
    const stats = {captures:0,hits:0,samples:0,misses:0,pixels:0,peakPixels:0,evictions:0,prefetches:0};
    const cache = new Map();
    let disposed = false, release;
    function drop(part) {
        const entry = cache.get(part);
        if (!entry) return;
        cache.delete(part);
        stats.pixels -= entry.image.width*entry.image.height;
        entry.image.width = entry.image.height = 0;
    }
    const events = new AbortController();
    function invalidate() {
        if (disposed) return;
        for (const part of cache.keys()) drop(part);
        wake();
    }
    function changed(el) {
        if (disposed) return;
        for (const part of parts) {
            if (part.sources.some(source=>source.contains(el))) drop(part);
        }
        wake();
    }
    const mutations = new MutationObserver(records=>{
        for (const record of records) changed(record.target);
    });
    const theme = new MutationObserver(invalidate);
    const sizes = new ResizeObserver(records=>{
        for (const record of records) changed(record.target);
    });
    for (const el of sources) {
        mutations.observe(el,{attributes:true,characterData:true,childList:true,subtree:true});
        sizes.observe(el);
        el.addEventListener('load',()=>changed(el),{capture:true,signal:events.signal});
    }
    for (const el of [view,view.closest('[data-palette]'),document.documentElement]) {
        if (el) theme.observe(el,{attributeFilter:['style','class','data-palette']});
    }
    for (const name of ['pointerover','pointerout']) {
        catalog.addEventListener(name,()=>changed(catalog),{signal:events.signal});
    }
    // A rail transition moves the text without changing the outer box.
    const moving = new Set();
    for (const name of ['transitionrun','transitionend','transitioncancel']) {
        view.addEventListener(name,e=>{
            if (e.propertyName!=='padding-left' || !sources.has(e.target)) return;
            if (name==='transitionrun') moving.add(e.target);
            else moving.delete(e.target);
            invalidate();
        },{signal:events.signal});
    }
    document.fonts.addEventListener('loadingdone',invalidate,{signal:events.signal});

    function sample(box) {
        if (disposed) return undefined;
        for (const part of parts) {
            const {first,last,previous,next} = part;
            const start = first.getBoundingClientRect();
            if (box.bottom < start.top-margin) break;
            const end = first===last ? start : last.getBoundingClientRect();
            if (next && box.top > end.bottom+margin) continue;
            const near = box.bottom<=start.top || (next && box.top>=end.bottom);
            // Prepare the next caption just before contact. A fast scroll can
            // jump the margin, so a cold overlap is painted in this same read.
            if (near && cache.has(part)) return undefined;
            if (moving.size || part.sources.some(el=>el.parentElement!==view ||
                (el.matches('img') && (!el.complete || !el.naturalWidth)))) return near ? undefined : null;
            if (part===overview && previous && !release) release = retainPicture(previous);

            const d = Math.min(2,devicePixelRatio || 1);
            const top = start.top-(previous ? margin : 0);
            const tail = next ? margin : Math.max(margin,view.getBoundingClientRect().top+
                view.scrollHeight-view.scrollTop-end.bottom);
            const width = Math.ceil(start.width*d), height = Math.ceil((end.bottom-top+tail)*d);
            const at = new DOMRect(start.left,top,width/d,height/d);
            const pixels = width*height;
            if (pixels>3_000_000 || width>4096 || height>4096 ||
                (!near && (box.left<at.left || box.right>at.right || box.top<top || box.bottom>at.bottom))) {
                if (near) return undefined;
                stats.misses++;
                return null;
            }
            if (!near) stats.samples++;
            const fit = [start.width,start.height,end.height,height,d].join('|');
            let entry = cache.get(part);
            if (entry?.fit!==fit) {
                drop(part);
                // The pill and bottom tools can see different sections. Keep
                // the two most recently used sections within one pixel budget.
                while (cache.size>=2 || stats.pixels+pixels>pixelBudget) {
                    drop(cache.keys().next().value);
                    stats.evictions++;
                }
                const image = document.createElement('canvas');
                image.width = width;
                image.height = height;
                const pen = image.getContext('2d');
                if (!pen) return near ? undefined : null;
                paint(pen,view,{...part,left:start.left,top,d},()=>changed(first),paintRegion);
                entry = {image,fit,rasterKey:'store-region:' + ++serial};
                stats.captures++;
                if (near) stats.prefetches++;
                stats.pixels += pixels;
                stats.peakPixels = Math.max(stats.peakPixels,stats.pixels);
            } else {
                cache.delete(part);
                stats.hits++;
            }
            cache.set(part,entry);
            if (near) return undefined;
            return {image:entry.image,at,box,local:true,contained:true,rasterKey:entry.rasterKey};
        }
        return undefined;
    }

    return {sample, stats, invalidate, destroy() {
        disposed = true;
        events.abort();
        sizes.disconnect();
        mutations.disconnect();
        theme.disconnect();
        for (const part of cache.keys()) drop(part);
        if (release) requestAnimationFrame(release);
    }};
}

// A single source serves every horizontal lens in this preview. Blazor can
// replace individual bars, or swap the entire store when navigating to Prints.
const faceSelector = '[data-neo-chrome=appbar] > neo-material-face';
export function attachStoreRegion(view) {
    const attached = new Map();
    let scene, painter;
    const wake = () => attached.forEach((_,face)=>face.binding?.refresh());
    // sourceFor skips scenes for native SVG, CSS, solid accessibility modes
    // and failed WebGL lenses. Only load the HTML painter on an actual request.
    // While it loads, ordinary artwork discovery remains available.
    const source = {
        sample(box) {
            if (scene) return scene.sample(box);
            if (!attached.size || !window.WebGL2RenderingContext) return undefined;
            painter ??= import('./upstream/drawn.js').then(({paintRegion})=>{
                source.paintRegion = paintRegion;
                wake();
            }).catch(error=>console.warn('Regional painter unavailable. Using the normal backdrop.',error));
            if (!source.paintRegion) return undefined;
            scene = createStoreRegion(view,wake,source.paintRegion);
            return scene.sample(box);
        }
    };
    function reset() {
        attached.forEach(detach=>detach());
        attached.clear();
        scene?.destroy();
        scene = null;
    }
    function sync() {
        const faces = new Set(view.querySelectorAll(faceSelector));
        for (const [face,detach] of attached) {
            if (faces.has(face)) continue;
            detach();
            attached.delete(face);
        }
        if (!faces.size || !view.querySelector(':scope > .store-catalog')) return reset();
        for (const face of faces) {
            if (!attached.has(face)) attached.set(face,bindBarScene(face,source));
        }
    }
    const observer = new MutationObserver(records=>{
        let update = false;
        for (const r of records) {
            const nodes = [...r.addedNodes,...r.removedNodes];
            const artworkChanged = r.type==='attributes' && r.target.matches('.store-art');
            if (artworkChanged || (r.target===view && nodes.some(node=>
                node.matches?.('.store-art,.store-summary,.store-catalog,.store-feature')))) {
                reset();
                update = true;
                break;
            }
            if (nodes.some(node=>node.matches?.('[data-neo-chrome=appbar],neo-material-face') ||
                node.querySelector?.(faceSelector))) update = true;
        }
        if (update) sync();
    });
    observer.observe(view,{subtree:true,childList:true,attributeFilter:['src']});
    sync();
    return {
        get scene() {return scene;},
        get faces() {return [...attached.keys()];},
        dispose() {observer.disconnect();reset();}
    };
}
