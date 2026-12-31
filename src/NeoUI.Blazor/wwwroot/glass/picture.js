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
const VERTEX = `#version 300 es
out vec2 st;
void main() {
  vec2 corner = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  st = vec2(corner.x + 1.0, 1.0 - corner.y) * 0.5;
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

// Lengths are in the canvas's pixels. `under` is the media, which lies over
// `span` pixels with the glass's corner `origin` into it, `finest` being how
// many of its texels a pixel covers, as a level of detail.
//
// The colours split as the system's foreground pass splits them: seven
// readings along the bend, red weighted to the far end, blue to the near,
// green between.
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D under;
uniform vec2 size;
uniform float radius;
uniform float curve;
uniform float depth;
uniform float bend;
uniform float split;
uniform float zoom;
uniform float soft;
uniform float finest;
uniform vec2 origin;
uniform vec2 span;
uniform vec4 liveBounds; // image bounds in lens pixels, zero for an opaque lens
uniform vec4 surround; // solid page behind the image, if known
uniform float saturation;
uniform float edgeContrast;
uniform vec3 light;
uniform float pixelDensity;
uniform vec4 crystal; // power, lip width, bottom scale, reach
uniform vec3 rimMix; // white share, chroma gain, headroom
uniform vec4 glassFill;
uniform float tintGain;
uniform float neutralShade;
uniform bool uniformShade;
uniform vec2 fieldTone;
uniform int count;
uniform vec4 boxes[4];
uniform float rounds[4];
uniform float blurs[4];
uniform vec4 paints[4];
uniform vec2 tones[4]; // fitted Card saturation and pale backdrop gain
in vec2 st;
out vec4 colour;

// A coarse level read once shows its texels as blocks. Nine readings a texel
// apart, weighted as a Gaussian, one level finer, are as soft and smooth.
vec3 media(vec2 point, float level) {
  vec2 uv = (origin + point) / span;
  if (level < 0.5) return textureLod(under, uv, level).rgb;
  float finer = max(level - 1.0, 0.0);
  vec2 step_ = exp2(finer) / vec2(textureSize(under, 0));
  vec3 sum = textureLod(under, uv, finer).rgb * 4.0;
  sum += (textureLod(under, uv + vec2(step_.x, 0.0), finer).rgb + textureLod(under, uv - vec2(step_.x, 0.0), finer).rgb +
          textureLod(under, uv + vec2(0.0, step_.y), finer).rgb + textureLod(under, uv - vec2(0.0, step_.y), finer).rgb) * 2.0;
  sum += textureLod(under, uv + step_, finer).rgb + textureLod(under, uv - step_, finer).rgb +
         textureLod(under, uv + vec2(step_.x, -step_.y), finer).rgb + textureLod(under, uv + vec2(-step_.x, step_.y), finer).rgb;
  return sum / 16.0;
}

// The way a corner's curve faces where it passes through a point, the curve
// being x^e + y^e = 1: e is 2 for a circle's and more for a squarer one, as
// CSS's corner-shape has it (see lens.ts). The larger of the two is brought
// to 1 first, as a high power of a small number is nothing at all.
vec2 facing(vec2 at, float e) {
  return normalize(pow(at / max(at.x, at.y), vec2(e - 1.0)));
}

// The point of that curve in line with a point, from the corner's centre.
vec2 onto(vec2 at, float e) {
  float most = max(at.x, at.y);
  return at / (most * pow(pow(at.x / most, e) + pow(at.y / most, e), 1.0 / e));
}

// How far outside a rounded box's edge a point is, given how far past the
// centre of its nearest corner it is, the corner being r across. In a corner
// squarer than a circle's there's no formula for it: from the point of the
// curve it's in line with, it's a few steps along the curve to the nearest.
float outside(vec2 corner, float r, float e) {
  if (e == 2.0 || r <= 0.0 || corner.x <= 0.0 || corner.y <= 0.0)
    return length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - r;
  vec2 at = corner / r;
  vec2 near = onto(at, e);
  for (int i = 0; i < 6; i++) {
    vec2 along = facing(near, e).yx * vec2(-1.0, 1.0);
    near = onto(max(near + along * dot(at - near, along), 1e-6), e);
  }
  return sign(dot(at - near, facing(near, e))) * distance(at, near) * r;
}

// The same displaced color feeds the Card and the child lens. Apply the
// pale backdrop response before each translucent tint, as in native SVG.
vec3 deepen(vec3 src, float gain, float shade) {
  float mean = dot(src, vec3(1.0 / 3.0));
  float pale = clamp(5.0 * mean - 3.75, 0.0, 1.0);
  vec3 rich = src + gain * (0.72 * src - 0.46 * mean - 0.30);
  vec3 result = mix(src, clamp(rich, 0.0, 1.0), pale);
  if (shade > 0.0) {
    // Same low-chroma falloff as the SVG delta matrix in paleBackdrop.
    float chroma = max(rich.r, max(rich.g, rich.b)) - min(rich.r, min(rich.g, rich.b));
    result *= 1.0 - shade * (uniformShade ? pale : clamp(pale - chroma / 0.06, 0.0, 1.0));
  }
  return result;
}

// What's under the glass at a point: the media, if there is any, then each
// layer over it, a rounded box of one colour, softened as far as the frost.
vec3 seen(vec2 point, float level) {
  if (count == 0 && surround.a == 0.0) return media(point, level);
  // Composite the intermediate panel fills before the lens samples them.
  // Fold their frost into the source mip level to reuse the single texture.
  vec4 areas = vec4(0.0);
  int first = 0;
  vec3 sampleColor = vec3(0.0);
  float variance = 0.0;
  // Approximate the Gaussian edge spread of the overlying frost on a
  // rounded fill. The fill's own blur affects only what lies behind it.
  float feather = max(0.5, exp2(soft) * 0.8);
  for (int i = 0; i < 4; i++) {
    if (i >= count) break;
    float away = outside(abs(point - boxes[i].xy) - boxes[i].zw + rounds[i], rounds[i], 2.0);
    float area = 1.0 - smoothstep(-feather, feather, away);
    // Opaque layers hide the image and every layer below them.
    if (area * paints[i].a >= 1.0) {
      first = i + 1;
      sampleColor = paints[i].rgb;
    }
    areas[i] = area;
    variance += area * blurs[i] * blurs[i];
  }
  if (first == 0) {
    if (variance > 0.0) {
      float base = exp2(level - finest);
      level = finest + 0.5 * log2(base * base + 6.25 * variance);
    }
    sampleColor = media(point, level);
    if (surround.a > 0.0) {
      vec2 inside = min(point - liveBounds.xy, liveBounds.zw - point);
      float band = sqrt(feather * feather + 4.0 * variance);
      sampleColor = mix(surround.rgb, sampleColor, smoothstep(-band, band, min(inside.x, inside.y)));
    }
  }
  for (int i = first; i < 4; i++) {
    if (i >= count) break;
    vec3 below = sampleColor;
    if (tones[i].y > 0.0) {
      float grey = dot(below, vec3(0.2126, 0.7152, 0.0722));
      below = deepen(clamp(mix(vec3(grey), below, tones[i].x), 0.0, 1.0), tones[i].y, 0.0);
    }
    sampleColor = mix(sampleColor, mix(below, paints[i].rgb, paints[i].a), areas[i]);
  }
  return sampleColor;
}

void main() {
  vec2 point = st * size;
  vec2 from = point - size * 0.5;
  float edge = outside(abs(from) - size * 0.5 + radius, radius, curve);

  vec2 base = size * 0.5 + from / zoom;
  vec2 spread = vec2(0.0), out_ = vec2(0.0);
  float daylight = 0.0, x = 1.0;
  // Interior pixels only need the magnified backdrop and its color treatment.
  bool rim = edge > -max(max(depth, crystal.y), max(light.x, light.z));
  if (rim) {
    // The way in from the rim, turned smoothly round each corner.
    vec2 round = abs(from) - size * 0.5 + radius;
    out_ = round.x > 0.0 && round.y > 0.0
      ? sign(from) * (curve == 2.0 ? normalize(round) : facing(round, curve))
      : round.x > round.y ? vec2(sign(from.x), 0.0) : vec2(0.0, sign(from.y));

    x = clamp(-edge / max(depth, 0.001), 0.0, 1.0);
    // Rational fit to the normalized quartic Snell profile in packed.js.
    // The peak is at ~0.8% of the band. Clamp there, then approach zero
    // with the same cubic falloff. No extra samples or per-pixel trig.
    float u = max(x, 0.008);
    float t = 1.0 - u;
    float numerator = 0.529806 + u * (948.3156 + u * 182.0165);
    float denominator = 1.0 + u * (845.049 + u * (3305.103 - u * 2568.891));
    float pull = bend * t*t*t * numerator / denominator;
    base -= out_ * pull;
    // Match the bounded zoom falloff in the SVG displacement map.
    if (edgeContrast > 0.0) {
      daylight = 1.0 - smoothstep(0.0, 0.8, x);
      float reach = 3.2 * depth;
      base += clamp(0.55 * from, -reach, reach) * (1.0 - 1.0 / zoom) * daylight;
    }
    spread = out_ * pull * split;
  }
  // Hand off to the frosted page beyond the image. Follow the displaced
  // sample, so the boundary bends with the glass instead of cutting the rim.
  float coverage = 1.0;
  if (liveBounds.z > liveBounds.x) {
    vec2 inside = min(base - liveBounds.xy, liveBounds.zw - base);
    float band = exp2(soft) * 0.8;
    float offset = surround.a * 1.5 * band;
    coverage = smoothstep(-band, band, min(inside.x, inside.y) + offset);
    if (coverage <= 0.0) { colour = vec4(0.0); return; }
  }
  // Refract the coordinates of the uniformly frosted backdrop. Sharpening
  // the edge independently brings strokes of the underlying text into focus.
  float level = max(0.0, finest + soft);

  // One call site keeps the layer compositor and nine-tap blur from being
  // expanded seven times. The interior reads once. Preserve the rim's tap
  // order, channel weights and blur as the dispersion widens.
  bool disperse = dot(spread, spread) >= 0.04;
  float wide = disperse ? max(level, finest + log2(max(length(spread) / 3.0, 1.0))) : level;
  const float offsets[7] = float[7](1.0, 0.6667, 0.3333, 0.0, -0.3333, -0.6667, -1.0);
  const vec3 weights[7] = vec3[7](
    vec3(1,0,0), vec3(0.6667,0.3333,0), vec3(0.3333,0.6667,0),
    vec3(0,1,0), vec3(0,0.6667,0.3333), vec3(0,0.3333,0.6667), vec3(0,0,1));
  vec3 sum = vec3(0.0);
  for (int i = 0; i < (disperse ? 7 : 1); i++) {
    vec3 tap = seen(disperse ? base + spread * offsets[i] : base, wide);
    sum += disperse ? tap * weights[i] : tap;
  }
  // seen composites opaque RGB. Coverage is applied once at the boundary.
  vec4 shown = vec4(disperse ? sum / vec3(2.0, 3.0, 2.0) : sum, 1.0);

  // Colours are held times their alpha.
  float grey = dot(shown.rgb, vec3(0.2126, 0.7152, 0.0722));
  shown.rgb = clamp(mix(vec3(grey), shown.rgb, saturation), 0.0, shown.a);
  // Match the SVG saturation/screen treatment at the same frost level.
  if (rim && edgeContrast != 0.0 && depth > 0.0) {
    bool dark = edgeContrast < 0.0;
    vec3 vivid = dark ? shown.rgb * (2.7 - 1.7 * shown.rgb)
                      : mix(vec3(dot(shown.rgb, vec3(0.213, 0.715, 0.072))), shown.rgb, 1.85);
    float band = dark ? 1.0 - smoothstep(0.0, 1.0 / 3.0, x) : daylight;
    shown.rgb = mix(shown.rgb, clamp(vivid, 0.0, shown.a), band);
  }

  // The rim catches the light as the system's key and fill highlights do: a
  // fine line along the edge and a soft glow inside it, brightest where they
  // face the light from the upper left and, less, its echo from the lower right.
  if (rim && light.y > 0.0) {
    float line = clamp(1.0 + edge / light.x, 0.0, 1.0);
    float glow = clamp(1.0 + edge / light.z, 0.0, 1.0);
    float key = clamp(dot(out_, vec2(-0.7071, -0.7071)), 0.0, 1.0);
    float fill = clamp(dot(out_, vec2(0.7071, 0.7071)), 0.0, 1.0);
    float lit = light.y * (0.3 + 0.7 * max(key, 0.6 * fill)) * max(line * line, 0.45 * glow * glow);
    shown = mix(shown, vec4(1.0), min(lit, 1.0));
  }
  // Match paleBackdrop in renderer.js. Adjust only the refracted color
  // before tinting, so the lens and the highlight keep their original inputs.
  vec3 src = shown.rgb;
  if (tintGain > 0.0) shown.rgb = deepen(src, tintGain, neutralShade);
  // Reuse the refracted sample and corner normal. Match adaptiveBand in
  // renderer.js, including the neutral highlight painted above the canvas.
  if (crystal.x >= 0.0) {
    vec3 body = shown.rgb;
    shown.rgb = mix(body, glassFill.rgb, glassFill.a);
    // Match fieldBody in renderer.js using the same displaced sample.
    if (fieldTone.y > 0.0) {
      float luma = dot(src, vec3(0.2126, 0.7152, 0.0722));
      float chroma = max(body.r, max(body.g, body.b)) - min(body.r, min(body.g, body.b));
      float amount = clamp(7.0 * luma - 5.2, 0.0, 1.0);
      if (!uniformShade) amount *= clamp(1.5 - 25.0 * chroma, 0.0, 1.0);
      vec3 field = fieldTone.x + 0.83 * (src - 0.97);
      shown.rgb = mix(shown.rgb, clamp(field, 0.0, 1.0), amount * fieldTone.y);
    }
    if (rim && -edge <= crystal.y && edge <= 0.0) {
      float n = abs(out_.y);
      float u = -edge / max(0.001, crystal.y * n * n);
      if (u < 1.0) {
        float t = degrees(acos(min(n, 1.0))) / crystal.w;
        float arc = t < 0.3 ? 1.0 - t * 0.4183 : t < 0.67 ? 0.87451 - (t - 0.3) * 1.543 : max(0.0, 0.302 * (1.0 - t) / 0.33);
        float lip = u <= 0.34 ? 1.0 : u < 0.69 ? 1.0 - (u - 0.34) * 2.095 : 0.26667 * (1.0 - u) / 0.31;
        float g = lip * arc * crystal.x * (from.y > 0.0 ? crystal.z : 1.0);
        g *= clamp(-edge - 0.5 * pixelDensity + 0.5, 0.0, 1.0);
        float m = rimMix.z;
        bool dark = m > 1.0;
        float grey = dot(src, dark ? vec3(0.16, 0.715, 0.125) : vec3(1.0 / 3.0));
        vec3 shine = (vec3(dark ? 1.0 : 1.055) + (m - 1.0) * shown.rgb + rimMix.y * (src - grey)) / m;
        float weight = min(1.0, m * (1.0 - rimMix.x) * g / (1.0 - rimMix.x * g));
        shown.rgb = mix(shown.rgb, clamp(shine, 0.0, 1.0), weight);
      }
    }
  }
  colour = shown * (coverage * clamp(0.5 - edge, 0.0, 1.0));
}`;


// Framework-independent adapter for the local still-artwork lens. Shader above
// is Glisse optics.ts, pinned to 91ea5e93786588b57c952ba28add1a4192caecc0.
// No React wrapper, DOM capture, render loop, or .NET callbacks.

// Share the stage, program and immutable source textures. Copy each completed
// frame synchronously before the next lens can reuse the drawing buffer.
export const maxLensArea = 180000;
let shared;
function createStage() {
    const stage=document.createElement('canvas');
    const gl=stage.getContext('webgl2',{alpha:true,antialias:false,depth:false,stencil:false,premultipliedAlpha:true});
    if(!gl) throw new Error('WebGL 2 unavailable');
    const clients=new Set(), textures=new Map(), shaders=[];
    let program;
    const lost=event=>{
        event.preventDefault();
        for(const client of [...clients]) client.changed();
    };
    const dispose=()=>{
        stage.removeEventListener('webglcontextlost',lost);
        for(const {texture} of textures.values()) gl.deleteTexture(texture);
        textures.clear();
        if(program)gl.deleteProgram(program);
        for(const shader of shaders)gl.deleteShader(shader);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
    try {
        program=gl.createProgram();
        for(const [type,code]of [[gl.VERTEX_SHADER,VERTEX],[gl.FRAGMENT_SHADER,FRAGMENT]]) {
            const shader=gl.createShader(type);shaders.push(shader);gl.shaderSource(shader,code);gl.compileShader(shader);
            if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error('Glass shader compile failed: '+gl.getShaderInfoLog(shader));
            gl.attachShader(program,shader);
        }
        gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error('Glass shader link failed: '+gl.getProgramInfoLog(program));
        gl.useProgram(program);gl.uniform1i(gl.getUniformLocation(program,'under'),0);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
        const uniform=name=>gl.getUniformLocation(program,name);
        const at=Object.fromEntries(['size','radius','curve','depth','bend','split','zoom','soft','finest','origin','span','liveBounds','surround','saturation','edgeContrast','pixelDensity','crystal','rimMix','glassFill','tintGain','neutralShade','uniformShade','fieldTone','light','count','boxes[0]','paints[0]','tones[0]','rounds[0]','blurs[0]'].map(n=>[n,uniform(n)]));

        stage.addEventListener('webglcontextlost',lost);
        const maximum=Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),8192);
        function acquire(key,image,filter) {
            let entry=textures.get(key);
            if (!entry) {
                const raster=image instanceof HTMLCanvasElement;
                const scale=raster ? 1 : Math.min(1,maximum/image.naturalWidth,maximum/image.naturalHeight);
                const paper=raster ? image : document.createElement('canvas');
                if (!raster) {
                    paper.width=Math.max(1,Math.floor(image.naturalWidth*scale));
                    paper.height=Math.max(1,Math.floor(image.naturalHeight*scale));
                    const pen=paper.getContext('2d');
                    pen.filter=filter;
                    pen.drawImage(image,0,0,paper.width,paper.height);
                }
                const {width:tw,height:th}=paper;
                const texture=gl.createTexture();
                try {
                    gl.bindTexture(gl.TEXTURE_2D,texture);
                    for(const [name,value] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])
                        gl.texParameteri(gl.TEXTURE_2D,name,value);
                    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,paper);
                    gl.generateMipmap(gl.TEXTURE_2D);
                    if(gl.getError()!==gl.NO_ERROR) throw new Error('Glass texture upload failed');
                } catch(error) {
                    gl.deleteTexture(texture);
                    throw error;
                }
                entry={key,texture,tw,th,refs:0};
                textures.set(key,entry);
            }
            entry.refs++;
            return entry;
        }
        // Optional regional scene. Reuse only an already uploaded picture.
        // This reference cannot keep the stage alive after its last lens.
        function retain(key) {
            const entry=textures.get(key);
            if (!entry) return;
            entry.refs++;
            let held=true;
            return ()=>{
                if (held && textures.get(key)===entry) release(entry);
                held=false;
            };
        }
        function release(entry) {
            if(entry && --entry.refs===0) {
                gl.deleteTexture(entry.texture);
                textures.delete(entry.key);
            }
        }
        // Cache only the straight, reusable rows, with a shared 8 MiB RGBA8
        // limit. Allocation is optional. The 2D copy remains available under
        // memory pressure or if the driver cannot supply a complete target.
        let cachedPixels=0;
        function reserveRows(width,rows) {
            const pixels=width*rows;
            if (cachedPixels+pixels>2*1024*1024) return null;
            const fb=gl.createFramebuffer(), buffer=gl.createRenderbuffer();
            let ready=false;
            try {
                if (!fb || !buffer) return null;
                gl.bindRenderbuffer(gl.RENDERBUFFER,buffer);
                gl.renderbufferStorage(gl.RENDERBUFFER,gl.RGBA8,width,rows);
                gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,fb);
                gl.framebufferRenderbuffer(gl.DRAW_FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,buffer);
                ready=gl.checkFramebufferStatus(gl.DRAW_FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
            } finally {
                gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,null);
                gl.bindRenderbuffer(gl.RENDERBUFFER,null);
                if (!ready) {
                    gl.deleteFramebuffer(fb);
                    gl.deleteRenderbuffer(buffer);
                }
            }
            if (!ready) return null;
            cachedPixels+=pixels;
            return {width,rows,fb,release() {
                gl.deleteFramebuffer(fb);
                gl.deleteRenderbuffer(buffer);
                cachedPixels-=pixels;
            }};
        }
        return {gl,stage,at,clients,acquire,retain,release,dispose,reserveRows};
    } catch(error) {
        dispose();
        throw error;
    }
}

// Tapered faces have their own reflection. Skip the untapered shader light
// so it cannot brighten the sides or invalidate cached CSS-only light edits.
export function rimLight(element) {
    if (element.hasAttribute('data-rim-taper')) return 0;
    const css=getComputedStyle(element);
    if (element.localName==='neo-material-face' && css.getPropertyValue('--neo-liquid-crystal-rim').trim()==='0') return 0;
    const base=parseFloat(css.getPropertyValue('--glass-rim')) || 0;
    const gain=parseFloat(css.getPropertyValue('--rim-light'));
    const boost=parseFloat(css.getPropertyValue('--rim-contrast'));
    return base/100*(Number.isFinite(gain) ? gain : 1)*(boost ? .25 : 1);
}

function pictureKey(image,filter) {
    return [image.currentSrc||image.src,image.naturalWidth,image.naturalHeight,filter].join('|');
}

// The caller releases the returned reference when leaving a bounded scene.
export function retainPicture(image) {
    return shared?.retain(pictureKey(image,getComputedStyle(image).filter));
}

export function createPictureLens(surface,image,changed,card=false,bar=false) {
    const canvas=document.createElement('canvas');
    canvas.className='neo-glass-webgl';
    canvas.setAttribute('aria-hidden','true');
    const output=canvas.getContext('2d',{alpha:true});
    if (!output) return null;
    try { shared ??= createStage(); }
    catch(error) {surface.dataset.webglFallback=error.message;return null;}
    const pool=shared;
    const {gl,stage,at,clients}=pool;
    const client={changed};
    clients.add(client);
    let entry,history,last='',lastY,uploads=0,draws=0;
    return {
        canvas,
        destroy() {
            if(!clients.delete(client))return;
            history?.release();
            canvas.remove();
            pool.release(entry);
            if(!clients.size) {
                pool.dispose();
                shared=null;
            }
        },
        draw(options,source) {
            if(!clients.has(client)||gl.isContextLost())return false;
            const {box,at:scene,visible=scene,rasterKey,layers=[],live,surround}=source;
            if (bar && source.image) image=source.image;
            const css=rasterKey ? null : getComputedStyle(image);
            const own=rasterKey ? [image.width,image.height] : [image.naturalWidth,image.naturalHeight];
            if ((!rasterKey && !image.complete)||!own[0]||!own[1])return false;
            const textureKey=rasterKey ?? pictureKey(image,css.filter);
            const density=Math.min(devicePixelRatio||1,2),width=Math.round(box.width*density),height=Math.round(box.height*density);
            const fit=Math.max(scene.width/own[0],scene.height/own[1]);
            const iw=rasterKey ? scene.width : own[0]*fit,ih=rasterKey ? scene.height : own[1]*fit;
            const position=rasterKey ? [0,0] : css.objectPosition.split(' ').map(v=>parseFloat(v)/100);
            const x=scene.left+(scene.width-iw)*(position[0]??.5),y=scene.top+(scene.height-ih)*(position[1]??.5);
            const rim=rasterKey ? 0 : rimLight(surface.parentElement);
            const bounds=live ? [visible.left-box.left,visible.top-box.top,visible.right-box.left,visible.bottom-box.top] : null;
            const originX=(box.left-x)*density,originY=(box.top-y)*density;
            const cropX=card ? originX : (box.left-x).toFixed(3);
            const cropY=card ? originY : (box.top-y).toFixed(3);
            const key=[textureKey,bounds,surround,layers.length && JSON.stringify(layers),width,height,density,cropX,iw,ih,options.depth,options.bend,options.dispersion,options.zoom,options.lensBlur,options.squircle,options.saturation,rim,options.radius,options.edgeContrast,options.finishKey].join('|');
            if(last===key && lastY===cropY)return true;

            try {
                if (entry?.key!==textureKey) {
                    const next=pool.acquire(textureKey,image,css?.filter);
                    pool.release(entry);
                    entry=next;
                    if(entry.refs===1) uploads++;
                    canvas.dataset.textureUploads=String(uploads);
                }
                const {tw,th,texture}=entry;
                gl.bindTexture(gl.TEXTURE_2D,texture);
                // Keep the pill and its shorter toolbars in a single bounded
                // drawing buffer. Never inherit a tall panel for a small bar.
                const reuse=(card || (bar && stage.height<=Math.max(height,80*density))) &&
                    Math.max(width,stage.width)*Math.max(height,stage.height)<=maxLensArea*density*density;
                if(stage.width<width || (!reuse && stage.width!==width))stage.width=width;
                if(stage.height<height || (!reuse && stage.height!==height))stage.height=height;
                if(canvas.width!==width)canvas.width=width;
                if(canvas.height!==height)canvas.height=height;
                gl.viewport(0,0,width,height);
                // The full-screen triangle writes even the transparent corners.
                // Only the active bar viewport is copied to the visible canvas.
                if (!bar) gl.clear(gl.COLOR_BUFFER_BIT);
                // renderer.js fits the bezel relative to height, like the SVG map.
                // Free lenses and the paper adapter use a short-side fraction.
                const short=Math.min(width,height);
                const depth=options.depth*(options.renderer ? height : short)/2;
                const radius=rasterKey || options.control ? options.radius*density : short/2;
                gl.uniform2f(at.size,width,height);gl.uniform1f(at.radius,radius);gl.uniform1f(at.curve,2+2*options.squircle);
                gl.uniform1f(at.depth,depth);gl.uniform1f(at.bend,options.bend*depth);gl.uniform1f(at.split,.2*options.dispersion);gl.uniform1f(at.zoom,options.zoom);
                gl.uniform2f(at.origin,originX,originY);gl.uniform2f(at.span,iw*density,ih*density);
                if (bounds) gl.uniform4fv(at.liveBounds,bounds.map(v=>v*density));
                else gl.uniform4f(at.liveBounds,0,0,0,0);
                if (surround) gl.uniform4fv(at.surround,surround);
                else gl.uniform4f(at.surround,0,0,0,0);
                gl.uniform1f(at.finest,Math.log2(Math.max(tw/(iw*density),th/(ih*density),1e-3)));
                gl.uniform1f(at.soft,Math.log2(Math.max(1,2.5*options.lensBlur*density)));
                gl.uniform1f(at.saturation,options.saturation/100);
                gl.uniform1f(at.edgeContrast,options.edgeContrast || 0);
                gl.uniform1f(at.tintGain,options.tintGain || 0);
                gl.uniform1f(at.neutralShade,options.shade || 0);
                gl.uniform1i(at.uniformShade,options.uniformShade ? 1 : 0);
                gl.uniform2f(at.fieldTone,options.fieldTone ?? 0,options.fieldMix || 0);
                const c=options.crystal;
                if(c) {
                    gl.uniform1f(at.pixelDensity,density);
                    gl.uniform4f(at.crystal,c.power,c.lip*density,c.bottom,c.reach);
                    gl.uniform3f(at.rimMix,c.white,c.gain,c.headroom);
                    gl.uniform4fv(at.glassFill,c.paint);
                } else gl.uniform4f(at.crystal,-1,0,0,0);
                gl.uniform3f(at.light,1.5*density,rim,Math.max(1.5*density,.07*short));
                gl.uniform1i(at.count,layers.length);
                if (layers.length) {
                    gl.uniform4fv(at['boxes[0]'],layers.flatMap(l=>l.bounds.map(v=>v*density)));
                    gl.uniform4fv(at['paints[0]'],layers.flatMap(l=>l.paint));
                    gl.uniform2fv(at['tones[0]'],layers.flatMap(l=>l.tone ?? [1,0]));
                    gl.uniform1fv(at['rounds[0]'],layers.map(l=>l.radius*density));
                    gl.uniform1fv(at['blurs[0]'],layers.map(l=>l.blur*density));
                }

                // At unit zoom the straight sides and interior sample the same texels
                // after a whole-pixel vertical translation. Reuse only the overlap,
                // excluding both frames' curved ends and the newly exposed strip.
                const dy=card ? originY-lastY : 0;
                const inset=Math.ceil(Math.max(radius,depth,1.5*density,.07*short,(c?.lip||0)*density))+1;
                const top=inset+Math.max(0,-dy), bottom=inset+Math.max(0,dy);
                const reusable=card && options.zoom===1 && source.local && !rasterKey && !live &&
                    !surround && !layers.length && 2*inset<height*.75;
                const shift=reusable && last===key && Number.isInteger(dy) && top+bottom<height*.75;
                const rows=height-2*inset;
                if (history && (!reusable || history.width!==width || history.rows!==rows)) {
                    history.release();
                    history=null;
                }
                output.globalCompositeOperation='copy';
                if (shift) {
                    // GL uses bottom-left coordinates. Translate without sampling
                    // the old 2D output or rescaling its device pixels.
                    if (history) {
                        gl.bindFramebuffer(gl.READ_FRAMEBUFFER,history.fb);
                        const start=bottom-dy-inset;
                        gl.blitFramebuffer(0,start,width,start+height-top-bottom,
                            0,bottom,width,height-top,gl.COLOR_BUFFER_BIT,gl.NEAREST);
                        gl.bindFramebuffer(gl.READ_FRAMEBUFFER,null);
                    }
                    gl.enable(gl.SCISSOR_TEST);
                    try {
                        gl.scissor(0,height-top,width,top);
                        gl.drawArrays(gl.TRIANGLES,0,3);
                        gl.scissor(0,0,width,bottom);
                        gl.drawArrays(gl.TRIANGLES,0,3);
                    } finally { gl.disable(gl.SCISSOR_TEST); }
                    if (!history) {
                        const count=height-top-bottom;
                        output.drawImage(canvas,0,top+dy,width,count,0,top,width,count);
                        output.globalCompositeOperation='source-over';
                    }
                } else gl.drawArrays(gl.TRIANGLES,0,3);
                if (reusable && !shift && !history) history=pool.reserveRows(width,rows);
                if (history) {
                    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,history.fb);
                    gl.blitFramebuffer(0,inset,width,height-inset,0,0,width,rows,gl.COLOR_BUFFER_BIT,gl.NEAREST);
                    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,null);
                }
                if (bar && (width!==stage.width || height!==stage.height))
                    output.drawImage(stage,0,stage.height-height,width,height,0,0,width,height);
                else output.drawImage(stage,0,height-stage.height);
                lastY=cropY;
                if(canvas.parentElement!==surface)surface.append(canvas);
                last=key;
                canvas.dataset.draws=String(++draws);
                return true;
            } catch(error) {
                surface.dataset.webglFallback=String(error.message);
                return false;
            }
        }
    };
}
