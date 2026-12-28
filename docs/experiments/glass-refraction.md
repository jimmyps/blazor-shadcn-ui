# Liquid refraction benchmark

The original study used the shared NeoUI material face at `a2b197c`. The P0 follow-up below covers the integrated WebGL path and the cost of the new curve.

## What counts as a good result?

[duoasa’s article](https://x.com/double_asa/status/2136793813272162596) shows how a grid reveals shape, how a colored object behind overlapping surfaces establishes their order, and how a page can stay readable with fewer glass boundaries. [The accompanying macOS design guide](https://github.com/Duoasa/Liquid-Glass-Design-Spec/blob/main/liquid-glass.md) distinguishes interactive glass from the information under it. In the Application Lab, first try removing decorative cards and dividers. See whether typography, alignment and spacing still communicate the groups. Give each floating action group a shared boundary.

[Apple’s WWDC25 demonstration](https://developer.apple.com/videos/play/wwdc2025/219/?time=349) gives a useful visual test. The circular lens above a multicolor rail has a narrow arc of color on its far edge. A fixed white outline cannot explain that color. Look for three separate cues.

1. **Registration.** At 100% zoom the interior grid should line up with the uncovered grid. The motion of a backdrop should remain continuous.
2. **Curvature.** The sampled coordinates should pull inward near the perimeter and relax toward the interior. Rotating a panel through 90 degrees should preserve the bezel width.
3. **Color at the opposite edge.** Under sufficiently strong curvature a small lens can sample a stripe across its center. Use this as a stress test for clear, lifted controls. A quiet toolbar need not reproduce it.

The WWDC frame is a perspective illustration. It provides no calibrated displacement curve. Chromium SVG is our internal comparison target because the existing packed map uses a quartic surface and Snell refraction. Agreement measures consistency between NeoUI paths. It cannot establish a pixel match to iOS.

## Initial measurements before P0

Playwright Chromium 159.0.8154.112 and WebKit 27.2 on Linux, device scale 1. The benchmark mounts the demo’s shipped `neo-material-face` module over a registered local image. A horizontal and a vertical grayscale ramp encode backdrop coordinates at one gray level per CSS pixel. The harness decodes actual page screenshots and subtracts the uncovered ramp. Each peak below averages the two opposite edges at each distance along the **vertical** centerline, then takes the maximum inward shift. All distances are CSS pixels. Quantization and clipping at the first pixel can change individual readings by about a pixel.

| Shape | Requested width | Chromium SVG | Chromium WebGL 2 | WebKit WebGL 2 | WebKit candidate |
| --- | ---: | ---: | ---: | ---: | ---: |
| Circle 64 × 64 | 8 | 9 | 7.5 | 9 | 9.5 |
| Pill 204 × 60 | 6 | 7 | 6 | 6 | 7 |
| Panel 204 × 128 | 12 | 17 | 15 | 15 | 17 |
| Panel 128 × 204 | 12 | 17 | 8 | 8 | 17 |

The isolated profile uses 170% bend, 55% depth, 100% zoom, light mode and the normal daylight edge boost. Tint, frost, crystal highlights and lighting are off. Saturation is 100%. The calibration profile sets bend to zero. Both the calibration and the interior of the isolated profile stayed within one pixel of the source.

**Orientation defect.** [renderer.js](../../src/NeoUI.Blazor/wwwroot/glass/renderer.js) normalizes the bezel against height. [picture.js](../../src/NeoUI.Blazor/wwwroot/glass/picture.js) reconstructs it using the shorter dimension. For a 128 × 204 face, 12px becomes 7.53px before bending. This affects generic WebGL faces in both browsers. The test panels were generic faces. The existing Card and popup paths already compensated for the conversion. It is independent of the lighting controls.

**Curve difference.** The baseline WebGL shader used a circular falloff. The experiment restores height units and uses the quartic profile from [packed.js](../../src/NeoUI.Blazor/wwwroot/glass/packed.js) with an algebraic form of Snell’s law. Both changes run together. They reuse the current sample count and add shader arithmetic. The following errors are computed from all 152 signed bezel samples across both axes and all four shapes, relative to the matching SVG run.

| Isolated profile | Mean absolute difference | Largest difference |
| --- | ---: | ---: |
| Chromium WebGL 2 | 1.19px | 10px |
| Chromium candidate | 0.03px | 1px |
| WebKit WebGL 2 | 1.14px | 10px |
| WebKit candidate | 0.02px | 1px |

**Zoom can hide the bend.** At the original 129% zoom on a 204px pill, SVG’s horizontal peak is 22.5px and the adjacent interior is already shifted 22px. At 100%, the peak is 6.5px and the interior shift is zero. Judge the change in slope across the bezel as well as the peak. Try 100% on resting navigation before increasing bend or enabling lighting. Keep lift magnification separately tunable.

**Stripe check.** A second image places a 24px gradient stripe starting exactly halfway down the circle. Count rows in the upper quarter on the vertical centerline with blue minus green above 40. At 300% bend, 100% zoom and 14px width, SVG and both candidates return one colored row. Neither baseline WebGL implementation did. At 18px all return two. The wider setting is a stress case outside the normal compact slider range. These measurements concern the shared material face. The moving slider thumb, switch and selection lens have their own painted-source maps and require separate interaction captures.

## Integrated WebGL profile

The WebGL module now converts height-normalized widths to pixels once. The previous panel compensation has been removed. The Notes paper adapter and free inspection lens continue to specify a short-side fraction. The shader uses a rational fit to the normalized quartic profile, preserving its cubic decay. Interior pixels skip edge calculations. Texture resolution, frost, dispersion and sample counts are unchanged.

The [optical check](../../tests/browser/materials-refraction-bench.mjs) now runs the installed module directly. A fifth portrait fixture goes through the Card branch to catch a double conversion. The test checks registration and orientation, color return on the wide stress case and agreement with SVG. It allows mean absolute error up to 0.5px and individual deviations up to 3px across the measured bands.

## Reproduce

Serve the release demo and install the existing browser test dependencies. The Chromium run supplies the SVG reference for WebKit. Run the timed tests separately on an otherwise idle machine. The cost harness reads the old module from git, so keep the baseline commit available or set `NEOUI_BASE` to its equivalent.

```sh
cd tests/browser
export NEOUI_DEMO_URL=http://127.0.0.1:5179
export MATERIAL_SCREENSHOTS=/tmp/neoui-optics
node materials-refraction-bench.mjs
NEOUI_WEBKIT=1 node materials-refraction-bench.mjs
MATERIAL_ROUNDS=9 node materials-refraction-cost.mjs
MATERIAL_ROUNDS=9 NEOUI_WEBKIT=1 node materials-refraction-cost.mjs
```

The [cost harness](../../tests/browser/materials-refraction-cost.mjs) alternates the baseline from `28698e1`, the width correction alone and the working tree. It reuses a single uploaded canvas per variant and moves the crop three pixels per draw. Each batch times 36 draws including the WebGL to canvas copy, with one synchronization read at the end. The first three rounds also measure 108 animation frame intervals per case. Ten unchanged crops after every block must cause zero redraws. Shader compilation, initial uploads, layout and Blazor are outside the timed blocks.

### P0 cost measurements

Linux cloud workspace, 1× density, Playwright Chromium 159 (SwiftShader) and WebKit 27.2, without a hardware GPU. Times in milliseconds. Draw cost is the median of nine batch averages. The frame columns compare baseline and integrated versions. Each path used one initial texture upload, no repeated uploads and zero draws on unchanged crops.

| Engine and crop | Baseline draw | Width only | Integrated draw | Frame p50 | Frame p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chromium 420 × 60 | 12.792 | 12.456 | 12.175 | 16.7 → 16.7 | 16.8 → 16.8 |
| Chromium 204 × 320 | 29.825 | 29.822 | 29.094 | 33.3 → 33.3 | 49.9 → 50.0 |
| WebKit 420 × 60 | 1.611 | 1.611 | 1.694 | 16 → 16 | 18 → 17 |
| WebKit 204 × 320 | 3.778 | 3.417 | 3.556 | 16 → 16 | 17 → 17 |

The direct Snell calculation initially raised the WebKit portrait batch statistic from 3.39 to 3.83ms. The final shader uses the fitted curve and skips interior work. The figures measure warm rendering of a moving crop, without a change in texture or focus. A stable animation callback interval does not prove frame presentation, 120Hz support, battery cost or performance on physical Safari. The large Chromium software-rendered surface still exceeds a 60Hz budget.

The short WebKit bar run rose by 0.083ms. A longer check with `MATERIAL_CASE=bar MATERIAL_ROUNDS=15 MATERIAL_FRAMES=72 NEOUI_WEBKIT=1` measured 1.486ms per draw for both versions, with identical 16ms median and 17ms p95 frame intervals. The short-run difference did not repeat. Across all five optical fixtures, the isolated mean absolute difference from SVG was 0.020px in Chromium and 0.015px in WebKit. The worst individual error across all profiles was 2px. Both orientations and the Card path measured a 17px peak for the 12px profile.

## Tapered crystal rim

The [rim benchmark](../../tests/browser/materials-rim-bench.mjs) compares the checked-out material assets with the pre-taper version at `bd58f28`. It serves the real module graph and stylesheet directly to Playwright. The 520 × 400 CSS pixel fixture has a fixed 320 × 56 bar, a 56 px round button and a 240 × 156 rounded panel above a single scrolling image. The same artwork, viewport and optics are used for both versions.

Run from the repository root with the browser test dependencies installed. Set `CHROMIUM` for an external Chromium binary. Set `NEOUI_WEBKIT=1` for the WebKit runs.

```sh
MATERIAL_FRAMES=120 node tests/browser/materials-rim-bench.mjs
MATERIAL_CASE=press node tests/browser/materials-rim-bench.mjs
NEOUI_WEBKIT=1 MATERIAL_FRAMES=120 node tests/browser/materials-rim-bench.mjs
NEOUI_WEBKIT=1 MATERIAL_CASE=press node tests/browser/materials-rim-bench.mjs
```

The benchmark alternates order over four pairs. Each page warms up for 24 animation frames. The scroll case moves the image behind all three faces. The press case holds the button and sends one pointer move per frame. Frame intervals come from requestAnimationFrame. FPS is the number of measured intervals divided by elapsed time. Canvas counters check additional uploads, press redraws and activity during a 300 ms pause.

### Results

Headless Linux, software graphics, DPR 1, Chromium 159 and WebKit 27.2. Values run from `bd58f28` to the tapered default. The scroll rows cover 480 intervals per version, the press rows 240.

| Workload | Mean FPS | Median interval (ms) | 95th percentile (ms) | Intervals over 20 ms |
| --- | --- | --- | --- | --- |
| Chromium SVG scroll | 59.4 → 59.8 | 16.7 → 16.7 | 16.8 → 16.8 | 4 → 2 |
| WebKit WebGL 2 scroll | 55.3 → 60.6 | 17 → 16 | 23 → 21 | 51 → 26 |
| Chromium SVG press | 59.8 → 59 | 16.7 → 16.7 | 16.8 → 16.8 | 1 → 2 |
| WebKit WebGL 2 press | 60 → 60.3 | 16 → 16 | 17 → 17 | 6 → 3 |

WebKit recorded 342 canvas draws per 120-frame scroll block in both versions. The two builds made zero additional texture uploads after warmup, zero canvas draws during press movement and zero idle draws. Chromium used native SVG with no picture canvas. The five affected library assets together grew by 1,368 bytes when individually gzip-compressed at level 9.

An earlier prototype also painted the shader highlight under the CSS rim. A pixel comparison on the dark Play button showed the sides brightening in WebKit. Tapered faces now suppress that extra light in the renderer. The side pixels stay stable when Rim light changes, and the displaced image underneath stays active.

Timing varied between runs. For example, the unchanged WebKit baseline ranged from 35.9 to 55.3 FPS in two 120-frame scroll runs. The measured rates reflect browser callback spacing, including timestamp rounding. They cannot establish a speedup on hardware or a particular display refresh rate. Physical Safari devices, 120 Hz displays, GPU power and battery consumption remain unmeasured.

### Adaptive rim

When enabled, the native SVG backdrop runs displacement once, then optional edge contrast, then a masked reflection. Each filter consumes the previous result. The contrast stage references the same map image, and the reflection reuses the fitted mask across color and tint changes. WebGL 2 uses the refracted sample and edge normal already available in the picture shader. Both renderers resolve the control’s CSS fill before mixing the highlight, leaving the remaining white glint to CSS. This keeps selected controls and tinted panels consistent.

Run the same benchmark against the original tapered rim at `4910002` with alternating light and dark palettes. The adaptive run checks for three active adaptive surfaces, texture reuse and zero idle draws.

```sh
MATERIAL_ADAPTIVE=1 node tests/browser/materials-rim-bench.mjs
NEOUI_WEBKIT=1 MATERIAL_ADAPTIVE=1 node tests/browser/materials-rim-bench.mjs
```

Four rounds per variant in headless Linux, at device scale 1, gave these scroll results. Both variants used the same 10 px bezel, 30% strength and 160% rim light.

| Renderer | Frames per round | Original FPS | Adaptive FPS | Original / adaptive p95 frame interval |
| --- | ---: | ---: | ---: | ---: |
| Chromium 159, SVG | 60 | 59.8 | 59.0 | 16.8 / 16.8 ms |
| WebKit 27.2, WebGL 2 | 60 | 54.5 | 45.7 | 29 / 43 ms |
| WebKit 27.2, WebGL 2, isolated repeat | 120 | 54.2 | 54.8 | 31 / 29 ms |

The WebKit slowdown did not repeat in the longer run. Both versions made the same number of canvas draws with zero additional texture uploads and zero idle draws. Physical iOS measurements are still pending.

### Pale backdrop contrast

The light palette deepens pale pixels after displacement and edge contrast, before the translucent fill. The weight rises from zero at a mean sRGB channel value of 75% to full strength at 95%. The original sample still supplies the rim highlight. SVG adds a color matrix and composite to the existing final filter. WebGL 2 reuses the sample in the fragment shader. Neither renderer needs a CPU pixel readback.

Compare the original 75% benchmark setting with `bf5a45e` using the adaptive rim on both sides. The fixture alternates light and dark palettes over four rounds per variant. The Component Lab now starts at 90% for standard controls.

```sh
MATERIAL_TINT=1 node tests/browser/materials-rim-bench.mjs
MATERIAL_TINT=1 MATERIAL_FRAMES=120 node tests/browser/materials-rim-bench.mjs
NEOUI_WEBKIT=1 MATERIAL_TINT=1 node tests/browser/materials-rim-bench.mjs
```

| Headless Linux, device scale 1 | Frames per round | Original FPS | Adjusted FPS | Original / adjusted p95 interval |
| --- | ---: | ---: | ---: | ---: |
| Chromium 159, SVG | 60 | 57.6 | 55.4 | 16.8 / 16.8 ms |
| Chromium 159, SVG, longer repeat | 120 | 58.3 | 57.4 | 16.8 / 16.8 ms |
| WebKit 27.2, WebGL 2 | 60 | 37.3 | 41.8 | 47 / 41 ms |

Chromium recorded 7 versus 9 intervals over 20 ms in the longer repeat. WebKit made 168 canvas draws per round on both versions. Both engines recorded zero idle draws and zero additional uploads after warmup. These results measure callback timing on this host. Device performance on iOS remains unverified.
