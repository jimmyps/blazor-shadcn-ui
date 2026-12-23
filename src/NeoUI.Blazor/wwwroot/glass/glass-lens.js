// Glisse WebKit filter unit check. See GLISSE-LICENSE.txt.
const boxUnits = () => /AppleWebKit/.test(navigator.userAgent) && !/Chrom(e|ium)/.test(navigator.userAgent);
import { selectionMap } from './packed.js';

let nextSelection=0;
// WebKit uses bounding-box units. Keep those coordinates local to the source.
function selectionFilter() {
    function svg(name,attributes) {
        const node=document.createElementNS('http://www.w3.org/2000/svg',name);
        for(const [k,v] of Object.entries(attributes))node.setAttribute(k,v);
        return node;
    }
    const box=boxUnits(), units=box?'objectBoundingBox':'userSpaceOnUse';
    const root=svg('svg',{width:0,height:0,'aria-hidden':true});
    root.style.cssText='position:absolute;pointer-events:none';
    const id='neo-selection-'+(++nextSelection);
    const filter=svg('filter',{id,filterUnits:'objectBoundingBox',primitiveUnits:units,
        x:0,y:0,width:1,height:1,'color-interpolation-filters':'sRGB'});
    const image=svg('feImage',{preserveAspectRatio:'none',result:'lens'});
    const displacement=svg('feDisplacementMap',{in:'SourceGraphic',in2:'field',xChannelSelector:'R',yChannelSelector:'G'});
    filter.append(image,svg('feFlood',{'flood-color':'rgb(128,128,128)',result:'neutral'}),
        svg('feComposite',{in:'lens',in2:'neutral',operator:'over',result:'field'}),displacement);
    root.append(filter);
    document.body.append(root);
    let last,scale,left,top,width,height;
    return {
        box, url:`url("#${id}")`,
        place(map,amount,{x,y,w,h,barWidth,barHeight}) {
            if(map!==last){image.setAttribute('href',map.url);last=map;}
            const sx=box?barWidth:1,sy=box?barHeight:1;
            if (left !== x/sx) { left = x/sx; image.setAttribute('x',left); }
            if (top !== y/sy) { top = y/sy; image.setAttribute('y',top); }
            if (width !== w/sx) { width = w/sx; image.setAttribute('width',width); }
            if (height !== h/sy) { height = h/sy; image.setAttribute('height',height); }
            const reach=amount*map.scale;
            if(reach!==scale){displacement.setAttribute('scale',reach);scale=reach;}
        },
        destroy(){root.remove();}
    };
}

// Filter the already painted source (bar, switch track or slider rail).
// width/height describe the resting lens. x/y/w/h are the live pose and
// never participate in map fitting. The filter is private to this source.
export function createGlassLens(source) {
    let filter, fit, previous, failed = false;
    function hide() {
        if (previous === undefined) return;
        if (source.style.filter === filter.url) source.style.filter = previous;
        previous = undefined;
    }
    function clear() {
        hide();
        filter?.destroy();
        filter = fit = null;
    }
    function draw(amount, pose, settings, makeMap = selectionMap) {
        if (failed || amount < .01 || !pose.barWidth || !pose.barHeight) {
            hide();
            return;
        }
        const {barWidth, barHeight, width, height, zoom} = pose;
        const {depth, bend} = settings;
        // Unequal tabs interpolate their base width too. Refit that dimension
        // on the next lift, never once per intermediate spring position.
        const starting = previous === undefined;
        if (!fit || fit.makeMap !== makeMap || fit.barWidth !== barWidth ||
            fit.barHeight !== barHeight || (starting && (fit.width !== width || fit.height !== height)) ||
            fit.zoom !== zoom || fit.depth !== depth || fit.bend !== bend) {
            filter ??= selectionFilter();
            try {
                const map = makeMap(pose, settings, filter.box);
                fit = {makeMap, barWidth, barHeight, width, height, zoom, depth, bend, map};
            } catch {
                // A restricted canvas must leave the CSS control usable.
                failed = true;
                clear();
                return;
            }
        }
        filter.place(fit.map, amount, pose);
        if (starting) {
            previous = source.style.filter;
            source.style.filter = filter.url;
        }
    }
    return {draw, hide, clear};
}
