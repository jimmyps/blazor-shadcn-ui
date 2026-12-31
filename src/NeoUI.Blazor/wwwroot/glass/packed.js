/*
MIT License

Copyright (c) 2026 Kelvin Zhang

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
// Rounded geometry and quartic profile adapted from Glisse lens.ts.
// The SVG primitive has a single scale for both axes. Store signed pixel
// offsets in R/G and derive the scale from the largest actual displacement.
const cache = new Map();
let bytes = 0;
const budget = 2 * 1024 * 1024;

export function packedMap(key, fields, w, h, bend, zoom, cardRim = 0) {
    if (cache.has(key)) return cache.get(key);
    // At unit zoom a rounded card has four mirrored corners, constant
    // straight edges and a neutral interior. Fit one corner plus one sample
    // on either straight edge, preserving the original coordinate system.
    const corner = typeof fields === 'function' && zoom === 1 && cardRim > 0 ? Math.ceil(cardRim) + 1 : 0;
    const cols = corner ? Math.min(corner, Math.ceil(w/2)) : w;
    const rows = corner ? Math.min(corner, Math.ceil(h/2)) : h;
    if (typeof fields === 'function') fields = fields(cols, rows);
    const offsets = new Float32Array(cols * rows * 2);
    const magnification = 1 - 1 / zoom;
    let peak = 0;
    for (let i = 0; i < cols * rows; i++) {
        for (let axis = 0; axis < 2; axis++) {
            const pixel = (fields[axis][i] * bend + fields[axis+2][i] * magnification) * (axis ? h : w);
            offsets[i * 2 + axis] = pixel;
            peak = Math.max(peak, Math.abs(pixel));
        }
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const map = ctx.createImageData(w, h);
    const scale = peak * 2;
    const pixel = (dst, src, sx, sy) => {
        map.data[4*dst] = Math.round(127.5 + sx * offsets[2*src] * 255 / (scale || 1));
        map.data[4*dst+1] = Math.round(127.5 + sy * offsets[2*src+1] * 255 / (scale || 1));
        if (fields[4]) map.data[4*dst+2] = fields[4][src];
        map.data[4*dst+3] = 255;
    };
    if (corner) {
        // Flip signed offsets before rounding. Even a zero displacement
        // encodes as 128 on both sides, so subtracting from 255 is lossy.
        const rgba = new Uint32Array(map.data.buffer);
        for (let y = 0; y < rows; y++) {
            const top = y*w, bottom = (h-1-y)*w;
            for (let x = 0; x < cols; x++) {
                const src = y*cols+x;
                pixel(top+x, src, 1, 1);
                pixel(top+w-1-x, src, -1, 1);
                pixel(bottom+x, src, 1, -1);
                pixel(bottom+w-1-x, src, -1, -1);
            }
            rgba.fill(rgba[top+cols-1], top+cols, top+w-cols);
            rgba.fill(rgba[bottom+cols-1], bottom+cols, bottom+w-cols);
        }
        for (let y = rows; y < h-rows; y++) {
            rgba.copyWithin(y*w, (rows-1)*w, rows*w);
        }
    } else {
        for (let i = 0; i < w * h; i++) pixel(i, i, 1, 1);
    }
    ctx.putImageData(map, 0, 0);
    const entry = { url: canvas.toDataURL(), scale };
    cache.set(key, entry);
    bytes += entry.url.length * 2;
    while (bytes > budget || cache.size > 40) {
        const oldest = cache.keys().next().value;
        bytes -= cache.get(oldest).url.length * 2;
        cache.delete(oldest);
    }
    return entry;
}

// Glisse's round/superellipse edge geometry, limited to a small lens surface.
function edge(x, y, w, h, exponent, radius) {
    const qx = Math.abs(x) - w / 2 + radius, qy = Math.abs(y) - h / 2 + radius;
    if (qx <= 0) return { distance: qy - radius, nx: 0, ny: Math.sign(y) };
    if (qy <= 0) return { distance: qx - radius, nx: Math.sign(x), ny: 0 };
    const level = (qx ** exponent + qy ** exponent) ** (1 / exponent);
    const gx = (qx / Math.max(level, .001)) ** (exponent - 1);
    const gy = (qy / Math.max(level, .001)) ** (exponent - 1);
    const length = Math.hypot(gx, gy) || 1;
    return { distance: (level - radius) / length, nx: Math.sign(x) * gx / length, ny: Math.sign(y) * gy / length };
}
// Quartic bezel profile adapted from lens.ts. Normalized Snell refraction.
const profile = Array.from({length:256}, (_, i) => {
    const t=Math.max(.004,i/255), surface=(1-(1-t)**4)**.25;
    const incident=Math.atan((1-t)**3/surface**3);
    return Math.tan(incident-Math.asin(Math.sin(incident)/1.5))*(.6+surface);
});
const maximum = Math.max(...profile);
export function maps(w, h, depth, exponent, radius = h / 2, contrast = 0, cols = w, rows = h) {
    const data=Array.from({length:4},()=>new Float32Array(cols*rows));
    // The displacement map has a spare blue channel. Use it as a soft
    // mask for the outer part of the bezel without another image upload.
    if (contrast) data.push(new Uint8Array(cols*rows));
    const band=depth*h/2,reach=3.2*band;
    for (let row=0;row<rows;row++) for (let col=0;col<cols;col++) {
        const x=col+.5-w/2,y=row+.5-h/2,at=edge(x,y,w,h,exponent,radius);
        const t=Math.min(1,Math.max(0,-at.distance/band));
        const index=t*255, low=Math.floor(index);
        const amount=at.distance<0 && -at.distance<band ? (profile[low]+(profile[Math.min(255,low+1)]-profile[low])*(index-low))/maximum : 0;
        const offset=row*cols+col;
        data[0][offset]=-at.nx*amount*band/w;data[1][offset]=-at.ny*amount*band/h;
        if (contrast) {
            const u=Math.max(0,1-t*(contrast<0 ? 3 : 1.25));
            data[4][offset]=Math.round(255*u*u*(3-2*u));
        }
        // Ease magnification near the edge so it can still see the color
        // beneath it. Limit the shift on long bars and narrow bezels.
        if (contrast>0 && data[4][offset]) {
            const lift=data[4][offset]/255;
            data[2][offset]=(-x+lift*Math.max(-reach,Math.min(reach,.55*x)))/w;
            data[3][offset]=(-y+lift*Math.max(-reach,Math.min(reach,.55*y)))/h;
        } else {
            data[2][offset]=-x/w;data[3][offset]=-y/h;
        }
    }
    return data;
}
// Fit the moving selection once. Its interior magnifies the source and the
// curved shoulders pull the image inward. The mask fades to neutral off-face.
export function selectionMap(pose,settings,box) {
    const w=Math.max(1,Math.round(pose.width)), h=pose.height;
    const depth=settings.rimWidth != null ? settings.depth : Math.max(.42,settings.depth);
    const zoom=pose.zoom, bend=settings.bend*.65;
    const ax=box ? pose.barWidth : 1, ay=box ? pose.barHeight : 1;
    return packedMap(`selection:${w}:${h}:${depth}:${bend}:${zoom}:${ax}:${ay}`,()=>{
        const fields=maps(w,h,depth,2);
        for(let i=0;i<w*h;i++){
            const x=i%w+.5-w/2, y=Math.floor(i/w)+.5-h/2;
            const inside=h/2-Math.hypot(Math.max(0,Math.abs(x)-(w-h)/2),y);
            const fade=Math.max(0,Math.min(1,inside/Math.min(7,h*.15)));
            fields[0][i]*=fade/ax;fields[2][i]*=fade/ax;
            fields[1][i]*=fade/ay;fields[3][i]*=fade/ay;
        }
        return fields;
    },w,h,bend,zoom);
}

// The inner strip already magnifies the labels. Pull ink inward at each
// shoulder, returning toward the original glyph at the very edge. Stretch
// vertically only on the curved ends so the middle of the row stays sharp.
export function labelMap({width,height,barWidth,barHeight}, {bend}, box) {
    const resolution = Math.min(3, 768 / width, 192 / height);
    const w = Math.max(1, Math.round(width * resolution));
    const h = Math.max(1, Math.round(height * resolution));
    const ax = box ? barWidth : 1, ay = box ? barHeight : 1;
    const radius = Math.min(w, h) / 2;
    const reach = radius / resolution;
    return packedMap(`labels:${w}:${h}:${reach}:${ax}:${ay}:${bend}`, () => {
        const fields = Array.from({length:4}, () => new Float32Array(w*h));
        for (let i = 0; i < w*h; i++) {
            const x = i%w + .5 - w/2, y = Math.floor(i/w) + .5 - h/2;
            if (Math.abs(x) <= w/2 - radius) continue;
            const {distance,nx,ny} = edge(x,y,w,h,2,radius);
            const t = Math.min(1, Math.max(0, 1 + distance / (.62 * radius)));
            fields[0][i] = nx * reach * t*t * (.15 - .19*(1-t)) / (w*ax);
            fields[1][i] = -ny * nx*nx * reach * t*t*(3-2*t) * .435 / (h*ay);
        }
        return fields;
    }, w, h, bend, 1);
}
