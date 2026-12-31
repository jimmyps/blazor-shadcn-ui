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
// Adapted from Glisse 91ea5e93786588b57c952ba28add1a4192caecc0, src/internal/drawn.ts.
import { boxUnits, lensField, shapeOf, tuning } from "./lens.js";
export const drawsLens = ()=>boxUnits() && !!stage();
const clamp = (value, min, max)=>Math.min(max, Math.max(min, value));
const VERTEX = `#version 300 es
out vec2 uv;
out vec2 st;
void main() {
  vec2 corner = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  uv = vec2(corner.x + 1.0, 1.0 - corner.y) * 0.5;
  st = (corner + 1.0) * 0.5;
  gl_Position = vec4(corner, 0.0, 1.0);
}`;
const BEND = `#version 300 es
precision highp float;
uniform sampler2D under;
uniform sampler2D field;
uniform vec2 size;
uniform vec2 window;
uniform vec2 origin;
uniform float scale;
uniform float reach;
uniform float split;
in vec2 st;
out vec4 colour;

vec4 at(vec2 point) {
  vec2 from = (origin + point * scale) / window;
  if (any(lessThan(from, vec2(0.0))) || any(greaterThan(from, vec2(1.0)))) return vec4(0.0);
  return texture(under, from);
}

void main() {
  vec2 point = st * size;
  vec2 pull = texture(field, st).rg * reach;
  vec4 red = at(point - pull * (1.0 + 0.2 * split));
  vec4 green = at(point - pull * (1.0 + 0.1 * split));
  vec4 blue = at(point - pull);
  colour = vec4(red.r, green.g, blue.b, (red.a + green.a + blue.a) / 3.0);
}`;
const SOFTEN = `#version 300 es
precision highp float;
uniform sampler2D under;
uniform vec2 stride;
in vec2 st;
out vec4 colour;
void main() {
  vec4 sum = vec4(0.0);
  float total = 0.0;
  for (int i = -8; i <= 8; i++) {
    float x = float(i) * 0.375;
    float weight = exp(-0.5 * x * x);
    sum += texture(under, st + stride * x) * weight;
    total += weight;
  }
  colour = sum / total;
}`;
const FINISH = `#version 300 es
precision highp float;
uniform sampler2D under;
uniform sampler2D field;
uniform float saturation;
uniform float gain;
uniform vec4 tint;
in vec2 uv;
out vec4 colour;
void main() {
  vec4 lens = texture(field, uv);
  vec4 seen = texture(under, uv);
  seen.rgb = min(seen.rgb * gain, seen.a);
  float grey = dot(seen.rgb, vec3(0.2126, 0.7152, 0.0722));
  seen.rgb = clamp(mix(vec3(grey), seen.rgb, saturation), 0.0, seen.a);
  seen.rgb = seen.rgb * (1.0 - tint.a) + tint.rgb * tint.a * seen.a;
  colour = seen * min(lens.b, lens.a);
}`;
let shared;
function stage() {
    if (shared !== undefined) return shared;
    shared = null;
    if (typeof document === "undefined") return null;
    try {
        shared = build();
    } catch  {}
    return shared;
}
function build() {
    const canvas = document.createElement("canvas");
    const paper = document.createElement("canvas");
    const gl = canvas.getContext?.("webgl2", {
        antialias: false,
        depth: false,
        stencil: false
    });
    const pen = paper.getContext?.("2d");
    if (!gl || !pen) return null;
    const step = (fragment, ...names)=>{
        const program = gl.createProgram();
        for (const [type, source] of [
            [
                gl.VERTEX_SHADER,
                VERTEX
            ],
            [
                gl.FRAGMENT_SHADER,
                fragment
            ]
        ]){
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            gl.attachShader(program, shader);
            gl.deleteShader(shader);
        }
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            gl.deleteProgram(program);
            return null;
        }
        gl.useProgram(program);
        gl.uniform1i(gl.getUniformLocation(program, "under"), 0);
        gl.uniform1i(gl.getUniformLocation(program, "field"), 1);
        return {
            program,
            at: Object.fromEntries(names.map((name)=>[
                    name,
                    gl.getUniformLocation(program, name)
                ]))
        };
    };
    const bend = step(BEND, "size", "window", "origin", "scale", "reach", "split");
    const soften = step(SOFTEN, "stride");
    const finish = step(FINISH, "saturation", "gain", "tint");
    if (!bend || !soften || !finish) {
        gl.getExtension("WEBGL_lose_context")?.loseContext();
        return null;
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.enable(gl.SCISSOR_TEST);
    const under = texture(gl);
    const frame = gl.createFramebuffer();
    canvas.addEventListener("webglcontextlost", ()=>{
        if (shared?.gl === gl) shared = null;
    });
    const largest = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096;
    return {
        canvas,
        gl,
        bend,
        soften,
        finish,
        under,
        largest,
        drawn: new Map(),
        frame,
        paper,
        pen
    };
}
function texture(gl) {
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return made;
}
const percent = (value, fallback)=>value?.endsWith("%") ? parseFloat(value) / 100 : value === "left" || value === "top" ? 0 : value === "right" || value === "bottom" ? 1 : fallback;
function rounded(pen, box, radius) {
    pen.beginPath();
    if (radius > 0 && pen.roundRect) pen.roundRect(box.x, box.y, box.width, box.height, Math.min(radius, box.width / 2, box.height / 2));
    else pen.rect(box.x, box.y, box.width, box.height);
}
function place(pen, media, across, down, box, fit, position, radius) {
    if (!across || !down || !box.width || !box.height) return;
    let width = box.width;
    let height = box.height;
    const cover = Math.max(box.width / across, box.height / down);
    const contain = Math.min(box.width / across, box.height / down);
    const scale = fit === "cover" ? cover : fit === "contain" ? contain : fit === "scale-down" ? Math.min(1, contain) : fit === "none" ? 1 : 0;
    if (scale) {
        width = across * scale;
        height = down * scale;
    }
    const [x, y] = position.split(" ");
    pen.save();
    rounded(pen, box, radius);
    pen.clip();
    pen.drawImage(media, box.x + (box.width - width) * percent(x, 0.5), box.y + (box.height - height) * percent(y, 0.5), width, height);
    pen.restore();
}
function split(list) {
    const parts = [];
    let depth = 0;
    let from = 0;
    for(let i = 0; i < list.length; i++){
        if (list[i] === "(") depth++;
        else if (list[i] === ")") depth--;
        else if (list[i] === "," && !depth) {
            parts.push(list.slice(from, i).trim());
            from = i + 1;
        }
    }
    parts.push(list.slice(from).trim());
    return parts;
}
const SIDES = {
    top: 0,
    right: 90,
    bottom: 180,
    left: 270
};
function gradient(pen, value, box) {
    const inner = /^linear-gradient\((.*)\)$/s.exec(value)?.[1];
    if (!inner) return null;
    const stops = split(inner);
    let angle = 180;
    const first = stops[0];
    if (/^-?[\d.]+deg$/.test(first)) {
        angle = parseFloat(first);
        stops.shift();
    } else if (first.startsWith("to ")) {
        const [a, b] = first.slice(3).split(" ");
        if (b === undefined) angle = SIDES[a] ?? 180;
        else {
            const across = a === "left" || b === "left" ? -1 : 1;
            const up = a === "top" || b === "top" ? 1 : -1;
            angle = Math.atan2(across * box.height, up * box.width) * 180 / Math.PI;
        }
        stops.shift();
    }
    const radians = angle * Math.PI / 180;
    const dx = Math.sin(radians);
    const dy = -Math.cos(radians);
    const half = (Math.abs(box.width * dx) + Math.abs(box.height * dy)) / 2;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const made = pen.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half);
    const placed = stops.map((stop)=>{
        const at = /^(.*?)\s+(-?[\d.]+)(%|px)$/.exec(stop);
        return at ? {
            colour: at[1],
            at: at[3] === "%" ? parseFloat(at[2]) / 100 : parseFloat(at[2]) / (2 * half)
        } : {
            colour: stop,
            at: NaN
        };
    });
    if (placed.length < 2) return null;
    if (Number.isNaN(placed[0].at)) placed[0].at = 0;
    if (Number.isNaN(placed.at(-1).at)) placed.at(-1).at = 1;
    for(let i = 1; i < placed.length; i++){
        if (!Number.isNaN(placed[i].at)) continue;
        let next = i;
        while(Number.isNaN(placed[next].at))next++;
        for(let k = i; k < next; k++)placed[k].at = placed[i - 1].at + (placed[next].at - placed[i - 1].at) * (k - i + 1) / (next - i + 1);
    }
    try {
        let last = 0;
        for (const stop of placed)made.addColorStop(last = clamp(Math.max(stop.at, last), 0, 1), stop.colour);
    } catch  {
        return null;
    }
    return made;
}
const images = new Map();
function image(url, loaded) {
    let made = images.get(url);
    if (!made) {
        made = new Image();
        made.crossOrigin = "anonymous";
        made.src = url;
        images.set(url, made);
    }
    if (!made.complete) made.addEventListener("load", loaded, {
        once: true
    });
    return made;
}
const INKED = [
    "fill",
    "stroke",
    "stroke-width",
    "stroke-linecap",
    "stroke-linejoin",
    "stroke-dasharray",
    "opacity",
    "fill-opacity",
    "stroke-opacity"
];
function drawing(element, style) {
    const copy = element.cloneNode(true);
    const originals = [
        element,
        ...element.querySelectorAll("*")
    ];
    const copies = [
        copy,
        ...copy.querySelectorAll("*")
    ];
    originals.forEach((original, i)=>{
        const look = original === element ? style : getComputedStyle(original);
        for (const name of INKED)copies[i].style.setProperty(name, look.getPropertyValue(name));
    });
    const box = element.getBoundingClientRect();
    copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    copy.setAttribute("width", String(box.width || 1));
    copy.setAttribute("height", String(box.height || 1));
    for (const name of [
        "width",
        "height",
        "transform",
        "translate",
        "rotate",
        "scale"
    ])copy.style.removeProperty(name);
    copy.style.color = style.color;
    return `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
}
const transparent = (colour)=>colour === "transparent" || /,\s*0\)$|\/\s*0\)$/.test(colour);
function boxes(element, style, alpha, changed, pieces) {
    const radius = parseFloat(style.borderTopLeftRadius) || 0;
    const colour = style.backgroundColor;
    const layer = split(style.backgroundImage).at(-1);
    const url = /^url\(["']?(.*?)["']?\)$/.exec(layer)?.[1];
    const picture = url ? image(url, changed) : null;
    const filled = !transparent(colour);
    if (filled || layer !== "none") {
        const size = style.backgroundSize.split(",").at(-1).trim();
        const position = style.backgroundPosition.split(",").at(-1).trim();
        pieces.push({
            element,
            alpha,
            media: picture ?? undefined,
            paint (pen, box) {
                if (filled) {
                    pen.fillStyle = colour;
                    rounded(pen, box, radius);
                    pen.fill();
                }
                if (picture) {
                    if (!this.barred && picture.complete && picture.naturalWidth) {
                        const fit = size === "cover" || size === "contain" ? size : size === "auto" ? "none" : "fill";
                        place(pen, picture, picture.naturalWidth, picture.naturalHeight, box, fit, position, radius);
                    }
                    return;
                }
                const fill = gradient(pen, layer, box);
                if (!fill) return;
                pen.fillStyle = fill;
                rounded(pen, box, radius);
                pen.fill();
            }
        });
    }
    const fit = style.objectFit;
    const position = style.objectPosition;
    if (element instanceof HTMLImageElement) {
        if (!element.complete) element.addEventListener("load", changed, {
            once: true
        });
        pieces.push({
            element,
            alpha,
            media: element,
            paint (pen, box) {
                if (!this.barred && element.complete && element.naturalWidth) {
                    place(pen, element, element.naturalWidth, element.naturalHeight, box, fit, position, radius);
                }
            }
        });
    } else if (element instanceof HTMLVideoElement) {
        pieces.push({
            element,
            alpha,
            media: element,
            live: ()=>`${element.currentTime}|${element.readyState}`,
            paint (pen, box) {
                if (!this.barred && element.readyState >= 2) {
                    place(pen, element, element.videoWidth, element.videoHeight, box, fit, position, radius);
                }
            }
        });
    } else if (element instanceof SVGSVGElement) {
        const picture = image(drawing(element, style), changed);
        pieces.push({
            element,
            alpha,
            paint (pen, box) {
                if (picture.complete && picture.naturalWidth) pen.drawImage(picture, box.x, box.y, box.width, box.height);
            }
        });
    } else if (element instanceof HTMLCanvasElement) {
        let frame = 0;
        pieces.push({
            element,
            alpha,
            media: element,
            live: ()=>frame++,
            paint (pen, box) {
                if (!this.barred && element.width && element.height) {
                    place(pen, element, element.width, element.height, box, "fill", position, radius);
                }
            }
        });
    }
}
function words(node, style, pen, origin) {
    const found = [];
    const range = document.createRange();
    const metrics = pen.measureText("x");
    const ascent = metrics.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent;
    const descent = metrics.fontBoundingBoxDescent ?? metrics.actualBoundingBoxDescent;
    const upper = style.textTransform === "uppercase";
    const lower = style.textTransform === "lowercase";
    let word = null;
    let right = 0;
    let top = 0;
    let at = 0;
    for (const letter of node.data){
        range.setStart(node, at);
        range.setEnd(node, at += letter.length);
        const box = range.getClientRects()[0];
        if (!box || !box.width || !letter.trim()) {
            word = null;
            continue;
        }
        if (word && (Math.abs(box.top - top) > box.height / 2 || box.left < right - 1)) word = null;
        if (!word) {
            const baseline = box.top + (box.height - ascent - descent) / 2 + ascent;
            found.push(word = {
                text: "",
                x: box.left - origin.left,
                y: baseline - origin.top
            });
            top = box.top;
        }
        word.text += upper ? letter.toUpperCase() : lower ? letter.toLowerCase() : letter;
        right = box.right;
    }
    return found;
}
function text(node, parent, style, alpha, pen, pieces) {
    if (!node.data.trim()) return;
    const box = parent.getBoundingClientRect();
    const grown = parent instanceof HTMLElement && parent.offsetHeight ? box.height / parent.offsetHeight : 1;
    const font = `${style.fontStyle} ${style.fontWeight} ${parseFloat(style.fontSize) * grown}px ${style.fontFamily}`;
    const spacing = style.letterSpacing === "normal" ? "0px" : `${parseFloat(style.letterSpacing) * grown}px`;
    const colour = style.webkitTextFillColor || style.color;
    pen.font = font;
    const found = words(node, style, pen, box);
    if (!found.length || transparent(colour)) return;
    pieces.push({
        element: parent,
        alpha,
        paint (to, box) {
            to.font = font;
            to.fillStyle = colour;
            to.textBaseline = "alphabetic";
            if ("letterSpacing" in to) to.letterSpacing = spacing;
            for (const word of found)to.fillText(word.text, box.x + word.x, box.y + word.y);
            if ("letterSpacing" in to) to.letterSpacing = "0px";
        }
    });
}
const scenes = new Map();
function scene(source) {
    const found = scenes.get(source);
    if (found) return found;
    const made = {
        source,
        lenses: new Set(),
        pieces: [],
        stale: true,
        version: 0,
        measured: -1,
        from: new DOMRect(),
        boxes: [],
        key: "",
        whole: null,
        stop () {}
    };
    const mark = ()=>{
        made.stale = true;
    };
    const observer = new MutationObserver((records)=>{
        if (records.some((record)=>!(record.target instanceof Element) || !record.target.closest(".lg-drawn"))) mark();
    });
    observer.observe(source, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true
    });
    const resizes = new ResizeObserver(mark);
    resizes.observe(source);
    window.addEventListener("resize", mark);
    source.addEventListener("load", mark, true);
    document.fonts?.addEventListener?.("loadingdone", mark);
    const theme = new MutationObserver(mark);
    theme.observe(document.documentElement, {
        attributes: true
    });
    const palette = source.closest("[data-palette]");
    if (palette) theme.observe(palette, {
        attributes: true,
        attributeFilter: [
            "data-palette"
        ]
    });
    const scheme = matchMedia("(prefers-color-scheme: dark)");
    scheme.addEventListener?.("change", mark);
    made.stop = ()=>{
        theme.disconnect();
        scheme.removeEventListener?.("change", mark);
        observer.disconnect();
        resizes.disconnect();
        window.removeEventListener("resize", mark);
        source.removeEventListener("load", mark, true);
        document.fonts?.removeEventListener?.("loadingdone", mark);
        const { whole } = made;
        if (whole && whole.of === shared) whole.of.gl.deleteTexture(whole.texture);
        made.whole = null;
    };
    scenes.set(source, made);
    return made;
}
function survey(made, pen, changed = ()=>{ made.version++; }) {
    made.stale = false;
    made.version++;
    const pieces = made.pieces = [];
    const visit = (element, alpha)=>{
        const style = getComputedStyle(element);
        if (style.display === "none" || element.classList.contains("lg-drawn")) return;
        alpha *= parseFloat(style.opacity) || 0;
        if (alpha <= 0) return;
        const shown = style.visibility !== "hidden";
        if (shown) boxes(element, style, alpha, changed, pieces);
        if (element instanceof SVGSVGElement) return;
        for (const child of element.childNodes){
            if (child instanceof Element) visit(child, alpha);
            else if (shown && child instanceof Text) text(child, element, style, alpha, pen, pieces);
        }
    };
    visit(made.source, 1);
}
// A bounded, one-shot paint for the application benchmark. The caller owns
// invalidation and the texture. Do not start the inspection lens animation loop.
export function paintRegion(pen, source, changed) {
    const made = {source, version: 0};
    survey(made, pen, changed);
    for (const piece of made.pieces) {
        pen.globalAlpha = piece.alpha;
        piece.paint(pen, piece.element.getBoundingClientRect());
    }
    pen.globalAlpha = 1;
}

function measure(made, frame, pen) {
    if (made.measured === frame) return;
    made.measured = frame;
    if (made.stale) survey(made, pen);
    const from = made.from = made.source.getBoundingClientRect();
    let key = `${made.version}`;
    made.boxes = made.pieces.map((piece)=>{
        const box = piece.element.getBoundingClientRect();
        key += `|${(box.x - from.x).toFixed(2)},${(box.y - from.y).toFixed(2)},${box.width.toFixed(2)},${box.height.toFixed(2)}`;
        if (piece.live) key += `,${piece.live()}`;
        return box;
    });
    made.key = key;
}
function readable(media) {
    const probe = document.createElement("canvas");
    probe.width = probe.height = 1;
    const pen = probe.getContext("2d");
    try {
        pen.drawImage(media, 0, 0, 1, 1);
        pen.getImageData(0, 0, 1, 1);
        return true;
    } catch  {
        return false;
    }
}
function paintInto(on, made, target, left, top, density, across, down, near) {
    const { gl, pen, paper } = on;
    const from = made.from;
    if (paper.width !== across || paper.height !== down) {
        paper.width = across;
        paper.height = down;
    }
    const paint = ()=>{
        pen.setTransform(1, 0, 0, 1, 0, 0);
        pen.clearRect(0, 0, across, down);
        pen.setTransform(density, 0, 0, density, -left * density, -top * density);
        pen.save();
        pen.beginPath();
        pen.rect(from.x, from.y, from.width, from.height);
        pen.clip();
        made.pieces.forEach((piece, i)=>{
            const box = made.boxes[i];
            if (near && (box.right < near.left || box.left > near.right || box.bottom < near.top || box.top > near.bottom)) return;
            pen.globalAlpha = piece.alpha;
            piece.paint(pen, box);
        });
        pen.restore();
    };
    const upload = ()=>{
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, target);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paper);
    };
    paint();
    try {
        upload();
        return true;
    } catch  {
        for (const piece of made.pieces)if (piece.media && !piece.barred) piece.barred = !readable(piece.media);
        paper.width = across;
        paint();
        try {
            upload();
            return true;
        } catch  {
            return false;
        }
    }
}
const WHOLE = 1 << 23;
function paintWhole(on, made, density) {
    const { width, height } = made.from;
    if (!width || !height || made.pieces.some((piece)=>piece.live)) return null;
    const finest = Math.min(density, on.largest / Math.max(width, height), Math.sqrt(WHOLE / (width * height)));
    if (finest < Math.min(density, 2)) return null;
    const key = `${made.key}|${finest}`;
    let whole = made.whole;
    if (whole?.of === on && whole.key === key) return whole;
    if (whole?.of !== on) whole = made.whole = {
        texture: texture(on.gl),
        of: on,
        key: "",
        density: 0,
        across: 0,
        down: 0
    };
    whole.key = "";
    whole.density = finest;
    whole.across = Math.ceil(width * finest);
    whole.down = Math.ceil(height * finest);
    if (!paintInto(on, made, whole.texture, made.from.x, made.from.y, finest, whole.across, whole.down, null)) return null;
    on.paper.width = on.paper.height = 0;
    whole.key = key;
    return whole;
}
const lenses = new Set();
let ticking = 0;
let frames = 0;
function tick() {
    frames++;
    for (const lens of lenses)lens.draw(frames);
    ticking = lenses.size ? requestAnimationFrame(tick) : 0;
}
const fields = new Map();
export function createDrawnLens(glass, content, options, host, failed) {
    const made = scene(content);
    const layer = document.createElement("i");
    layer.className = "lg-drawn";
    layer.setAttribute("aria-hidden", "true");
    const canvas = document.createElement("canvas");
    const to = canvas.getContext("2d");
    layer.append(canvas);
    let active = false;
    let shape = null;
    let reach = 0;
    let dispersion = 0;
    let blur = 0;
    let fieldKey = "";
    let field = null;
    let fieldOf = null;
    let last = "";
    let was = "";
    const read = ()=>{
        const style = getComputedStyle(glass);
        shape = shapeOf(glass, style);
        if (!shape) return;
        ({ reach, dispersion } = tuning(style, shape, options));
        blur = options.blur ?? 0;
        const density = Math.min(devicePixelRatio || 1, 2);
        const key = [
            shape.width,
            shape.height,
            shape.radius,
            shape.exponent ?? 2,
            density,
            options.depth,
            options.dome,
            options.splay
        ].join("|");
        if (key !== fieldKey && field) {
            if (fieldOf === shared) fieldOf.gl.deleteTexture(field);
            field = null;
        }
        fieldKey = key;
        const now = [
            key,
            reach,
            dispersion,
            blur
        ].join("|");
        if (now === was) return;
        was = now;
        last = "";
    };
    const pull = (on)=>{
        if (field && fieldOf === on) return field;
        let drawn = fields.get(fieldKey);
        if (!drawn) {
            if (fields.size > 32) fields.clear();
            const density = Math.min(devicePixelRatio || 1, 2);
            fields.set(fieldKey, drawn = lensField(shape, options, density));
        }
        const { gl } = on;
        gl.activeTexture(gl.TEXTURE1);
        field = texture(gl);
        fieldOf = on;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, drawn.columns, drawn.rows, 0, gl.RGBA, gl.FLOAT, drawn.data);
        return field;
    };
    let broken = false;
    const drawn = {
        draw (frame) {
            if (broken) return;
            try {
                paint(frame);
            } catch  {
                broken = true;
                queueMicrotask(failed);
            }
        }
    };
    function paint(frame) {
        const on = stage();
        if (!on || !to || on.gl.isContextLost()) throw new Error("Content renderer unavailable");
        if (!shape) return;
        if (layer.parentNode !== host) host.prepend(layer);
        const at = glass.getBoundingClientRect();
        if (!at.width || !at.height || at.bottom < 0 || at.right < 0 || at.top > innerHeight || at.left > innerWidth) return;
        measure(made, frame, on.pen);
        const density = Math.min(devicePixelRatio || 1, 3);
        const scale = Math.min(at.width, at.height) / Math.min(shape.width, shape.height);
        const pulled = reach * scale / 2;
        const frost = blur * scale;
        const margin = Math.ceil(Math.abs(pulled) * (1 + 0.2 * dispersion)) + 1;
        const gain = 1, saturation = options.saturation;
        const from = made.from;
        const key = [
            (at.x - from.x).toFixed(2),
            (at.y - from.y).toFixed(2),
            at.width.toFixed(2),
            at.height.toFixed(2),
            density,
            pulled,
            dispersion,
            frost,
            gain,
            saturation,
            fieldKey,
            made.key
        ].join("|");
        if (key === last) return;
        last = key;
        const { gl, pen } = on;
        let under;
        let span;
        let origin;
        let finer = 1;
        const whole = paintWhole(on, made, density);
        if (whole) {
            under = whole.texture;
            span = [
                whole.across,
                whole.down
            ];
            origin = [
                (at.x - from.x) * whole.density,
                (at.y - from.y) * whole.density
            ];
            finer = whole.density / density;
        } else {
            const across = Math.ceil((at.width + 2 * margin) * density);
            const down = Math.ceil((at.height + 2 * margin) * density);
            const near = new DOMRect(at.x - margin, at.y - margin, at.width + 2 * margin, at.height + 2 * margin);
            if (!paintInto(on, made, on.under, near.x, near.y, density, across, down, near)) throw new Error("Content upload failed");
            under = on.under;
            span = [
                across,
                down
            ];
            origin = [
                margin * density,
                margin * density
            ];
        }
        const width = Math.round(at.width * density);
        const height = Math.round(at.height * density);
        if (on.canvas.width < width || on.canvas.height < height) {
            on.canvas.width = Math.max(on.canvas.width, width);
            on.canvas.height = Math.max(on.canvas.height, height);
        }
        const sized = `${width}|${height}`;
        let steps = on.drawn.get(sized);
        if (!steps) {
            if (on.drawn.size >= 16) {
                for (const set of on.drawn.values())for (const each of set)gl.deleteTexture(each);
                on.drawn.clear();
            }
            steps = [
                texture(gl),
                texture(gl),
                texture(gl)
            ];
            for (const each of steps){
                gl.bindTexture(gl.TEXTURE_2D, each);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            }
            on.drawn.set(sized, steps);
        }
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, pull(on));
        gl.activeTexture(gl.TEXTURE0);
        gl.viewport(0, 0, width, height);
        gl.scissor(0, 0, width, height);
        gl.bindFramebuffer(gl.FRAMEBUFFER, on.frame);
        let seen = under;
        const into = (step, target)=>{
            gl.useProgram(step.program);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
            gl.bindTexture(gl.TEXTURE_2D, seen);
            seen = target;
            return step.at;
        };
        const bent = into(on.bend, steps[0]);
        gl.uniform2f(bent.size, width, height);
        gl.uniform2f(bent.window, ...span);
        gl.uniform2f(bent.origin, ...origin);
        gl.uniform1f(bent.scale, finer);
        gl.uniform1f(bent.reach, pulled * density);
        gl.uniform1f(bent.split, dispersion);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        const deviation = frost * density;
        if (deviation >= 0.2) {
            gl.uniform2f(into(on.soften, steps[1]).stride, deviation / width, 0);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            gl.uniform2f(into(on.soften, steps[2]).stride, 0, deviation / height);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(on.finish.program);
        gl.bindTexture(gl.TEXTURE_2D, seen);
        gl.uniform1f(on.finish.at.saturation, saturation);
        gl.uniform1f(on.finish.at.gain, gain);
        gl.uniform4f(on.finish.at.tint, 0, 0, 0, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        } else to.clearRect(0, 0, width, height);
        to.drawImage(on.canvas, 0, on.canvas.height - height, width, height, 0, 0, width, height);
    }
    const lens = {
        setActive (next) {
            if (next === active) return;
            active = next;
            if (active) {
                read();
                host.prepend(layer);
                glass.setAttribute("data-drawn", "");
                made.lenses.add(drawn);
                lenses.add(drawn);
                drawn.draw(frames);
                ticking ||= requestAnimationFrame(tick);
            } else {
                layer.remove();
                glass.removeAttribute("data-drawn");
                made.lenses.delete(drawn);
                lenses.delete(drawn);
                if (!lenses.size) {
                    cancelAnimationFrame(ticking);
                    ticking = 0;
                }
            }
        },
        update () {},
        refit () {
            if (active) read();
        },
        destroy () {
            lens.setActive(false);
            if (field && fieldOf && fieldOf === shared) fieldOf.gl.deleteTexture(field);
            field = null;
            if (made.lenses.size) return;
            made.stop();
            scenes.delete(content);
            if (!scenes.size) {
                fields.clear();
                images.clear();
                const previous = shared;
                shared = undefined;
                if (previous) {
                    const { gl } = previous;
                    for (const pass of [
                        previous.bend,
                        previous.soften,
                        previous.finish
                    ])gl.deleteProgram(pass.program);
                    for (const set of previous.drawn.values())for (const tex of set)gl.deleteTexture(tex);
                    gl.deleteTexture(previous.under);
                    gl.deleteFramebuffer(previous.frame);
                    gl.getExtension("WEBGL_lose_context")?.loseContext();
                }
            }
        }
    };
    return lens;
}
