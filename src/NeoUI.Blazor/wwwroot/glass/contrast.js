// Estimate the backdrop behind the label once per source or layout change.
// Never read back the glass canvas, the page or a moving pointer.
const samples = new WeakMap();
const side = 48;
const luma = (r, g, b) => (.2126*r + .7152*g + .0722*b) / 255;

function thumbnail(image, filter) {
    const key = image.currentSrc + '|' + filter;
    const previous = samples.get(image);
    if (previous?.key === key) return previous.pixels;
    const entry = {key};
    samples.set(image, entry);
    try {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = side;
        const context = canvas.getContext('2d', {willReadFrequently:true});
        if (!context) return;
        context.filter = filter;
        context.drawImage(image, 0, 0, side, side);
        entry.pixels = context.getImageData(0, 0, side, side).data;
        return entry.pixels;
    } catch {
        // An unreadable cross-origin image must not break the CSS or SVG path.
    }
}

function pictureTone({image, at, box, layers}, dark) {
    const style = getComputedStyle(image);
    const pixels = thumbnail(image, style.filter);
    if (!pixels) return;
    const [px, py] = style.objectPosition.split(' ').map(v => parseFloat(v) / 100);
    const fit = Math.max(at.width / image.naturalWidth, at.height / image.naturalHeight);
    const width = image.naturalWidth * fit, height = image.naturalHeight * fit;
    const x = box.left - at.left - (at.width - width) * px;
    const y = box.top - at.top - (at.height - height) * py;
    // Check the least favorable patch under the central text/icon area.
    const cell = n => Math.min(side-1, Math.max(0, Math.floor(n * side)));
    let tone;
    for (const u of [.3, .5, .7]) {
        for (const v of [.4, .6]) {
            const i = 4 * (cell((x + box.width*u)/width) + side*cell((y + box.height*v)/height));
            if (pixels[i+3] !== 255) continue;
            let t = luma(pixels[i], pixels[i+1], pixels[i+2]);
            // Match the panel fills sampled by the lens. Keep the same nine
            // probes and shared thumbnail, including on native SVG.
            if (layers) for (const {bounds:[cx,cy,w,h],paint:[r,g,b,a],radius} of layers) {
                const dx = Math.max(0, Math.abs(box.width*u-cx)-w+radius);
                const dy = Math.max(0, Math.abs(box.height*v-cy)-h+radius);
                if (dx*dx+dy*dy <= radius*radius)
                    t = t*(1-a) + a*(.2126*r + .7152*g + .0722*b);
            }
            tone = tone == null ? t : dark ? Math.max(tone,t) : Math.min(tone,t);
        }
    }
    return tone;
}

// Ordinary application surfaces often have no image. Stop at unknown layers
// instead of assuming a gradient, translucent panel or video is opaque.
function solidTone(element) {
    for (let el = element.parentElement?.parentElement; el; el = el.parentElement) {
        const style = getComputedStyle(el);
        if (style.backgroundImage !== 'none') return;
        const color = style.backgroundColor;
        if (color === 'rgba(0, 0, 0, 0)') continue;
        const rgb = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color);
        if (rgb) return luma(+rgb[1], +rgb[2], +rgb[3]);
        // NeoUI's theme surfaces use neutral OKLCH colors.
        const neutral = /^oklch\(([\d.]+) 0 [^ /]+\)$/.exec(color);
        if (neutral) return 1.055 * (+neutral[1]) ** 1.25 - .055;
        return;
    }
}

export function needsContrast(element, source, palette) {
    const dark = palette === 'dark';
    const tone = source ? pictureTone(source, dark) : solidTone(element);
    // Calibrated against compact controls including the white contact light.
    return tone != null && (dark ? tone > .27 : tone < .32);
}
