# Liquid Glass research and decisions

NeoUI owns component behavior, keyboard access, focus and the portal lifecycle. The browser renderer adds optics to the existing surface. Keep the underlying DOM interactive and use CSS frost wherever an accurate source is unavailable.

## What we learned

| Reference and sampled revision | Finding | NeoUI decision |
|---|---|---|
| [Glisse](https://github.com/0kzh/glisse/tree/91ea5e93786588b57c952ba28add1a4192caecc0/src/internal) | Quartic edge geometry, dispersion and a shared WebGL stage give control over the rim. Sharing an SVG definition still leaves per-surface compositing work. Its HTML painter reconstructs supported content into textures. | Adapted the geometry and picture shader with [MIT attribution](glass.md#attribution). Kept the React wrappers out. The [marked HTML experiment](glass.md#marked-html-on-webkit) shares one bounded scene between lenses. |
| [glassy-liquid](https://github.com/9und30/glassy-liquid/tree/2361eb1f03979703db988180028ccc6d5fc23fe5) | A single displacement pass can be enough without dispersion. Visibility tracking, batched reads before writes and cached nine-slice maps reduce repeated work. | Use [frame scheduling](../../src/NeoUI.Blazor/wwwroot/glass/frames.js) and [packed displacement](../../src/NeoUI.Blazor/wwwroot/glass/packed.js) where appropriate. Preserve chromatic detail on surfaces designed for it. Nine-slice resizing remains a candidate. |
| [Bilal’s Liquid Glass UI](https://github.com/bilalgursen/liquid-glass/tree/ad0248ef3aa88eaf67835584d72e754365d2ec1e/src/components/liquid-glass) | Reconstruct only nearby content, cache a wider region than the current lens and refresh it when touched content changes. Fixed and sticky layers need separate treatment. A shared context reduces setup while local canvas copies still cost time. | Share media resources. Investigate regional HTML reuse on known, bounded layers. Avoid full-page capture on every frame. Measure reflection freshness separately from scrolling. |
| [Moerat](https://github.com/unzoid/liquid-glass/tree/b9844c349a5412d02c7441ccaad6e849eb98bf07/packages/liquid-glass/src/motion) | Separate press magnification from optical strength. Compare velocity and acceleration as inputs to deformation. | [Motion study](glass-roadmap.md#motion-reference-for-device-review) only. The 220 ms minimum lift is a candidate to test against rapid taps. Preserve cancellation and reduced motion. |

[Duoasa’s design guidance](glass-refraction.md) informed the grid, stacking-order and readability checks. Moerat and Duoasa were separate references outside the three-library timing study.

## Original comparison

The standalone NeoUI glass benchmark kit pinned the first three revisions above and a snapshot of the published demo. It contains the fixture sources, raw traces, images and summary. On software Chromium, three runs per case measured scroll presentations over live DOM with eight 208 × 52 pills.

| Historical fixture | Median scroll presentations/s | p95 gap (ms) |
|---|---:|---:|
| NeoUI | 19.74 | 75.16 |
| glassy-liquid | 58.00 | 22.18 |
| Glisse | 6.23 | 246.91 |
| Bilal | 50.04 | 36.01 |
| NeoUI CSS frost | 58.78 | 23.48 |

The fixtures used different optics. Stopping stationary tracking eliminated roughly 480 idle callbacks/s across eight NeoUI lenses, yet scrolling still measured 18.06 presentations/s. Setting dispersion to zero alone yielded 18.02. Packing X/Y displacement and removing RGB recombination reached 58.20, with visible changes at some edges. Bilal submitted about 8.12 GL draws/s **in total** across eight surfaces. Page motion alone cannot establish lens freshness.

## Interaction lessons

The original study also opened, cancelled and reopened menus by keyboard under normal and reduced motion. The eight checks across the external controls restored focus after cancellation and committed Export once on the second opening. They did not test activating the disabled item. The historical NeoUI fixture had no corresponding popup.

- [glassy-liquid Menu](https://github.com/9und30/glassy-liquid/blob/2361eb1f03979703db988180028ccc6d5fc23fe5/src/components/menu.ts) supports a continuous press, drag and release. Its keyboard path kept focus on the trigger. Preserve a tap alternative and keyboard navigation when experimenting with drag.
- [Glisse Menu](https://github.com/0kzh/glisse/blob/91ea5e93786588b57c952ba28add1a4192caecc0/src/menu.tsx) adapts its entrance to available space. Keep placement, collision handling and focus under the component’s control.
- [Bilal’s popup](https://github.com/bilalgursen/liquid-glass/blob/ad0248ef3aa88eaf67835584d72e754365d2ec1e/src/components/liquid-glass/glass-popup.tsx) separates the visual transition from selection and dismissal. Keep NeoUI’s fade on menu exit and test Escape during entry, focus restoration, disabled items and rapid reopen with both frost and enhanced rendering.

## Applying this to P6

The [application benchmarks](glass-application-bench.md) measure animation callback gaps in real Blazor scenes. Keep those results separate from the historical presentation traces. Luma is the base C# preset for Liquid. P6a focused on cards. P6b reduced some rendering costs without a consistent application-wide win.

For scrolling bars, test picture-only, HTML-only and boundary crossings. Retain full resolution and existing optical settings. Compare the cached result against a fresh capture at identical coordinates, including reversals and content changes. Count captures, uploads, draws and idle work. Check clipping, source order and disposal. Prefer the shipped path if quality or the frame budget is uncertain. A physical Safari trace is still required to qualify 60 Hz scrolling.

[The regional WebKit trial](glass-application-bench.md#component-lab-comparison) kept the horizontal bars on WebGL over the store overview and catalog. Keeping the original artwork texture alive fixed a dark 2× return mismatch. Keep this optional while measuring the extra memory and the timing of reflected pixels on hardware.

[P6d](glass-application-bench.md#p6d--full-scroll-range) extends this comparison to the store captions and the bottom of the page. It shows why a full return sweep matters. A 600 px scroll misses later transitions and does not force eviction of the first section. The earlier [60.6 fps WebKit result](glass-refraction.md#results) moved one picture behind three faces. The [journal and Notes studies](glass-material.md) registered their own artwork and text. Neither workload establishes arbitrary DOM fidelity or a frame budget for overlapping controls, continuously changing media or unregistered content. Keep the CSS path available.
