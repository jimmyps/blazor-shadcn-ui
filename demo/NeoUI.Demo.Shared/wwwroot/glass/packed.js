// The SVG primitive has a single scale for both axes. Store signed pixel
// offsets in R/G and derive the scale from the largest actual displacement.
const cache = new Map();
let bytes = 0;
const budget = 2 * 1024 * 1024;

export function packedMap(key, fields, w, h, bend, zoom) {
    if (cache.has(key)) return cache.get(key);
    if (typeof fields === 'function') fields = fields();
    const offsets = new Float32Array(w * h * 2);
    const magnification = 1 - 1 / zoom;
    let peak = 0;
    for (let i = 0; i < w * h; i++) {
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
    for (let i = 0; i < w * h; i++) {
        map.data[4*i] = Math.round(127.5 + offsets[2*i] * 255 / (scale || 1));
        map.data[4*i+1] = Math.round(127.5 + offsets[2*i+1] * 255 / (scale || 1));
        if (fields[4]) map.data[4*i+2] = fields[4][i];
        map.data[4*i+3] = 255;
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
