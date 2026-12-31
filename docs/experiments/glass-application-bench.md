# Liquid and Luma application benchmarks

The [benchmark page](/experiments/neoui/benchmark?preset=liquid) uses the same Blazor components and sample data as the Component Lab. Open it with `?preset=luma` for the baseline. The Lab's Solid card setting alone does not select the Luma C# classes. Each benchmark page pins the preset's style variant and material for the scene and its portals. Both share the Lab palette and typography. The picker does not persist theme changes.

For the four WebAssembly and Interactive Server configurations under network latency, see [P6e interaction benchmarks](glass-interactions.md).

## Reproduce

Serve a Release build of NeoUI.Demo.Wasm with route fallback to index.html. Install the Playwright dependencies in `tests/browser`. Run one browser at a time from the repository root, on an otherwise idle machine.

```sh
export NEOUI_DEMO_URL=http://127.0.0.1:5179
node tests/browser/materials-application-bench.mjs > chromium.json
NEOUI_WEBKIT=1 node tests/browser/materials-application-bench.mjs > webkit.json
```

Use `MATERIAL_DARK=1` for the dark palette. Set `MATERIAL_CASE=application,bars` to isolate navigation. Omit it for all eight scenarios. Increase `MATERIAL_ROUNDS` in multiples of two to balance order. The default is two rounds, Luma then Liquid followed by Liquid then Luma. Each theme gets a fresh browser context per round. The harness blocks external requests and uses the local images and Quill bundle.

## What the numbers mean

- The scroll test warms each path and then writes a fixed sequence of scroll positions from inside the page. It records the intervals between animation callbacks in milliseconds. Each sweep goes forward and back with 24 steps per direction by default. Median and nearest-rank p95 pool all recorded gaps per scenario and theme. A higher p95 means more time between callbacks in the slower frames. These intervals measure callback cadence, not frames presented to a display.
- The viewport is 1100 × 760. The scene is 840 px wide except for the 580 px form, where the calendar stacks below the fields. Travel is 600 px for navigation and the 100-row table, 200 px for forms, 120 px for the dashboard and 100 px for settings and editors. The test fails if the scene cannot scroll the specified distance. Dashboard and Settings use the same NeoUI ToggleGroup and Select in both variants.
- The settings and table actions measure from synthetic click through the animation callback after the expected status or first order changes. The first pair warms up the control. Six further toggles or page changes are measured per round. This includes Blazor work but excludes physical input and display latency.
- For Edit album the harness checks for the input appearing on open and disappearing on save. The first cycle warms up the dialog. Three more cycles per round contribute to the medians. Mount time excludes the rest of the entry animation. Removal time includes the exit animation. The glass face count must return to baseline after each close.
- The raw samples include renderer tags and WebGL picture canvas counters where available. For a stable set of canvases, the two counters are draws and texture uploads during the sweep plus 400 ms of settling, then during 500 ms at rest. A missing or changed set yields null. These counters do not cover native SVG, all GPU operations or energy consumption.

## First application baseline

Measured in light mode on a four-vCPU Linux cloud host without a hardware GPU. The Release WebAssembly build uses the P5 components at `3def23f` with the new benchmark route. No application renderer or visual defaults changed. Each browser ran separately, using automatic renderer selection. The tables show milliseconds, with 96 scroll intervals per cell, 12 settings and paging actions per theme and six measured dialog cycles per theme. Lower is better. Use this run to select profiling targets. Software rendering, scheduling and the small interaction samples limit comparisons with real devices.

### Chromium 159.0.8154.112

| Scrolling | Luma median | Liquid median | Luma p95 | Liquid p95 |
|---|---:|---:|---:|---:|
| AppBar and Sidebar | 16.7 | 66.6 | 50 | 116.6 |
| Navigation pill and toolbars | 16.7 | 33.4 | 83.3 | 116.6 |
| Dashboard | 50 | 200 | 100 | 416.6 |
| Settings | 33.3 | 200 | 50 | 383.4 |
| Form and calendar | 16.7 | 166.6 | 33.4 | 333.3 |
| DataTable, 100 rows | 33.3 | 66.7 | 50.1 | 150 |
| Advanced editors | 33.3 | 266.7 | 83.4 | 483.3 |

| Interaction | Luma median | Liquid median |
|---|---:|---:|
| Toggle New orders | 59.8 | 137 |
| Change page | 313.8 | 305.3 |
| Mount dialog input | 43.5 | 87.6 |
| Remove dialog input | 377.2 | 1119.7 |

Chromium selected native SVG backdrop filters. Paging was close in the two themes even though the Liquid table scrolled more slowly. The six-card dashboard and the advanced editors were expensive across both orders. A 100-row page had no glass faces on the rows themselves. Dialog removal includes the time the portal keeps the input mounted, which can exceed the visible part of the animation.

### Playwright WebKit 27.2

| Scrolling | Luma median | Liquid median | Luma p95 | Liquid p95 |
|---|---:|---:|---:|---:|
| AppBar and Sidebar | 128 | 193 | 910 | 1019 |
| Navigation pill and toolbars | 131 | 158 | 246 | 437 |
| Dashboard | 341 | 692 | 645 | 1134 |
| Settings | 281 | 585 | 400 | 1152 |
| Form and calendar | 212 | 558 | 293 | 1015 |
| DataTable, 100 rows | 113 | 85 | 184 | 254 |
| Advanced editors | 253 | 798 | 353 | 1150 |

| Interaction | Luma median | Liquid median |
|---|---:|---:|
| Toggle New orders | 335 | 146 |
| Change page | 532 | 488 |
| Mount dialog input | 54 | 88 |
| Remove dialog input | 452 | 1294 |

The Linux WebKit baseline was slow even with Luma. Compare the two themes within each browser. WebKit used WebGL picture lenses in the form, table and editor scenes. Some renderer tags were absent before warm-up and some canvases changed during movement. Only the table had a stable nonempty canvas set across both measured runs. Its three canvases recorded no new draws or uploads during row scrolling or the subsequent idle window. The harness now samples renderer tags and selects canvases after warm-up.

The table's median scroll interval improved in WebKit, but its p95 rose. In both browsers, the largest sustained scrolling costs were in the advanced editors and multi-card views. The dialog's face count recovered after each close, even though input removal took much longer in Liquid.

### Card diagnostic

To test the cost of card refraction, override only the cards in the benchmark browser. This changes the visual treatment for the experiment. It leaves embedded controls on their normal path.

```sh
MATERIAL_CASE=dashboard,settings,forms,writing MATERIAL_CARD_CSS=1 node tests/browser/materials-application-bench.mjs > css-cards.json
```

The diagnostic repeated both orders in Chromium. The table compares median scroll intervals from the two runs in milliseconds. Computed styles confirmed CSS frost on all six dashboard cards, three settings cards, two form cards and two editor cards.

| Scene | Luma in diagnostic | Liquid default | Liquid with CSS cards |
|---|---:|---:|---:|
| Dashboard | 50 | 200 | 66.6 |
| Settings | 33.3 | 200 | 83.3 |
| Form and calendar | 16.7 | 166.6 | 83.4 |
| Advanced editors | 33.4 | 266.7 | 250 |

Card rendering is a strong candidate for profiling in the dashboard and settings. The CSS override barely moved the editor result. Isolate the editor glass surfaces and text rendering separately before changing any defaults. Inspect the time between dialog close, animation completion and portal removal independently of the scrolling work.

This first comparison does not qualify cold startup, dark mode, GPU memory, accessibility, physical Safari, touch input, or 60/120 Hz devices. Repeat on target hardware before choosing a production optimization.

## P6a · Card refraction

Use two Release servers with the same benchmark route, assets and components. Point `NEOUI_BASE_URL` at the previous renderer and `NEOUI_DEMO_URL` at the revision. Both Liquid runs use the same Liquid preset. Luma runs on the revised server. With both URLs set, round one runs Luma, Previous, Liquid and round two reverses that order.

```sh
export NEOUI_BASE_URL=http://127.0.0.1:5178
export NEOUI_DEMO_URL=http://127.0.0.1:5179
export MATERIAL_CASE=dashboard,settings MATERIAL_STEPS=12
NEOUI_WEBKIT=1 node tests/browser/materials-application-bench.mjs > webkit-cards.json
node tests/browser/materials-application-bench.mjs > chromium-cards.json
MATERIAL_CARD_WEBGL=1 node tests/browser/materials-application-bench.mjs > webgl-cards.json
node tests/browser/materials-card-fit-bench.mjs > fit.json
node --test tests/browser/materials-card-optics.spec.mjs
NEOUI_WEBKIT=1 node --test tests/browser/materials-card-optics.spec.mjs
```

### Where the work changed

- At 100% zoom, the packed SVG displacement map needs one rounded corner and one sample of each straight edge. Reflecting signed offsets before rounding preserves the contrast mask, scale and zero-displacement value. The cache still stores the complete map. This reduces setup and resize work. The browser still composites the same filters while scrolling.
- WebGL reuses the overlapping rows of the previous card canvas on whole-device-pixel vertical scrolls over local artwork at 100% zoom. Both curved ends and the exposed strip are shaded again. Changes in optics, source, horizontal position or size require a full draw. Fractional shifts, large jumps, layered backdrops and live overlays also keep full draws. The shared drawing buffer can accommodate different card sizes within the existing area limit.
- No reduction in pixel density, frost, dispersion, lighting, tint or scroll update rate. The default renderer selection is unchanged. Forcing WebGL on Chromium isolates the shader path. Only cards get that override.

### Quality checks

The browser tests compare PNGs and displacement scales for 36 combinations of size, curvature, contrast, bend and zoom. They also compare full and incremental WebGL canvas pixels at 2× density, covering both scroll directions, fractional offsets, jumps, zoom, resize and nonlocal sources. Both Chromium and WebKit passed. The allowed maximum WebGL channel difference is 1 out of 255.

A separate Chromium WebGL dashboard comparison captured all six card canvases and the composited scene at scroll offsets 0, 24, 57, 120 and 44 px. The maximum channel difference was 1. In a 32-step, 7 px scroll diagnostic, the sum of the viewport or scissor areas at draw time fell from 12,763,413 to 4,632,402 pixels. Drawing buffer dimension writes fell from 186 to zero. The two strips require two draw calls per updated card. These counts exclude clears, copying and compositing.

### P6a measurements

The previous server ran the P5 renderer at `3def23f` with the benchmark route. The second server used a copy of that Release WebAssembly output with the three changed glass modules. The same software-rendered Linux host ran two rounds per browser in light mode, with 48 measured frame intervals per cell. The table shows **median / p95 in ms**. The last column shows the percentage of callback intervals over 16.7 ms after rounding to 0.1 ms, in Luma / previous / revised order.

| Browser and scene | Luma | Previous Liquid | Revised Liquid | Over budget (%) |
|---|---:|---:|---:|---:|
| Chromium SVG · Dashboard | 50 / 66.7 | 166.7 / 316.6 | 166.7 / 300 | 91.7 / 93.8 / 95.8 |
| Chromium SVG · Settings | 33.2 / 50 | 183.3 / 283.4 | 183.4 / 283.3 | 60.4 / 97.9 / 91.7 |
| WebKit WebGL · Dashboard | 359 / 585 | 700 / 1386 | 626 / 1011 | 100 / 100 / 100 |
| WebKit WebGL · Settings | 316 / 466 | 620 / 830 | 643 / 934 | 100 / 100 / 100 |
| Chromium forced WebGL · Dashboard | 50 / 66.7 | 533.3 / 600 | 283.3 / 650 | 93.8 / 95.8 / 95.8 |
| Chromium forced WebGL · Settings | 33.3 / 50 | 500 / 600 | 233.3 / 333.3 | 62.5 / 97.9 / 95.8 |

**SVG setup.** The fit benchmark alternates the previous and revised modules in a single Chromium page. Each trial builds and PNG-encodes the three distinct dashboard maps at 780 × 228, 249 × 129 and 382 × 180, with new cache keys. Two warm-ups precede 20 trials per implementation. Median time dropped from 62.1 to 14.0 ms (77%) and p95 from 93.9 to 24.9 ms. All scales and PNG data URLs matched the previous implementation. This excludes page loading, compositing and the independent lighting mask. Warm SVG scrolling showed no meaningful median change.

**WebGL scrolling.** WebKit's dashboard median improved 11% and p95 improved 27%. Settings took 4% longer at the median and 13% longer at p95. In the Chromium WebGL diagnostic the median improved 47% on Dashboard and 53% on Settings. Dashboard p95 was worse in this diagnostic, with one revised round having a 250 ms median and the other 383 ms. The WebGL counters showed the same number of canvas updates before and after, no new texture uploads during the sweeps and no draws or uploads in the idle window. These counters count completed canvas updates, including updates using two strips.

The Settings toggle median in ms (Luma / previous / revised) was 43.6 / 140.2 / 177.6 in native Chromium, 346 / 153 / 141 in WebKit and 42.2 / 67.9 / 68.9 in the Chromium WebGL diagnostic. These are small samples of 12 actions per cell. The host showed considerable variation across rounds.

**Settings follow-up.** A temporary WebKit probe toggled the card optimization in the revised module without reloading the scene. It ran full, optimized, optimized, full, with six warm-up steps and 24 timed steps per sweep. The median went from 563 to 545 ms and p95 from 982 to 789 ms. Both optimized sweeps used row reuse 69 times. This reverses the direction of the separate-page results. Treat Settings as inconclusive. The probe toggles both buffer and row reuse, so it cannot attribute the difference to either alone. The optics tests also ran during setup of the second revised WebKit dashboard run, another source of possible scheduling noise.

**Qualification remains open.** Neither default renderer reached Luma's scrolling cadence or sustained the 16.7 ms budget on this host. Luma itself missed that budget frequently. Repeat with hardware acceleration, recording presented frames and GPU compositing time on a 60 Hz target, including physical iPad Safari. In Chromium the next profiling target is ongoing SVG filter compositing. In WebKit measure canvas copies and the additional embedded lenses on Settings separately.

## P6b · Native filters and WebGL copies

Use a frozen P6a build for `NEOUI_BASE_URL` and the candidate for `NEOUI_DEMO_URL`. The JSON calls the baseline Previous and the candidate Liquid. The benchmark endpoints must have the same application components and artwork. Run the browsers separately.

```sh
export NEOUI_BASE_URL=http://127.0.0.1:5178
export NEOUI_DEMO_URL=http://127.0.0.1:5179
export MATERIAL_CASE=dashboard,settings MATERIAL_STEPS=10 MATERIAL_ROUNDS=2
node tests/browser/materials-application-bench.mjs > chromium-p6b.json
NEOUI_WEBKIT=1 node tests/browser/materials-application-bench.mjs > webkit-p6b.json
node --test tests/browser/materials-card-optics.spec.mjs tests/browser/materials-card-visual.spec.mjs
NEOUI_WEBKIT=1 node --test tests/browser/materials-card-optics.spec.mjs tests/browser/materials-card-visual.spec.mjs
```

### Rendering changes

**Chromium.** Packed native cards with identical geometry, optics, finish and pixel density share immutable SVG filter definitions. Each surface still filters the pixels immediately behind it. A change to one card switches its filter reference. The last release removes the shared definitions. The main filter retains room for the maximum map displacement, three blur standard deviations and a two-pixel allowance within the previous bounds. In the measured viewport, six Dashboard cards used three filter chains and three Settings cards used two. The filter stage order, blur, contrast and lighting math are unchanged.

**WebKit.** On the WebGL path, an eligible card keeps its straight interior rows in an RGBA8 renderbuffer. Integer scrolling copies the overlap with a nearest-neighbor framebuffer blit. The shader redraws the curved ends and exposed rows before the complete image reaches the visible canvas. This replaces the overlapping 2D self-copy. There is still one stage-to-canvas draw. The shared limit on additional pixel storage is 8 MiB, excluding driver overhead. A card without storage uses the P6a copy. Zoom, fractional movement, large jumps, changes of source or optics, and layered or live scenes retain full redraws as in P6a.

### Measurements

These are new paired runs on the software-rendered Linux host, using the same Release WebAssembly output with different renderer modules, light palette, 1100 × 760 viewport and automatic renderer selection. The order reverses for round two. Each cell gives median / p95 in ms across 40 animation-callback intervals. Compare within this table, since the earlier P6a sweep used 12 steps per direction and a different session.

| Browser and scene | Luma | P6a | P6b | Over 16.7 ms (%) in the same order |
|---|---:|---:|---:|---:|
| Chromium · Dashboard | 33.4 / 66.7 | 200 / 316.7 | 166.7 / 283.2 | 90 / 97.5 / 95 |
| Chromium · Settings | 33.2 / 33.4 | 166.8 / 283.3 | 183.3 / 266.7 | 52.5 / 95 / 95 |
| WebKit · Dashboard | 341 / 541 | 571 / 684 | 582 / 796 | 100 / 100 / 100 |
| WebKit · Settings | 304 / 423 | 525 / 735 | 600 / 741 | 100 / 100 / 100 |

Chromium's Dashboard median improved 17% while Settings took 10% longer. Both p95s improved. WebKit took 2% longer on Dashboard and 14% longer on Settings in this run. In both WebKit rounds the renderer reported the same number of completed canvas updates for each revision, zero new texture uploads and no idle draws. Toggle medians in ms (Luma / P6a / P6b) were 44.2 / 147.1 / 142.3 in Chromium and 339 / 147 / 148 in WebKit.

### Visual and lifecycle checks

The screenshot test runs against the two served builds, with light at 1× and dark at 2× pixel density. It captures the first enhanced view, vertical offsets of 7, 18, 100 and 86 px, and the return to zero. It compares the whole visible scene, including clipped cards, with a maximum tolerance of two levels per 8-bit channel. Both engines passed. A separate Chromium application check during development matched all pixels on Dashboard and Settings at 0, 8, 24, 88, 80 and 0 px. Automated samples cannot rule out a transient between captures.

The optics tests exercise 2× WebGL against full redraws within one channel level, including fractional offsets, reversal, zoom, jumps and resizing. They check that the GPU path avoids 2D self-copies, that storage is released and that simulated allocation failure preserves the image. The Chromium lifecycle test checks filter sharing, independent tuning, reuse after reset and final removal.

### Follow-up on one mounted page

To isolate the change from fresh browser contexts, temporary probes alternated the original and revised code paths in the order A, B, B, A on the same mounted scene. Each sweep included warm-up and a return to the start. Chromium switched native card sharing and filter bounds together and verified the number of distinct live filter references. WebKit switched between the original canvas self-copy and the GPU row buffer. Chromium measured 48 gaps per path, WebKit 32. The values are median / p95 callback intervals in ms.

| Browser and scene | P6a path | P6b path |
|---|---:|---:|
| Chromium · Dashboard | 183.3 / 333.2 | 183.3 / 283.4 |
| Chromium · Settings | 216.6 / 333.4 | 183.4 / 283.3 |
| WebKit · Dashboard | 681 / 1017 | 709 / 1131 |
| WebKit · Settings | 569 / 776 | 523 / 652 |

In WebKit, the probe also summed elapsed time inside the card draw and copy block, from setting the output compositing mode through painting the stage into each visible canvas. Dashboard fell from 2,723 to 2,224 ms (18%) and Settings from 2,133 to 1,702 ms (20%) across the respective sweeps. It counted 180 GPU overlap copies for Dashboard and 90 for Settings. This timing includes synchronous stalls during drawing. It excludes deferred GPU work, composition and presentation.

**Decision.** The native p95 improved in both comparisons. WebKit card drawing cost fell, yet Dashboard frame intervals rose in both comparisons and Settings changed direction. Treat the GPU buffer as experimental. There is no demonstrated application-wide speedup, Luma parity or 60 fps qualification. Verify compositor and presented-frame timelines on hardware-accelerated Chromium and physical Safari before promoting the WebGL change. The Linux results cannot establish performance on iPad.

## P6 · Regional HTML capture for WebKit

The [research notes](glass-research.md) describe the Glisse painter and Bilal’s approach to nearby content. The [prototype](../../demo/NeoUI.Demo.Shared/wwwroot/glass/regional.js) is available in the benchmark and as a [Lab setting](glass-material.md#application-bars). Production presets and automatic renderer selection outside the trial keep their current behavior.

### Reproduce on the same Release build

```sh
NEOUI_WEBKIT=1 MATERIAL_REGION=1 MATERIAL_STEPS=12 MATERIAL_ROUNDS=2 \
  node tests/browser/materials-application-bench.mjs > region.json
MATERIAL_IMAGES=/tmp/region-images node --test tests/browser/materials-region-visual.spec.mjs
```

Run after setting `NEOUI_DEMO_URL` as above. The visual test uses WebKit and saves screenshots only when `MATERIAL_IMAGES` is set. The timing run rotates Luma, current Liquid (P6b working tree) and Liquid with the regional adapter, then reverses the order. The AppBar case retains the normal Sidebar. The bars case includes the pill and both toolbars. Only the horizontal bars receive the experimental source. Keep the vertical Sidebar on its existing path because it can span several independently painted regions.

The [test binding](../../tests/browser/materials-region.mjs) calls the same store adapter as the Lab. It attaches the scene through the existing surface options and releases it when the preview changes. Over the hero image, the texture comes from the original image. Over the store overview and catalog, the lenses share a single canvas and texture key. Two 96 CSS px strips of the adjacent artwork cover partial overlaps. Movement changes the crop. Invalidation follows edits, image and font loads, theme changes and resizing. The DOM remains interactive. The experiment uses the normal picture shader, density cap and material settings. It limits the regional canvas to three million pixels and 4096 px per side. Unknown coverage falls back to frost.

The region is specific to this fixture. Its direct children scroll together. The capture excludes sticky UI and portals. Its extra border painting covers the metric cards and list separators. The experiment does not reconstruct arbitrary CSS, overlapping sticky layers, moving video, untrusted media or the entire application. An image or SVG that finishes decoding late can require a fresh capture.

The timing harness measures a warmed 600 px forward and reverse sweep. Counters follow replacement canvases on the horizontal faces. A switch is a change of `data-glass-mode`. Draws count finished lens copies and uploads count texture acquisitions that created a new texture. These differ from DOM captures, GPU presentation events and visible frame rate. The initial paint, warm-up and visual readbacks are outside the reported frame intervals.

### Initial regional cache

Playwright WebKit 27.2 on the four-vCPU Linux cloud host with software rendering. The same published Release WASM files served all cases with the demo painter and regional module from the working tree. Light palette, 1100 × 760 viewport, 840 × 440 scene at 1×. Each cell pools 48 animation callback intervals in ms. Values are median / nearest-rank p95. Lower is better.

| Scene | Luma | Current Liquid | Regional Liquid |
|---|---:|---:|---:|
| AppBar with Sidebar | 187 / 1394 | 310 / 1648 | 276 / 1263 |
| Pill and two toolbars | 192 / 284 | 263 / 856 | 273 / 429 |

AppBar median fell 11% and p95 fell 23%. Its median improved in both rounds (280 → 250 and 327 → 276 ms). The pill and toolbar median rose 4%, with opposite results by round (248 → 263 and 294 → 288 ms). Its pooled p95 fell 50%. All three presets exceeded 16.7 ms in every recorded interval. These Linux software results establish neither hardware frame rates nor statistical significance.

| Horizontal faces, per round | Mode changes | Completed draws | Texture uploads | Reused regional samples |
|---|---:|---:|---:|---:|
| AppBar, current | 2 | 7 | 0 | — |
| AppBar, regional | 0 | 23 | 1 | 17/17 |
| Pill and toolbars, current | 6 | 19 | 0 | — |
| Pill and toolbars, regional | 0 | 69 | 2 | 53/53 |

Both rounds had identical counts. The 683,760-pixel regional canvas used about 2.6 MiB for RGBA pixels alone at 1×, before the GPU texture, mipmaps and output canvases. All 140 warmed regional samples reused that canvas. Reacquiring a GPU texture when crossing a boundary can still cause an upload. No idle draws or uploads occurred in the 500 ms rest windows. The prototype completed 23 updates per horizontal face for 24 requested offsets. The counts cannot guarantee that every update appeared in the same frame as the scroll.


### Returning to the original artwork

The initial regional cache passed the HTML-only redraw checks. Reversing back onto the image in dark mode at 2× exposed a different issue. Dropping the original GPU texture and rasterizing the same SVG again changed up to 20 channel levels on the AppBar and 7 on the pill. A comparison against the regional canvas alone missed this.

The revised experiment takes one optional reference to the existing picture texture when the first lens crosses into the overview. It releases that reference when the trial ends or its artwork changes. The original SVG is 1400 × 1100. Retaining the RGBA texture with mipmaps can keep about 7.8 MiB on the GPU while no other face needs it. The reference creates no new texture and cannot keep the last WebGL stage alive. Production bars never request it.

Reproduce the current three-way comparison with the command above. Set `MATERIAL_REGION=only` to time just the revised candidate. The initial cache results above predate retention.

**Visual checks.** The [visual test](../../tests/browser/materials-region-visual.spec.mjs) exercised both scenes in light at 1× and dark at 2×. Initial, returned and restored artwork canvases matched the original exactly in all four checks. Across five stops per scene and palette, including the image boundary and reversal, cached horizontal lenses matched forced recaptures within one 8-bit level in light and exactly in dark. A changed heading refreshed the lenses and its marker stayed within one device pixel of the measured DOM position through a short reversal. The Chromium optics tests also cover texture release, including disposal with a reference outstanding.

The HTML treatment deliberately changes the pixels that previously showed CSS frost. At the picture boundary the new lens blends the two sources across the rim. In these early screenshots the expanded Sidebar overlapped the store heading and first metric in both versions. The Lab comparison below fixes the benchmark layout. These checks cover sampled positions and edits. They cannot rule out a delayed presentation during continuous or inertial scrolling.

### Follow-up with artwork retention

Two additional rounds ran on the same host using `MATERIAL_REGION=only`, the same step count and the revised picture module. Luma and current Liquid values are from the earlier three-way run. The follow-up was separate, so host variability could explain part of the difference. The measurements below are median / p95 callback intervals in ms.

| Scene | Luma | Current Liquid | Regional with retention |
|---|---:|---:|---:|
| AppBar with Sidebar | 187 / 1394 | 310 / 1648 | 229 / 1307 |
| Pill and two toolbars | 192 / 284 | 263 / 856 | 241 / 347 |

The revised medians were 26% and 8% lower than current Liquid. The p95 intervals were 21% and 59% lower. Both scenes still trailed Luma at the median. Each measured sweep used one texture upload per scene, down from two in the pill scene. The retained version recorded the same draws and regional hits as the initial cache, zero new captures, zero idle draws and zero renderer switches. Current Liquid switched 16 times across the same workloads.

**Decision.** Keep this optional until a physical WebKit run can measure cold entry, actual presentation intervals, memory pressure and reflection age through inertial scrolling. The region removed the visible mode change in this bounded trial. The results do not establish a general speedup or 60 fps.

### Component Lab comparison

Enable **Regional capture (experimental)** under Navigation in Application or Pill & toolbar. The setting was off by default in this run. This run exercises the same binding as the Lab. The benchmark now passes the Floating Sidebar settings to the scroll container and falls back to the Luma width tokens for Classic. It checks that the overview heading clears the Sidebar before starting the sweep. In Chromium the heading cleared the Sidebar by 33.6 CSS px for both presets, expanded and collapsed. The earlier layout changes the capture geometry, so compare the three columns within this run.

[Browser coverage](../../tests/browser/materials-appbar.spec.mjs) includes enabling capture over the overview without resetting scroll, switching palette, collapsing the Sidebar, turning capture off, changing the toolbar grouping and navigating to Prints and back. The interaction test passed in Chromium and WebKit. All four WebKit visual cases passed with the corrected layout. Cached versus fresh lens output differed by at most one 8-bit channel level in light at 1× and matched exactly in dark at 2×. Returning to the artwork and disabling capture restored the original pixels. This compares the cache with a fresh paint using the same painter. The HTML reflection intentionally looks different from CSS frost.

Playwright WebKit 27.2 on Linux with software rendering, four vCPUs, Release WASM, light palette, 1100 × 760 viewport, 840 × 440 scene at 1×. The same build served all three cases in two rounds with reversed order. Each cell shows median / p95 in ms across 48 warmed animation callback intervals.

| Scene | Luma | Current Liquid | Regional capture |
|---|---:|---:|---:|
| AppBar with Sidebar | 135 / 1015 | 233 / 1245 | 249 / 1143 |
| Pill and two toolbars | 172 / 266 | 234 / 544 | 261 / 363 |

In both rounds the regional median was higher and the p95 lower than current Liquid. Pooled medians rose 7% and 12%, while p95 fell 8% and 33%, respectively. The earlier separate timing improvement did not repeat. All three cases exceeded the 16.7 ms budget in every interval on this host.

Across the two workloads and both rounds, the horizontal bars went from 16 mode changes to zero. All 140 warmed samples hit the regional cache. There were zero recaptures, four texture uploads, and no idle draws or uploads. Horizontal lens draws rose from 52 to 184. Keeping the lens active over HTML entails more work even with a warm cache.

**Decision.** Leave this off by default. Profile the cost of each lens draw and canvas copy before extending the painter to more content. Measure cold capture, memory and scroll-to-presentation delay on physical Safari hardware before using these results to judge the 60 fps target.

## P6 · Scrolling bar rendering and canvas copies

The change applies to horizontal WebGL bars, including the navigation pill and its separate toolbars. Regional HTML capture remains experimental and off by default. The Chromium native SVG path, CSS fallback, Sidebar, Cards and overlay presets are unchanged.

The renderer keeps a shared drawing buffer when the next horizontal bar fits the area budget of 180,000 CSS pixels at the current density. A short bar can reuse a previous stage up to 80 CSS px tall. This avoids retaining a tall Sidebar buffer for a small action. All bars still render from viewport origin (0, 0) at their full device resolution. The shader writes the transparent corners as well as the interior. Each output copies only its own rectangle, using the lower-left WebGL viewport and upper-left 2D canvas coordinates. A change between pictures and a captured region swaps the texture while keeping the output canvas. There is no extra animation frame, reduced sampling or skipped scroll update.

A trial that packed the bars side by side reduced synchronous waits in a synthetic WebKit workload, but shifting a small lens away from the origin changed a channel by up to five levels. That trial was discarded. The [optics tests](../../tests/browser/materials-card-optics.spec.mjs) compare the fixed-origin version with separate full-size draws at 2×, including a fractional offset, a repeated position and a reversal. All 24 comparisons per browser matched exactly in WebKit and Chromium. A separate immediate read after each switch between red artwork and blue HTML verified the first frame, return and texture reuse.

### Reproduction

Use the previous local P6 build for `NEOUI_BASE_URL` and the same Release build with the revised renderer for `NEOUI_DEMO_URL`. Both builds must support the regional adapter. The P5 preview lacks the benchmark fixture.

```sh
NEOUI_WEBKIT=1 MATERIAL_REGION=1 MATERIAL_STEPS=12 MATERIAL_ROUNDS=2 \
  node tests/browser/materials-application-bench.mjs > lenses.json
MATERIAL_IMAGES=/tmp/lens-images node --test tests/browser/materials-region-visual.spec.mjs
node --test tests/browser/materials-card-optics.spec.mjs
NEOUI_WEBKIT=1 node --test tests/browser/materials-card-optics.spec.mjs
```

With both URLs set, the runner alternates Luma, Previous, Liquid, PreviousRegional and Regional, then reverses that order. Previous refers to the pre-change P6 renderer, Liquid to the revision. The regional columns use the corresponding renderer with opt-in capture. The copy probe runs only in this comparison. It measures synchronous time inside the horizontal bars’ Canvas 2D `drawImage` calls. This includes waits for WebGL rendering and excludes later composition and presentation. Size changes count observed differences between successive horizontal copies from the same stage. Intervening Sidebar draws can resize it again between observations. New outputs count distinct visible horizontal canvases added after warm-up.

The [WebKit visual suite](../../tests/browser/materials-region-visual.spec.mjs) ran separately. All 16 paired screenshots at the artwork boundary and over the heading matched pixel for pixel across the two scenes, palettes and capture modes. The separate opening screenshots for the pill also matched. On the opening AppBar scene, the exposed SVG differed by up to 11 channel levels in light and 9 in dark between runs. The AppBar bounding rectangle differed by at most one in either palette. Reversing and disabling capture restored the original lens pixels within each run. These tests do not measure reflection lag on physical hardware.

### Paired results

Playwright WebKit 27.2 on the four-vCPU Linux software renderer, light 1×, 1100 × 760 viewport and an 840 × 440 store. Each timing cell is median / nearest-rank p95 in milliseconds across 48 warmed animation callback intervals, 12 steps each way over 600 CSS px in two opposite-order rounds. Only the glass modules differed between the two local Release hosts. Screenshots and optical readbacks ran separately.

| Scene | Luma | Current Liquid | Revised Liquid | Current with regional | Revised with regional |
|---|---:|---:|---:|---:|---:|
| AppBar with Sidebar | 128 / 824 | 218 / 1045 | 195 / 1064 | 188 / 984 | 191 / 1119 |
| Pill and two toolbars | 146 / 244 | 187 / 668 | 176 / 413 | 199 / 302 | 185 / 284 |

| Horizontal bars, totals for both rounds | Copies per version | Copy time in ms, current → revised | Stage size changes | New output canvases |
|---|---:|---:|---:|---:|
| AppBar | 14 | 129 → 138 | 0 → 0 | 0 → 0 |
| Pill and toolbars | 38 | 267 → 260 | 12 → 0 | 0 → 0 |
| AppBar with regional | 46 | 428 → 427 | 0 → 0 | 4 → 0 |
| Pill and toolbars with regional | 138 | 763 → 614 | 136 → 0 | 12 → 0 |

The default pill and toolbar median fell 6% and p95 fell 38%. With regional capture active, copy time for that group fell 20% across the same 138 draws. The revised group had lower medians in both rounds with either capture mode. The default AppBar median fell 11%, but its copy time rose 9 ms in total and p95 rose 2%. With regional capture its p95 rose 14%. The single AppBar has little buffer reuse opportunity. These two rounds do not establish a general speedup.

All Liquid runs recorded zero idle draws and uploads. Both default versions recorded 16 mode changes across all sweeps. Both regional versions recorded zero mode changes and reused all 140 warmed samples. Keep regional capture experimental. Luma was still faster at the median and all three implementations missed 16.7 ms on every measured interval. Physical Safari qualification remains open.

## P6d · Full scroll range

**Scope.** The original P6d comparison used opt-in regional capture under Navigation in Application and Pill & toolbar. The horizontal bars use the original texture over pictures. The store adapter now paints separate sections for the overview and catalog together, then each subsequent caption with its adjacent picture strips. The last section also covers the space reserved for the bottom tools. A bar approaching within 96 CSS px can prepare a section before it reaches the boundary. A jump directly into a cold section captures it on demand. The adapter keeps up to two recently used sections so the pill and lower tools can cross different boundaries. Each section is limited to 3 million pixels and 4096 px per side. The total limit of 4.5 million pixels covers cached canvases only. GPU textures, mipmaps, retained artwork and outputs cost additional memory. There is no change to optical presets or the vertical Sidebar.

Run against a single Release demo with `NEOUI_DEMO_URL` set and `NEOUI_BASE_URL` unset.

```sh
NEOUI_WEBKIT=1 MATERIAL_REGION=1 MATERIAL_FULL_SCROLL=1 MATERIAL_STEPS=24 MATERIAL_ROUNDS=2 \
  node tests/browser/materials-application-bench.mjs > full-scroll.json
MATERIAL_IMAGES=/tmp/p6d-images node --test tests/browser/materials-region-visual.spec.mjs
```

Each run warms the full path once, moves from the top to the physical bottom in 24 steps and returns in 24 steps. The test checks both endpoints, travel stability, horizontal mode changes, idle work, copies and cache eviction. P6d includes captures after eviction in the timing. The Liquid columns use the same build with the experiment off and on. The second round reverses the preset order. The separate visual test reads lens pixels after settling and forces fresh captures. The phone-width test uses the actual Lab toggle on each route with touch emulation at 390 × 844 and 3× device scale.

### Full-range results

Playwright WebKit 27.2 on Linux with software rendering, Release WASM, light palette, 1100 × 760 viewport and 840 × 440 scene at 1×. Each cell pools 96 animation callback intervals. Values are median / nearest-rank p95 in milliseconds. Both Liquid cases traverse 1362 CSS px in Application and 2281 px with the pill. Luma traverses 1362 and 2275 px respectively because its toolbar geometry differs.

| Scene | Luma | Current Liquid | P6d opt-in | Horizontal mode changes, current → P6d |
| --- | ---: | ---: | ---: | ---: |
| AppBar with Sidebar | 87 / 752 | 199 / 872 | 193 / 925 | 16 → 0 |
| Pill and two toolbars | 85 / 213 | 186 / 613 | 161 / 402 | 56 → 0 |

Mode changes count each horizontal face across both directions and both rounds. P6d lowered the pill group median by 13% and p95 by 34%. AppBar median fell 3% but p95 rose 6%, and the median advantage reversed in the second round. Luma was faster at the median. Every measured interval exceeded 16.7 ms on this host. These measurements cannot predict presentation cadence on a phone.

The adapter reused all 194 requested regional samples. It prepared 12 sections during the measured sweeps and evicted 12. Peak cached section area was 924,840 pixels at 1×. Keeping WebGL active increased horizontal draws from 244 to 376 and uploads from 12 to 48. No new horizontal output canvases were observed after warm-up. All Liquid runs recorded zero idle draws and uploads. The benchmark counts lens updates and mode transitions independently. It does not guarantee that the reflection reached the screen in the same frame as the scroll.

**Phone-width preview.** On the published Lab routes in touch-enabled WebKit, 11 positions per scene included the bottom and the return to the top. With the setting off, the AppBar lost WebGL at four stops. At least one face in Pill & toolbar lost it at seven stops. A single mode label can undercount these changes when the pill is over an image and the lower tools are over text. With the setting on, the AppBar, pill and both tools stayed on WebGL at every sampled stop. The highest observed cache area was 1,334,090 pixels. Physical iPhone Safari, inertial scrolling, battery and memory pressure remain unverified.

**Visual checks.** The 16 like-for-like P6c and P6d screenshots at the original picture boundary and heading matched pixel for pixel in light 1× and dark 2×. One of four opening screenshots differed by up to 11 channel levels in the artwork across separate runs, before enabling the experiment. Within each run the opening lens pixels matched exactly after attachment, return and disposal. The caption and end-of-scroll checks also verify the new capture after eviction. Edits to the overview and caption reached the lenses.

Across 46 stops, the cached and fresh outputs had identical alpha and differed by at most one visible channel level. The test records raw and premultiplied RGB separately. At the dark 2× toolbar rim, four raw readings exceeded two levels on reversal. A peak difference of five in unpremultiplied RGB contributed only one level after multiplying by pixel opacity. The test requires equal coverage at every pixel and keeps the two-level tolerance on the composited contribution.

**Decision.** Keep this experimental. It addresses the known store boundaries. Unregistered content, unsafe or oversized sources, unavailable WebGL and accessibility overrides still require fallback paths.

### Auto selection after P6d

The two Lab examples now enable the experimental source by default. Registering a scene no longer forces WebGL. Auto chooses native SVG backdrop displacement first. Only a request for a non-native, refracting bar loads the HTML painter. The existing CSS-only, solid accessibility and failure paths remain available. To repeat the comparison, turn regional capture off for the picture-only baseline. The benchmark fixture still starts without an adapter and attaches one only for the regional case. Its historical timing labels are unchanged.

This default applies to the store examples with a registered source. Other applications still need to provide a compatible scene to refract HTML in WebGL.

The Auto regression run retained native SVG in Chromium without requesting the HTML painter. In phone-width WebKit the AppBar, pill and both toolbars stayed on WebGL at all 11 sampled stops per route with the initial settings. Simulating failed WebGL 2 context creation left text on CSS frost without a regional canvas. Light 1× and dark 2× crop checks passed. These checks cover renderer selection and visual alignment. The timing table above remains the original P6d measurement.
