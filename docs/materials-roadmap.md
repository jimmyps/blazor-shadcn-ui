# Materials roadmap

[Design and rendering contract](materials.md)

## P0 · Prove the rendering changes

1. Coalesce demand-driven updates. Remove stationary per-surface polling without losing the first scroll update or the final position.
2. Add a reusable single displacement map with a scale derived from actual offsets. Preserve the RGB path for high quality.
3. Gate P1 on a fresh repeat of the original eight-surface Chromium test. Look for zero stationary callbacks, better p95 presentation gaps and improved scrolling over the advanced path. Inspect the optical difference.

## P1 · Exercise the architecture

1. Pool WebGL2 picture contexts, shader and textures. Count contexts and uploads across eight lenses. Test final release and remount.
2. Share one popup transition across real NeoUI Select, Dropdown Menu and Popover. Verify cancellation, keyboard selection and focus restoration with motion enabled and reduced.
3. Bring Classic, Sculpted, Frosted and Liquid to the live demo switcher. Keep the same artwork, selections and editable content when switching. Include light and dark and independent lighting adjustment.

## P2 · Before widening adoption

- Measure on integrated graphics, mobile Safari and physical 60/120 Hz displays. Compare energy, frame age and video memory. Profile copy overhead against the direct canvas.
- Exercise press-drag-release, nested overlays, edge flipping, screen readers and touch. Add hardware-specific visual regression baselines.
- Extend to segmented controls, tabs, switches and sliders, then floating toolbars, sheets and dialogs. Validate dense screens before any package proposal.

## P0 measurements

Linux Chromium 156 with ANGLE SwiftShader, 4 CPU cores and a virtual display near 60 Hz. These are medians from nine runs of the [eight-pill comparison](materials.md#repeat-the-rendering-benchmark). The original browser assets were recovered from the archived demo. The source branch containing the previous Razor pages was unavailable.

| Renderer | Scroll FPS | p95 gap (ms) | Idle callbacks/s | Scroll CPU cores |
| --- | ---: | ---: | ---: | ---: |
| Baseline | 18.64 | 76.18 | 484.14 | 1.14 |
| Advanced | 19.63 | 67.44 | 0.00 | 1.16 |
| Standard | 56.28 | 23.73 | 0.00 | 0.84 |

The updated Advanced sample was byte-identical to the original still. Standard removes color separation and changes two-axis quantization. At CSS resolution, 4.11% of pixels inside the eight pills differed from the original by over 16 levels in at least one 8-bit channel. This single backdrop cannot establish optical equivalence. These figures do not measure device energy, hardware frame rates or picture-lens latency.
