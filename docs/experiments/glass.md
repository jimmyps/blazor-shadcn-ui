# NeoUI Glass Lab

The branch integrates opt-in materials into NeoUI buttons, navigation, choices, floating surfaces and text fields. The Glass Lab at `/experiments/glass` retains the broader control experiments. Package versions and release configuration are unchanged.

[Roadmap](glass-roadmap.md) · [Live material switching and component architecture](glass-material.md)

## Entry points

- `/experiments/neoui` opens **Component Lab** for real NeoUI Button and Toggle controls using a scoped material provider.
- `/experiments/neoui?demo=floating` opens **Floating controls** over a scrollable illustration.
- `/experiments/neoui?demo=selection` opens **Nav & segments** in the same lab.
- Append `&trace=1` to that route to diagnose a missed drag. The readout below the preview shows pickup, last movement and release coordinates in CSS pixels, early capture loss or cancellation, button clicks and the committed selection. It keeps the last three gestures locally until you leave the page.
- `/experiments/neoui?demo=containers` opens **Containers** with a Liquid Card, Input, ToggleGroup and Buttons.
- `/experiments/neoui?demo=editors` opens **Text fields** with an Input and Textarea inside a NeoUI Card.
- `/components/button`, `/components/toggle`, `/components/bottom-nav` and `/components/toggle-group` use **Change theme → Styles & Layout → Material**.

- `/experiments/glass` opens Field Notes with the original navigation, artwork, compound lens and optical quality selector.
- `/experiments/glass/material` opens the four-preset live switcher with real NeoUI buttons.
- `/experiments/glass/materials` opens the coastal popup playground, journal, theme settings and picture lens.
- `/experiments/glass/notes` opens an editable sample notebook. Open the ellipsis menu and choose **Recent Notes** to see the two levels of glass.
- `/experiments/glass/interactions/?demo=selection` and `?demo=controls` exercise the shared lens and motion primitives.
- `/experiments/glass/lighting` opens the accepted bar and composer study.

The recovered v26 Site source at `72b5e3f0` records the original local `feat/neoui-glass-poc` at `00ffe0f41cac12da3782e08f427a25bd747025a5`. The development branch was reconstructed on upstream `0f063ee0`. The Site archive retained Razor files, provider, router, docs and renderer assets. It omitted the layout, test suite and the original Git history. The restored layout, gallery entry and focused tests were recreated here.

## Component Lab

Use the slideshow to try Button (previous, play/pause and next) and Toggle (favorite per scene). The controls sit inside an `AppProvider` with a local material selection. Their ordinary event handlers and pressed state survive material changes. The renderer indicator follows the active surface. Liquid uses the marked illustration as the local WebGL source on browsers without a native SVG backdrop.

The backdrop strip has three illustrations and five solid colors (White, Ivory, Mist, Slate and Ink). Illustrations include their shading in the SVG so the native backdrop and WebGL sample the same colors. The solid samples omit the illustration shading and use a one-pixel SVG so the same renderer stays active. Under **Press & stretch**, adjust **Highlight fade in** and **Highlight fade out** to tune Liquid feedback.

In **Floating controls**, scroll the artwork with a wheel, swipe or keyboard. **Play** moves the picture under the stationary Button, Toggle and BottomNav. Pause at a color boundary to compare **Surface → Adaptive rim** in light and dark modes. In light mode, try **Pale backdrop contrast** at 0% and 90% over the ivory section of Poster. The up arrow returns to the start. Select Poster for type and sharp color boundaries, Lake for landscape detail or Grid for alignment. Each scene keeps its own favorite state. All three use a single registered image at a time so WebGL 2 can sample the moving backdrop.

Choose **Nav & segments** to try the trip planner. Drag between Explore, Trails and Stays, then change the day. The title reflects both values. Try the four materials and change backdrops without losing the itinerary. Open **Selection motion** to tune the nav and segment scales independently or change the shared drag and release settings. The [provider contract](glass-material.md#selection-bars-in-the-provider) lists the CSS variables and keyboard behavior.

On the card samples below, use **Card background opacity** under the material swatches to adjust the sample fill from 0% to 100%. It starts at 60%. The same value stays in place while you compare materials and color modes. The card blur stays fixed, and the exported theme CSS only contains control settings.

| Lab view | Controls and settings |
| --- | --- |
| `/experiments/neoui?demo=fields` | Switch previews the grid state during a drag. Change the exposure or either end of the focus range. Under **Track & thumb** tune tint, stretch, damping, lift, value zoom, tick opacity and the two color transitions. |
| `/experiments/neoui?demo=choices` | Drag Photo to Burst, change the timer, select a file format and toggle Save location. **Tabs & choices** adjusts the lens and label scale independently, group radius, radio and checkbox size and checkbox corners. |
| `/experiments/neoui?demo=dialogs` | Open **Details** for a default dialog or **Edit album** for a form. Try the access popover, then **Discard** for a nested alert. **More → Remove album…** opens the service confirmation. Tune Dialog, AlertDialog, Controls and Backdrop separately. |
| `/experiments/neoui?demo=sheets` | Open the shared album editor as a Sheet or Drawer. Compare four edges, compact and full sheets, and bottom drawer snaps. Tune each panel, its controls and its backdrop independently. |
| `/experiments/neoui?demo=overlays` | Compare **Compact** and **Container** with Info, Select, Actions → Jump to or the right-click menu. Toggle **Show Liquid Card** to see bare artwork. Tune **Popup**, **Triggers** and **Card** separately. **Panel motion** adjusts radius and timing. |
| `/experiments/neoui?demo=containers` | Choose **Full Liquid**, **Subtle glass**, **Translucent** or **Recessed**. Switch between **Card** and **Controls** to tune them independently. Edit the album and try Save changes and Revert locally. See [Liquid Card](glass-material.md#liquid-card). |
| `/experiments/neoui?demo=editors` | Edit the title and caption, clear the title to see validation or select text while switching materials. **Field state** compares editable, read-only and disabled controls. **Field shape** sets the radius by material and palette. |

**Adaptive contrast** is opt-in. Enable it under **Surface**, then try **Ink** in Light and **White** in Dark with Liquid selected. **Contrast boosted** next to the renderer indicates that a control detected a difficult background. Toggle **Adaptive contrast** under **Surface** to compare with the base tint. **Contrast limits** sets a minimum tint and maximum press highlight for each palette. Selected favorites keep their accent fill. See [compact control defaults](glass-material.md#adaptive-contrast-for-compact-liquid-controls) for scope and limitations.

Choose Classic for the unmodified baseline or tune Sculpted, Frosted and Liquid individually. Light supplies the base values. In Dark, the undo icon next to a field removes just its override. **Use light settings** clears every dark override for that material. **Reset** restores only the current material and mode. **Theme CSS** includes the base tokens and any remaining dark overrides. Edits last until you leave or reload the page. The gallery preference and the original Glass Lab settings stay separate.

Run `NEOUI_DEMO_URL=http://127.0.0.1:3000 node --test tests/browser/materials-{studio,families}.spec.mjs` with the demo running and the browser test dependencies installed. Set `NEOUI_WEBKIT=1` for WebKit.

## Run and build

With the repo's .NET 10 SDK and its existing Node/Tailwind development tooling:

```sh
dotnet run --project demo/NeoUI.Demo.Server --no-launch-profile --urls http://0.0.0.0:3000
# Static/public build:
dotnet publish demo/NeoUI.Demo.Wasm -c Release -p:CI=true -p:WasmBuildNative=false -o published
```

`published/wwwroot` is a static, browser-executed Blazor app. The public Site
opens the Glass Lab route and includes an HTML entry for direct route reloads.
There is no visitor authentication or server circuit in the public build.

## Material comparison

CSS frost is the initial baseline. The inspection lens samples the explicitly
marked **local SVG artwork** with Glisse’s WebGL 2 picture shader, retaining the
small SVG viewport when WebGL is unavailable or a context is lost. Navigation now uses the same WebGL picture
shader while it overlaps the artwork. Partial overlap clips the GPU image to
the artwork and uses frost only outside the picture, avoiding a whole-pill flip
at the first intersecting edge. Outside the picture, Chromium uses its native
SVG backdrop and other engines use CSS frost. Without WebGL, the prior native
backdrop/artwork-SVG/frost paths remain available. The dock states the effective
renderer, including fallback and accessibility overrides.

The initial prototype's 72% tint and narrow, weak displacement largely hid the
bend. Its Chromium-only CSS backdrop URL also silently fell back in other
engines. Enhanced mode now defaults to 12% tint, 1.29× magnification, 1.4 colour
dispersion, and zero optical frost. Navigation text has independent readable
plates. Frost retains a separate 72% tint; adjusting one mode doesn't erase the
other mode's tint. Switching modes stays on the same artwork and scroll position.

## Controls

The six controls in Glisse's lens demo are recreated with the same ranges and
initial values. **Squircle** also recreates its separate corner-shape control.
The original tint, saturation, frost-baseline and rim controls remain available.

| Control | Initial | Range | Meaning |
| --- | --- | --- | --- |
| Size | 150px | 80–240px | Inspection lens diameter; navigation keeps usable dimensions |
| Depth | .55 | .05–1 | Bevel band as a fraction of half the shorter side |
| Bend | 1.70 | -1–3 | Refraction reach relative to bevel width; negative reverses it |
| Dispersion | 1.40 | 0–3 | Red/green/blue ray separation; zero recombines identical rays |
| Zoom | 1.29× | 1–2× | Magnification around the lens centre |
| Frost | 0px | 0–12px | Gaussian blur of the refracted image |
| Squircle | 0 | 0–1 | Circle-to-superellipse geometry and matching optical normals |
| Tint opacity | Frost 72%, enhanced 12% | Frost 60–95%, enhanced 0–95% | Surface tint |
| Frost blur | 14px | 0–24px | CSS baseline/fallback blur |
| Saturation | 120% | 50–180% | Material colour saturation |
| Rim light | 80% | 0–100% | Edge highlight strength |

The fixed **Glass settings** disclosure includes mode controls and Reset. Native
range inputs support keyboard/touch, expose their values, and update live. Lens
controls are disabled in frost mode. Reset restores all settings; choices remain
local to the page. Size changes the inspection lens only. Other lens settings
also affect the navigation. The artwork-only fallback applies while the pill
overlaps the artwork.

## Browser renderer and ownership

`Common/Glass/GlassPill.razor` owns native links, active state and application
settings. `Inspector=true` renders the movable inspection surface with the
same renderer. Tab/Shift+Tab/Enter, touch, URL history and deep links remain
native/Blazor interactions. Active state reflects the selected URL destination;
manual scrolling is not scrollspy.

`wwwroot/glass/glass.js` is the Blazor entry point for the [internal browser modules](glass-material.md#internal-browser-primitives). It exposes the following lifecycle.

- `mount(element, options) -> handle`
- `update(handle, options)`
- `cleanup(handle)`

Options include `enhanced`, `quality`, `depth`, `bend`, `dispersion`, `zoom`, `lensBlur`,
`squircle`, `saturation` and an optional `statusId`. Inputs are bounded. Tint and
rim are CSS variables. The shared renderer ships under `/_content/NeoUI.Blazor/glass/`. The lab entry point and examples live at `/_content/NeoUI.Demo.Shared/glass/`. Consumers need no React, npm or bundler.
The existing gallery uses its usual development tools.

The renderer computes signed edge normals and a normalized quartic/Snell bezel
profile. Standard quality and zero dispersion pack X and Y into the red and green channels of a single displacement map. The peak signed pixel offset sets its scale. Cache keys include dimensions, shape, depth, bend and zoom. The encoded map cache is bounded to 40 entries and 2 MiB of estimated string data. In Advanced, separate greyscale displacement maps for X/Y avoid wide-gamut drift.
Three RGB rays share the same centre zoom, bend by different amounts, and are
recombined using Glisse's premultiplied-thirds method. Frost and saturation are
applied after recombination on the SVG fallback.

The inspection/fallback SVG filter is applied to a local artwork `<image>` inside
a clipped viewport. Source placement reproduces cover sizing, object position
and CSS colour treatment. Outside the artwork, the Chromium fixed pill uses a CSS backdrop URL referencing
the optical graph in a body-level SVG registry, as Glisse does for native backdrop lenses. Arbitrary page DOM is never captured to an image.
Pointer capture and arrow/Shift-arrow keyboard movement keep the inspection lens
inside the artwork; movement stays entirely in the browser. The root surface is bounded to 800 × 260 CSS pixels and 180,000 output pixels.
Only the pill and inspection lens are rendered, not a page-sized filter.

Geometric fields are cached until dimensions/depth/corner shape change. Optical
maps regenerate for bend/zoom/dispersion changes, while tint, blur, saturation and
rim changes reuse them. The inspection lens moves with its artwork and needs no
scroll alignment. A passive scroll listener and source invalidation wake the shared frame queue. Visible fixed surfaces read their geometry before painting. Native SVG backdrops track scrolling in the compositor. Relative picture geometry determines whether the shared stage needs a fresh draw. Static controls do not schedule another frame. No scroll-driven .NET interop is required.

The user subsequently authorized WebGL for picture-optics parity. `picture.js`
ships Glisse’s original WebGL 2 vertex/fragment shader, pinned to the attribution
commit below, behind a plain JavaScript lifecycle adapter. It preserves the
shader’s bevel profile, seven weighted colour samples, mipmapped Gaussian frost,
centre zoom, superellipse normals, saturation and directional rim lighting.
A still texture uploads once per source/theme; moving or retuning the lens only
updates uniforms and draws its small canvas. Unchanged relative geometry skips
drawing, so scrolling artwork and inspector together requires no render loop.
Context loss falls back to SVG. The shared WebGL2 picture stage copies its result to local 2D canvases. Texture ownership is reference counted by source, size and filter. The last lens releases the program, shaders and context. The general compound lens has its own bounded rendering path.

Each mount owns its SVG, resize and media observers and a cancellable scheduler task. The last unmount disconnects shared source and document observers. The renderer also cleans up detached elements.
Blazor awaits pending rendering when disposing its module reference.

## Accessibility

Labels and focus outlines are outside the optical filter. Navigation links have
44px minimum height and independent readable plates in clear mode. The settings
panel is a nonmodal native disclosure and leaves navigation accessible on mobile.
Reduced motion disables highlight transitions. Reduced transparency, increased
contrast and forced colours take priority and select solid surfaces. Forced
colours use system link/selection colours. A blocked module leaves native links
and a CSS selected-link highlight. There are no automatic theme changes.

## Attribution

The framework-independent geometry, quartic bezel and RGB recombination adapt
[Glisse lens.ts](https://github.com/0kzh/glisse/blob/91ea5e93786588b57c952ba28add1a4192caecc0/src/internal/lens.ts),
with [refraction.ts](https://github.com/0kzh/glisse/blob/91ea5e93786588b57c952ba28add1a4192caecc0/src/internal/refraction.ts)
as a pipeline reference. Control ranges come from its `site/src/pages/pages.tsx`.
Glisse is copyright (c) 2026 Kelvin Zhang, MIT licensed. The complete notice is
embedded in `renderer.js` and `packed.js` and shipped as `GLISSE-LICENSE.txt`. The shader in `picture.js` is copied from its `internal/optics.ts` with the full
MIT notice. No React wrappers, upstream photographs, or runtime dependencies
are imported.
`landscape.svg` and card illustrations are original local artwork.

## Verification

From the repository root, install the browser fixtures and run against a local host. Use the WebAssembly project instead of Server to check the second host.

```sh
npm ci --prefix tests/browser
CHROMIUM=/usr/bin/chromium NEOUI_DEMO_URL=http://127.0.0.1:3000 node --test --test-concurrency=1 tests/browser/glass-lab.spec.mjs tests/browser/materials*.spec.mjs
```

### Verify Button and Toggle

With `NEOUI_DEMO_URL` pointing to the running Server or WebAssembly host, use the existing browser dependencies. The gallery tests use the checked-in Floating UI copy. The capture and benchmark commands work against both the old lab and the integrated build. Use a separate screenshots directory for each release and compare with `diff -qr`.

```sh
node --test tests/browser/materials-provider.spec.mjs
NEOUI_WEBKIT=1 node --test tests/browser/materials-provider.spec.mjs
MATERIAL_SCREENSHOTS=/tmp/neoui-current node tests/browser/materials-provider-captures.mjs
node tests/browser/materials-provider-bench.mjs
NEOUI_WEBKIT=1 MATERIAL_FRAMES=360 node tests/browser/materials-provider-bench.mjs
```

### Verify the internal adapter

Run against both the Interactive Server host and the published WebAssembly host. The static host must route deep links to the app shell. Set `NEOUI_DEMO_URL` to the origin under test and set `CHROMIUM` if using a system Chrome installation.

```sh
node --test tests/browser/materials-adapter.spec.mjs
NEOUI_WEBKIT=1 node --test tests/browser/materials-adapter.spec.mjs
```

The tests switch presets without stealing focus from a text selection or an open popover, hold an import across navigation and rapid preset changes, interrupt a captured switch drag and block the optics module to exercise keyboard fallback. Use a fresh browser context for each case so module caching cannot bypass a delayed or blocked import.

### Compare the shared lens primitives

Run these checks against each WebAssembly build in turn. Use the same browser versions, viewport, device scale and hardware. Give each build its own output directory. The capture script waits for the spring and color transitions to finish while the pointer is still held. Compare matching crops from the navigation pill, segmented control, switch and slider in both palettes.

```sh
export NEOUI_DEMO_URL=http://127.0.0.1:3000
export MATERIAL_SCREENSHOTS=./lens-captures/candidate
node --test tests/browser/thumb-motion.spec.mjs tests/browser/materials-frames.spec.mjs
for engine in 0 1; do
  export NEOUI_WEBKIT=$engine
  node --test --test-concurrency=1 tests/browser/materials-{primitives,selection,controls}.spec.mjs
  node tests/browser/materials-lens-captures.mjs
  node tests/browser/materials-selection-bench.mjs
done
```

The selection benchmark measures callback intervals, distance from the pointer target and DOM activity during a 90-frame drag. Run it separately from other tests. The primitive tests check resource ownership, map reuse across unequal widths, repeated poses, cleanup and fallback after a failed rasterization.

## Repeat the rendering benchmark

Use Linux Chromium with the repository's browser test dependencies and a working tree containing the baseline commit. The script serves only the fixture and local glass assets on loopback. It writes screenshots and raw measurements to the current directory. Set `GLASS_BASE` if you rebased the original snapshot.

```sh
npm ci --prefix tests/browser
runner="$PWD/tests/browser/materials-bench.mjs"
export CHROMIUM=/usr/bin/chromium
mkdir -p /tmp/neoui-materials
cd /tmp/neoui-materials
node "$runner" pool
node "$runner" probe
node "$runner"
```

The fixture uses the original 1200 × 800 viewport at 2× density. Eight 208 × 52 fixed pills cover live text and a scrolling SVG landscape. Each case gets a new browser, warm-up, 1.6 seconds idle, a 480 px gesture at 240 px/s, then the same gesture with Chromium benchmark tracing. Frame rate comes from unique ScrollJankV4 presentation timestamps. CPU seconds per second include the software graphics process. The benchmark rotates order across three rounds and reports medians, including the median of run-level p95 values. It checks that both packed channels contain displacement and the renderer has the expected graph. The synthetic test excludes Blazor and portal costs.


## Archived observations

The following observations apply to earlier builds. They are retained for context. The original multi-browser test script was not in the archived source. Repeat qualification on physical hardware before expanding adoption.

### Published scroll-path verification (2026-12-02)

The public WebAssembly entry was checked in shared Chrome: native backdrop mode
remained active while scrolling from artwork to page content; Zoom responded to
keyboard input and Reset restored 1.29×. Leaving for the component gallery removed
both optical surfaces and the body-level filter registry; remounting created one
registry. Screenshot evidence is in `/workspace/neoui-glass-evidence/scroll-native.jpg`.
This was functional/visual QA, not an instrumented frame-time benchmark. The
updated multi-engine suite was syntax checked, not executed in the managed
browser environment. Firefox, Safari/iOS and low-end device timing remain unverified.

### WebGL revision verification (2026-12-02)

The Release WebAssembly publish passed. Both shader strings were checked byte
for byte against the pinned Glisse source. `node --test tests/browser/glass-picture.test.mjs` passes two adapter tests covering Glisse
uniform units, geometry/control updates, unchanged-frame skipping, texture reuse
and source/theme invalidation, context loss and idempotent GPU resource release.
The integration suite includes a separate GPU test and explicitly exercises SVG
with WebGL disabled; that multi-engine suite has not been executed here.

The public entry was checked in shared Chrome. This instance returns null for
`canvas.getContext('webgl2')`; the surface diagnostic reports “WebGL 2 unavailable”.
SVG fallback, Zoom/Squircle keyboard controls, frost switching and navigation
cleanup were verified. Actual shader pixels and timing need verification on a
WebGL-capable browser; no GPU visual parity claim is made from adapter tests.

### Fixed pill picture path (2026-12-02)

The circle/pill discrepancy was real: only the inspector used WebGL before this
revision. Both surfaces now use the same picture shader. The pill follows the
source geometry once per browser frame, as upstream picture optics does, instead
of waiting for an SVG filter repaint. Its still texture is retained across the
artwork boundary and reused when scrolling back. A clipped partial-overlap canvas
keeps the portion over artwork refracted; the rest uses CSS frost. WebGL still
cannot sample arbitrary page DOM, so outside-artwork fallbacks remain intentional.

Four Node adapter/follower tests pass, including fixed-pill origin changes without
texture re-upload, single-frame scheduling and pause/disposal cancellation.
The browser suite includes fixed-pill GPU scrolling and partial-overlap assertions;
actual GPU timing still requires a WebGL-capable browser.

### Tint/rim correctness and selection interaction (2026-12-03)

The navigation tint plate now reads `--glass-tint` directly, with no light/dark
opacity floor. Its extra CSS edge highlights read `--glass-rim`; zero removes
them as well as the shader/SVG rim. Selected-item fill and cast shadows retain
their separate roles. Accessibility solid-surface preferences still take priority.

The shared `selection.js` controller adapts Glisse's tab-bar slide and lift.
Press lifts the capsule, horizontal drag previews the selection and release
activates the nearest link or NeoUI radio button. The analytic spring in
`spring.js` retains its MIT notice. Its velocity drives directional stretch.
The original navigation uses 27 px horizontal and 20 px vertical growth.
[Interactions → Selection](glass-material.md#selection-interactions) lets you
tune a smaller pill and a List / Map switcher together.

The raised selection samples the composited bar and filters a visual copy of the
labels inside its moving perimeter. The original controls keep their focus and hit targets. Motion and
transparency preferences suppress lifting. Cleanup releases pointer capture,
timers, observers, spring frames and the nested optical handle. No React or
per-frame Blazor interop is required.

### Compound content and selection ink (2026-12-03)

`content.js` wraps Glisse's framework-independent `createLens` from `lens.ts`.
The JavaScript in `upstream/lens.js` and `upstream/svg.js` is type-stripped from
commit `91ea5e93786588b57c952ba28add1a4192caecc0`, with complete MIT notices.
Imports target the existing browser spring module. Adaptations bound the encoded
map cache to 64 entries, accept the demo's superellipse exponent, and release
unused caches/empty filter registries after the final lens is destroyed.
Consumers receive plain static ES modules; no React, npm or TypeScript runtime.

A lifted selection refracts the painted bar. Native SVG samples the backdrop
directly. WebGL bars use a packed displacement map on the painted surface.
Icons and text magnify together about the moving lens center on the bar’s
horizontal midline. Keeping them outside the displacement filter prevents
the lettering from drifting above or below its resting position.
The compound content inspector retains the full optical controls.
Original anchors and radio buttons keep their
accessible names, hit targets and focus outlines. The two inert visual copies
are clipped to complementary areas and removed when the selection settles.

`GlassPill Compound=true Inspector=true` uses an explicitly marked sibling
`data-glass-content` region instead of the artwork texture. The added demo shows
real HTML text, an image and CSS badge composited by an SVG filter. Source area is
capped at 180,000 CSS pixels; the example is at most 600×280. It is not a full-page
DOM screenshot/capture. Filtering arbitrary large page trees, especially while
scrolling on Safari, is intentionally outside this bounded experiment. Zoom and
saturation remain image-path controls, explained beside the compound example.
CSS frost/accessibility overrides remove the compound filter. Cleanup restores
the source's inline filter and releases graphs, copies and shared registry.

Live shared-Chrome verification: compound source acquired a `glisse-lens` filter
and its filter ID changed with arrow movement; text visibly bent at the lens rim.
A held tab displayed the SVG-filtered label copy with no copied anchors; the
original visual text returned at rest. Keyboard activation retained an unfiltered
3px focus outline. Frost restored the compound source's empty inline filter.
Leaving the demo removed all optical filters, label copies and content registries.
Real Safari/iOS and multi-engine automated execution remain unverified.

The compound inspector suspends its source filter when the lens leaves the
viewport or the document is hidden. Pointer moves use the latest position once
per animation frame. The navigation's three springs share a single paint per
tick. The label lens stretches its fitted map across intermediate widths and
continues to place the filter at the live bounds. Scrolling the artwork only
updates the picture renderer. Run `node --test tests/browser/glass-*.test.mjs`
to check spring batching, placement counts, map reuse and cleanup.

### Marked HTML on WebKit

The compound card is a bounded `data-glass-content` source. Its inspection
lens and a pill fully over the card can share the same source. Chromium uses
its live backdrop for the pill. Other engines select the marked region while it
covers the pill. The demo limits source area to 180,000 CSS pixels.

On WebKit with WebGL 2, the port of Glisse's `drawn.ts` paints supported text,
images and CSS layers into a shared texture. Only the bent rim is drawn over
the real page. Relative movement reuses static content, while edits, font
loads, palette changes and resize invalidate it. Zoom remains an artwork
setting. Complex CSS paint and cross-origin media have the same fidelity
limits as the upstream canvas painter. With no usable WebGL context, the
bounded SVG filter handles the marked content. Both paths retain original
links and text in the DOM.
