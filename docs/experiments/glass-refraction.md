# Liquid refraction benchmark

This study tests the shared NeoUI material face at `a2b197c`. The candidate runs only inside Playwright. No consumer markup, shipping effects or defaults change.

## What counts as a good result?

[duoasa’s article](https://x.com/double_asa/status/2136793813272162596) shows how a grid reveals shape, how a colored object behind overlapping surfaces establishes their order, and how a page can stay readable with fewer glass boundaries. [The accompanying macOS design guide](https://github.com/Duoasa/Liquid-Glass-Design-Spec/blob/main/liquid-glass.md) distinguishes interactive glass from the information under it. In the Application Lab, first try removing decorative cards and dividers. See whether typography, alignment and spacing still communicate the groups. Give each floating action group a shared boundary.

[Apple’s WWDC25 demonstration](https://developer.apple.com/videos/play/wwdc2025/219/?time=349) gives a useful visual test. The circular lens above a multicolor rail has a narrow arc of color on its far edge. A fixed white outline cannot explain that color. Look for three separate cues.

1. **Registration.** At 100% zoom the interior grid should line up with the uncovered grid. The motion of a backdrop should remain continuous.
2. **Curvature.** The sampled coordinates should pull inward near the perimeter and relax toward the interior. Rotating a panel through 90 degrees should preserve the bezel width.
3. **Color at the opposite edge.** Under sufficiently strong curvature a small lens can sample a stripe across its center. Use this as a stress test for clear, lifted controls. A quiet toolbar need not reproduce it.

The WWDC frame is a perspective illustration. It provides no calibrated displacement curve. Chromium SVG is our internal comparison target because the existing packed map uses a quartic surface and Snell refraction. Agreement measures consistency between NeoUI paths. It cannot establish a pixel match to iOS.

## Measured results

Playwright Chromium 159.0.8154.112 and WebKit 27.2 on Linux, device scale 1. The benchmark mounts the demo’s shipped `neo-material-face` module over a registered local image. A horizontal and a vertical grayscale ramp encode backdrop coordinates at one gray level per CSS pixel. The harness decodes actual page screenshots and subtracts the uncovered ramp. Each peak below averages the two opposite edges at each distance along the **vertical** centerline, then takes the maximum inward shift. All distances are CSS pixels. Quantization and clipping at the first pixel can change individual readings by about a pixel.

| Shape | Requested width | Chromium SVG | Chromium WebGL 2 | WebKit WebGL 2 | WebKit candidate |
| --- | ---: | ---: | ---: | ---: | ---: |
| Circle 64 × 64 | 8 | 9 | 7.5 | 9 | 9.5 |
| Pill 204 × 60 | 6 | 7 | 6 | 6 | 7 |
| Panel 204 × 128 | 12 | 17 | 15 | 15 | 17 |
| Panel 128 × 204 | 12 | 17 | 8 | 8 | 17 |

The isolated profile uses 170% bend, 55% depth, 100% zoom, light mode and the normal daylight edge boost. Tint, frost, crystal highlights and lighting are off. Saturation is 100%. The calibration profile sets bend to zero. Both the calibration and the interior of the isolated profile stayed within one pixel of the source.

**Orientation defect.** [renderer.js](../../src/NeoUI.Blazor/wwwroot/glass/renderer.js) normalizes the bezel against height. [picture.js](../../src/NeoUI.Blazor/wwwroot/glass/picture.js) reconstructs it using the shorter dimension. For a 128 × 204 face, 12px becomes 7.53px before bending. This affects WebGL in both browsers. It is independent of the lighting controls.

**Curve difference.** The current WebGL shader uses a circular falloff. The experiment restores height units and uses the quartic profile from [packed.js](../../src/NeoUI.Blazor/wwwroot/glass/packed.js) with an algebraic form of Snell’s law. Both changes run together. They reuse the current sample count and add shader arithmetic. The following errors are computed from all 152 signed bezel samples across both axes and all four shapes, relative to the matching SVG run.

| Isolated profile | Mean absolute difference | Largest difference |
| --- | ---: | ---: |
| Chromium WebGL 2 | 1.19px | 10px |
| Chromium candidate | 0.03px | 1px |
| WebKit WebGL 2 | 1.14px | 10px |
| WebKit candidate | 0.02px | 1px |

**Zoom can hide the bend.** At the current 129% zoom on a 204px pill, SVG’s horizontal peak is 22.5px and the adjacent interior is already shifted 22px. At 100%, the peak is 6.5px and the interior shift is zero. Judge the change in slope across the bezel as well as the peak. Try 100% on resting navigation before increasing bend or enabling lighting. Keep lift magnification separately tunable.

**Stripe check.** A second image places a 24px gradient stripe starting exactly halfway down the circle. Count rows in the upper quarter on the vertical centerline with blue minus green above 40. At 300% bend, 100% zoom and 14px width, SVG and both candidates return one colored row. Neither current WebGL implementation does. At 18px all return two. The wider setting is a stress case outside the normal compact slider range. These measurements concern the shared material face. The moving slider thumb, switch and selection lens have their own painted-source maps and require separate interaction captures.

## Reproduce

Serve the demo on the local port below and install the existing browser test dependencies. The Chromium baseline supplies the reference for subsequent runs. The test fails if the requested renderer falls back.

```sh
cd tests/browser
export NEOUI_DEMO_URL=http://127.0.0.1:5179
export MATERIAL_SCREENSHOTS=/tmp/neoui-optics
node materials-refraction-bench.mjs
NEOUI_WEBKIT=1 node materials-refraction-bench.mjs
NEOUI_MATCH_OPTICS=1 node materials-refraction-bench.mjs
NEOUI_MATCH_OPTICS=1 NEOUI_WEBKIT=1 node materials-refraction-bench.mjs
```

The [harness](../../tests/browser/materials-refraction-bench.mjs) saves full centerline traces and grid captures under `baseline` and `candidate`. Each image has four 244px square tiles ordered circle, pill, wide panel and tall panel. Compare the same profile across engines. The candidate substitutes shader source in the isolated page only.

Before adopting it, profile the orientation fix separately from the curve, test 2× and 3× on physical Safari, move real text and color behind the glass, and measure frame pacing, uploads and power. The present experiment measures static optical behavior only.
