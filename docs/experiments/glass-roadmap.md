# NeoUI Glass roadmap

[Research and renderer decisions](glass-research.md) · [Demo shell and switcher proposal](glass-demo.md) · [Host and interaction benchmarks](glass-interactions.md)

**Device milestone — qualify the floating pill on a physical iPhone.** The WebKit renderer is the newest part of the experiment. Automated checks show that the pill and inspection lens can share one HTML texture and reuse it during movement. A user can still see a late reflection or a dropped frame even when those checks pass.

The [Materials](https://neoui-glass-lab.jimmyps-ong.chatgpt.site/experiments/glass/materials/) and [Notes](https://neoui-glass-lab.jimmyps-ong.chatgpt.site/experiments/glass/notes/) playgrounds run the feature-branch experiments. The original v26 build remains the measurement baseline. [Implementation and run instructions](glass.md)

**Renderer status.** P0 and P1 are implemented in the demo. P2 has partial coverage for nested overlays. Notes uses the shared transition for the toolbar menu and both submenus. Chromium checks exercise left and right placement, interruption, keyboard focus, touch and reduced motion. WebKit covers the shared paper texture. The optional edge contrast experiment still needs a device cost comparison. The measured P0 figures below predate both changes.

## Where to use Liquid

Use the Component Lab to test capability. Choose the default treatment by the surface’s role in the app.

| Role | Direction |
| --- | --- |
| Content | Keep scrolling lists, forms, editors and ordinary cards on familiar opaque surfaces. |
| Floating | Give a navigation bar, floating toolbar, search bar or menu one shared refracting face. Start with a subtle bezel for bars. Reserve broader edges for elevated panels such as notification cards. |
| Embedded | Start with simple fills and clear pressed, selected and focus states inside a shared surface. Keep the four Containers treatments available for comparison. |
| Transient | Lift the thumb or selection during interaction. Sample its immediate parent and settle back into the resting treatment. |

**Implemented in the Component Lab.** Liquid controls start unlit in both palettes. The Card uses directional lighting and Full Liquid controls in light mode. Dark mode turns off Card lighting and uses Subtle glass for embedded controls. Use this container profile as the starting point for overlay and dialog comparisons. The [bezel settings](glass-material.md#choosing-a-liquid-bezel) are independent for navigation, controls, panels and Liquid Cards. Directional lighting stays available for experiments and remains the default for Sculpted.

**Refraction P0 · Implemented and measured.** The [refraction benchmark](glass-refraction.md) checks both orientations, a portrait Card and the fitted WebGL curve against SVG. Chromium and WebKit software runs showed no repeatable frame or warm draw regression. Large Chromium crops still exceed the 60 Hz budget. Repeat on physical Safari and Chromium devices before setting a hardware budget.

**Optical profiles P1 · In the Component Lab.** Compare the [resting and lifted profiles](glass-material.md#choosing-a-liquid-bezel) over Optics grid. Check the 14px navigation bezel, 10px panels, 12px Cards and a 16px notification before settling defaults. Vary lifted selection zoom independently of label scale. Try thumb compression and opt-in press magnification. Keep directional lighting off during comparison.

**Application design check.** Use the [Application playground](/experiments/neoui?demo=application) to compare Standard, Liquid and Floating treatments for AppBar and Sidebar over moving content. Check contrast, keyboard focus and frame pacing on both renderers before changing app-wide defaults.

## Component Lab rollout

The first three waves are integrated in the provider-backed [Component Lab](glass.md#component-lab). The [Text fields sample](glass-material.md#text-fields) now uses the same [Liquid Card](glass-material.md#liquid-card) as Containers. Keep these samples and the raw experiments as visual references. The Overlays comparison revisits floating panels from Wave 3. Dialogs and alerts now use the Card optics from Wave 5.

| Wave | Component order | What to verify |
| --- | --- | --- |
| 1 · Moving controls | Switch → Slider → RangeSlider | Live track preview, release and cancellation, numeric steps, nearby thumbs and keyboard adjustments |
| 2 · Choices | Tabs → ButtonGroup → RadioGroup → Checkbox | One moving selection or shared group surface, visible focus, mixed and disabled states |
| 3 · Floating surfaces | Popover → DropdownMenu → ContextMenu → Select | Trigger handoff, placement, independent dismissal, scoped theme and keyboard focus across portals |
| 4 · Fields | Input, Textarea, Combobox and pickers | Caret, selection, validation, IME and mobile keyboards |
| 5 · Larger surfaces | Card (lab) → Dialog and AlertDialog → Sheet and Drawer → AppBar and Sidebar | Contrast and frame pacing with text moving underneath |
| 6 · Composite controls | Pagination, Calendar, grids and editors | Reuse action, field and panel treatments. Adding data rows should add no lenses. |

Keep the public Razor API, bindings and Classic rendering stable. Add each family to the provider-backed Component Lab with live presets, inheritable dark overrides and CSS export. Reuse browser primitives for movement and keep per-frame work out of Blazor. Compare held and resting frames, drag intervals, map fits, uploads and cleanup in Chromium and WebKit. Physical Safari scrolling, high-refresh displays, screen readers and power measurements remain parallel release checks.

### Floating panels, dialogs and application navigation

**1. P0 · Implemented in the Component Lab.** [Overlays](/experiments/neoui?demo=overlays) compares the existing Compact profile with a Container profile derived from the revised Liquid Card. The Select, DropdownMenu, ContextMenu and Popover samples share the same triggers and artwork. Toggle the Card to compare a single popup or a nested branch against the bare image. [Popup settings](glass-material.md#floating-panels) are scoped independently of the trigger and Card. Both popup treatments default to 80% tint in light and dark modes.

- Check Info across the Card boundary and Actions → Jump to over its parent. The browser tests cover palette overrides, theme export, sampled Card pixels, trigger feedback, nested fade and lens cleanup.
- Review both profiles on physical Safari and touch devices before choosing any new defaults. Include flipped placement, scrolling, Combobox and DatePicker in the review.

**2. P1 · Implemented in the Component Lab.** [Dialogs](/experiments/neoui?demo=dialogs) compares Default and Form dialogs, a popover, a nested discard confirmation and a service-driven alert opened from a menu. [Dialog settings](glass-material.md#dialogs-and-alerts) cover the two modal profiles, the embedded controls and the backdrop. Both modal surfaces use the Liquid Card bezel and frost with 70% tint in both modes.

- DialogPortal, DialogOverlay and DialogContentPrimitive continue to own stacking, focus, scroll locks and dismissal. Each modal uses one decorative surface. The dimmer has no lens.
- Exercise Escape from the popover and nested confirmation, cancelling while editing, discarding both layers together and repeated opening. Verify the oversized fallback and reduced motion. Physical Safari, touch and hardware timing checks remain before finalizing defaults.

**3. P2 · Implemented in the Component Lab.** [Sheet & Drawer](/experiments/neoui?demo=sheets) shares the revised Liquid Dialog profile. [Panel settings](glass-material.md#sheet-and-drawer) cover separate surfaces, controls, backdrops and motion. Try all four edges, the compact and full Sheet, and the bottom Drawer at 40%, 65% and 90%.

- Check draft retention and scrolling through height changes, pointer capture outside the grab handle, cancellation and reopening from a nonzero snap. Compare compact refraction with the oversized CSS fallback.
- Verify physical mobile keyboard behavior, gesture feel and frame pacing on hardware before finalizing defaults. Tooltip and HoverCard remain a separate compact-surface review.

**4. P3a · AppBar in the Component Lab.** [Application](/experiments/neoui?demo=application) keeps the store at the same scroll position while switching [AppBar treatments](glass-material.md#application-bars) and palettes. Try search, the profile menu, the notification dialog and the navigation sheet. Narrow layouts also show BottomNav.

- Verify one lens per glass header, none on Standard, texture reuse during playback and no idle draws after pause. Compare text and artwork as each crosses the header.

**5. P3b · Sidebar in the Component Lab.** Select **Navigation → Sidebar** to compare the [three treatments](glass-material.md#sidebars) in light and dark mode. Use the AppBar navigation button to collapse to an icon rail or open the mobile sheet. Changing one navigation surface preserves the other surface’s settings and the store scroll position.

- Check the active item, keyboard dismissal, expanded and rail widths, and reduced motion. Verify the mobile sheet owns only one face and that Standard allocates none.

**6. P3c · Search, bars and compact overlays.** Use [Application](/experiments/neoui?demo=application) → Search to compare the integrated and floating placements. The integrated SearchBar uses the AppBar face. Opening moves the magnifier into the editor as actions recede. X or Escape returns focus to the launcher without replacing the scrolling view. The standalone pill accepts an optional microphone callback.

- [Pill & toolbar](/experiments/neoui?demo=bars) uses SidebarPillNav in the collapsed state, SplitButton menus, a local Spotlight command palette and a separate action bar. Check the handoff to the expanded sidebar and the mobile sheet, hover and keyboard indicator alignment, and command selection.
- [Compact overlays](/experiments/neoui?demo=compact) provides separate tint, frost, radius and rim controls for Tooltip, HoverCard and Toast. Check pointer and keyboard activation, dismissal and palette changes.

**7. P4 · Compound inputs.** [Form controls](/experiments/neoui?demo=forms) covers Combobox, MultiSelect, DatePicker, Calendar, InputGroup and TagInput. A standalone calendar has one Card face. DatePicker shares its popup glass with the calendar. Each grouped editor has one focus surface, including while tags wrap.

**8. P5 · Dense components.** [Data table](/experiments/neoui?demo=table) uses DataTable’s built-in toolbar and pagination. Search print orders, toggle columns, sort by a header, change density and switch from 10 to 100 rows per page. The lens count should stay constant. [Advanced editors](/experiments/neoui?demo=writing) combines CurrencyInput and NumericInput with RichTextEditor and MarkdownEditor. Check a draft across palette and Card changes, including Markdown preview.

**9. P6 · Qualification.** Check performance and accessibility across applications and qualify on physical devices, including iPhone and iPad keyboards, drag and interrupted touch transitions.

Start with the [Liquid and Luma application benchmarks](glass-application-bench.md). Repeat the same workloads after renderer changes and retain the per-round samples for comparison.

**Acceptance checks.** Capture matching light and dark frames over ivory, an image and moving text. Compare Chromium SVG and WebKit WebGL 2 with the current implementation on the same device. Record median and p95 frame intervals, texture uploads and idle draws during open, movement and close. Verify repeated open/close cycles leave no active lenses, listeners or scroll locks. Run the existing portal, trigger and menu checks before and after each change, then add coverage for nested modal focus and cleanup. Include physical Safari and touch review before settling the defaults.

```sh
NEOUI_DEMO_URL=http://127.0.0.1:3000 node --test --test-name-pattern='Portals inherit|Liquid press style|Liquid menu branches|Popup treatments|WebGL popup|Liquid dialog|Dark dialog|WebGL dialog|Liquid Sheet|Liquid Drawer' tests/browser/materials-families.spec.mjs
```

Repeat with `NEOUI_WEBKIT=1`. The WebGL check compares draw and texture upload counters at rest. Use a physical device for frame timing and power measurements.

### Rollout checks

Compare the release WebAssembly demo with `1241607` using `materials-lens-captures.mjs`. The 16 held-control PNGs matched byte for byte across the two builds. These cover the raw Switch, Slider, segmented control and nav pill in both palettes, in Chromium and Playwright WebKit. They do not assess every intermediate frame or every new panel.

The existing selection benchmark measured median / p95 frame gaps of 16.7 / 16.7 ms before and 16.7 / 16.8 ms after in Chromium. WebKit measured 16 / 30 ms in both builds. Bounding-box reads and SVG writes per frame held steady in both engines.

Use `NEOUI_DEMO_URL=http://127.0.0.1:3000 node tests/browser/materials-fields-bench.mjs` to compare the raw and provider scenes. Set `NEOUI_WEBKIT=1` for WebKit. Each moving track reuses its initial displacement map for all 90 samples. The test checks filter identity and SVG image source changes. The two scenes have different layouts and artwork. Frame gaps include the browser and application handling synthetic input, including normal value callbacks. They cannot predict hardware FPS or power consumption.

Observed median / p95 intervals in milliseconds on the cloud browser with software rendering. The WebKit column gives ranges across two runs. All eight raw and provider combinations reused their filters with zero image source rewrites during motion.

| Scene | Chromium | Playwright WebKit |
| --- | --- | --- |
| Raw Switch | 16.7 / 16.7 | 17 / 33–44 |
| Provider Switch | 16.7 / 16.7 | 18–19 / 26–34 |
| Raw Slider | 16.7 / 33.4 | 112–137 / 177–289 |
| Provider Slider | 16.7 / 16.8 | 25 / 50–56 |

The provider Slider improved over the raw scene in this test. WebKit still misses the 16.7 ms budget. The Switch median was 1–2 ms longer in WebKit with overlapping tail timings. Validate both on physical iOS with a real drag before setting a refresh-rate target.

## Shared primitives and library integration

The [consumer contract](glass-material.md#consumer-contract) keeps existing Razor and bindings valid. Theme selection is the app-wide opt-in. Local overrides remain optional.

| Step | Status | Acceptance evidence |
| --- | --- | --- |
| Extract browser primitives inside the demo | Implemented | Share surface bindings, moving filters, pointer handling and motion settings across the existing controls. Preserve the switch map, native backdrop path, label alignment and the public demo entry points. |
| Qualify rendering and cost | In progress | Compare held controls in both palettes across builds using identical viewports. Track map identity, frame intervals, DOM reads, SVG writes, texture uploads and teardown. Repeat on a physical iPhone before drawing device or energy conclusions. |
| [Share the Blazor adapter](glass-material.md#internal-blazor-adapter) | Implemented in the lab | Check both Server and WebAssembly across preset changes, focused text, a live portal, cancelled drags, delayed imports and failed optics. |
| Integrate the application provider | Foundation and waves 1–3 integrated in Component Lab | Live selection and persistence through ThemeService, unchanged gallery examples, CSS overrides and browser-owned cleanup. Circuit reconnect remains open. |
| Package the shared assets | Library source integrated | The Razor class library serves the renderer, motion, surface and style assets with notices. Release qualification and package publication are separate. |

### Selection bars in the Component Lab

The [nav and segment example](glass-material.md#selection-bars-in-the-provider) uses ordinary NeoUI controls and the same browser lens as the raw Selection study. The lab covers live palette and material changes, independent scale settings, keyboard activation, touch and drag. Adaptive contrast is disabled by default. Device qualification and scrollable selection groups remain open.

### Application provider qualification

See the [theme definition and scoped example](glass-material.md#theme-definitions-and-scoped-defaults). Classic makes no material asset requests. Sculpted and Frosted use CSS. Liquid upgrades nearby faces on demand and shares the browser modules with the experiments. The gallery bounds backdrop sampling within each opaque demo panel. Large groups of overlapping backdrop blurs were expensive on software WebKit.

All 16 [control crops](../../tests/browser/materials-provider-captures.mjs) matched byte for byte after the springs settled. The comparison covers Button and Toggle at rest and held off-center in light and dark, with Chromium and WebKit at 1.5 device scale. Provider checks also ran on the unmodified gallery examples in Blazor Server and WebAssembly on both engines.

The [provider benchmark](../../tests/browser/materials-provider-bench.mjs) compares the same Button and Toggle in the WebAssembly Interactions playground against `47992a0`. Each run starts with a real press, sends one synthetic move per animation frame and records 90 intervals after warm-up. Times are requestAnimationFrame intervals in milliseconds, with software rendering on Linux at 1260 × 840. Chromium has one sample per build. WebKit shows the median of three runs per build for each statistic. The WebKit tail varies across runs. These measurements cannot establish a speedup or mobile frame-rate guarantee.

| Engine and control | Before median / p95 | Integrated median / p95 |
| --- | ---: | ---: |
| Chromium SVG Button | 16.7 / 16.7 | 16.7 / 16.7 |
| Chromium SVG Toggle | 16.7 / 16.8 | 16.7 / 16.7 |
| WebKit WebGL Button | 22 / 40 | 23 / 45 |
| WebKit WebGL Toggle | 16 / 35 | 16 / 24 |

A separate 360-frame WebKit run measured Button at 22 / 36 ms before and 23 / 32 ms after, and Toggle at 16 / 20 ms before and 16 / 22 ms after (median / p95). The shorter WebKit runs show a higher Button p95 after integration. Keep this as an open device check.

Both builds showed zero measured control bounding-box reads and zero optical subtree mutations during movement. Filter identity and canvas draw/upload counters stayed stable. The control subtree had no mutations during 500 ms after settling. Physical iPhone scrolling, power consumption, dense scenes and reconnect still require qualification. The selection bars now share this provider. Next, qualify Switch and Slider before expanding overlay support.

### First extraction results

The comparison uses WebAssembly Release builds of `e76dd86` (public v53 source) and the first extraction. [Reproduction instructions](glass.md#compare-the-shared-lens-primitives) cover both the captures and the drag benchmark. We served the local build files to Playwright at the same origin, using 1240 × 850 viewports and a 1.5 device scale.

All 16 held-state PNGs matched byte for byte after settling. The comparison covers four controls, light and dark, and two browser engines. In a separate check, 60 movements across unequal tab widths changed placement and width with a single map fit and no replacement image uploads. Changing optical bend refitted the map. Repeating an identical pose wrote no SVG attributes.

The table summarizes three isolated 90-frame navigation drags per engine and build. Each cell gives the median of the three run-level statistics. Interval measurements use animation callbacks. The offset includes the intentional trailing stretch.

| Engine and build | Median interval | p95 interval | Median offset | Rect reads / frame | SVG writes / frame |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chrome · v53 | 16.7 ms | 16.8 ms | 2.55 px | 0.47 | 0.01 |
| Chrome · shared | 16.7 ms | 16.8 ms | 2.54 px | 0.47 | 0.01 |
| WebKit · v53 | 16 ms | 29 ms | 2.50 px | 0 | 4.16 |
| WebKit · shared | 16 ms | 30 ms | 2.50 px | 0 | 4.19 |

Chrome used the native SVG backdrop. Playwright WebKit used a WebGL picture with a moving SVG filter on the painted bar. WebKit p95 intervals ranged from 26 to 45 ms on v53 and 29 to 33 ms after extraction. These runs cannot reliably distinguish a 1 ms change from run-to-run variation.

The switch and slider no longer import the entire surface renderer through their map helper. Counting reachable static ES modules and their published Brotli files, the controls entry falls from 14 modules (61,009 bytes) to 7 (26,433 bytes). The full glass entry grows from 13 modules (57,135 bytes) to 15 (59,107 bytes). The playground's separate heart can still load the full renderer. Measuring whole-page transfer requires accounting for that shared import and the browser cache.

Physical touch latency, frame presentation and power draw remain open device checks. Software WebKit tail intervals vary between runs. Keep the device milestone even when all visual and lifecycle checks pass.

### Shared interactions and Blazor adapter

The second pass compares the shared interaction handler and adapter against `92053eb` using the same capture and drag procedure. The three pairs of WebAssembly runs alternated which build went first. All 16 settled control images were byte-identical. The timing runs preceded a separate fix to the scale editor's Server event handlers. The JS renderer and default scale values stayed the same.

| Engine and build | Median interval | p95 interval | Median offset | Rect reads / frame | SVG writes / frame |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chrome · first extraction | 16.7 ms | 16.8 ms | 2.55 px | 0.47 | 0.01 |
| Chrome · shared interactions | 16.7 ms | 16.7 ms | 2.55 px | 0.47 | 0.01 |
| WebKit · first extraction | 16 ms | 25 ms | 2.50 px | 0 | 4.20 |
| WebKit · shared interactions | 16 ms | 22 ms | 2.51 px | 0 | 4.23 |

WebKit p95 ranged from 21 to 29 ms before and 22 to 24 ms after. These ranges overlap. The measurements give no clear evidence of a change in drag smoothness. The new shared module adds one request to either static import graph. Published Brotli sizes grew by 638 bytes for the controls entry and 644 bytes for the full glass entry. The two graphs share the module.

[Adapter checks](glass.md#verify-the-internal-adapter) on Interactive Server and WebAssembly exercise five cases in Chrome and Playwright WebKit. The app preserves focus, text selection and checked state across material changes, including in an open portal. Leaving during import skips a stale mount. Changing presets before import finishes applies only the latest settings to both selection bars. Cancelling a captured drag prevents an accidental switch activation. Blocking the optics import leaves keyboard selection and navigation available.

A separate selection regression sends two scale edits in one browser task. The original Server handler could replace the first value with a stale copy. Each handler now changes only its own property. Physical Safari, device power and Server circuit loss remain open checks.

## Interaction priorities

These milestones track input and motion separately from the renderer work below. Start with [Interactions](https://neoui-glass-lab.jimmyps-ong.chatgpt.site/experiments/glass/interactions/). The [motion settings and implementation notes](glass-material.md#button-interactions) describe the first experiment. Choose final growth, rim width and light intensity by component family and palette after reviewing the combinations on devices.

| Priority | Scope | Review criterion |
| --- | --- | --- |
| P0 · Implemented | Button and circular icon press, contact lighting, directional stretch, release and a tuning playground | Compare Touch and Mouse at full and quarter speed. A rapid tap activates once. Dragging stretches the glass, text and icons together while the native hit target and focus ring stay fixed. Cancel, remount, keyboard and reduced motion work. |
| P1 · Implemented | [Navigation pill and List / Map segmented control](glass-material.md#selection-interactions) | Compare speed-based lift and stretch with a clear lens that flexes on acceleration and braking. Let the leading edge follow the finger and the trailing edge catch up. Resist overscroll at either end. Commit selection once and keep vertical scrolling available. |
| P2 · Implemented | [Select, Dropdown, Popover and Notes](glass-material.md#popup-playground) | Hand off the press pose to the existing popup morph. Avoid a second bounce or a flash at the trigger. Keep the existing synchronized text motion and keyboard focus through interruption and nested menus. |
| P3 · Implemented | [Switch, Slider and Toggle](glass-material.md#switch-slider-and-toggle) | The switch previews its landing color with independent on and off timings and commits once. A clear slider lens refracts the live fill and ticks while the percentage stays above the rail. A toggle keeps its selected state distinct from temporary contact feedback. |
| P4 · Next | Device and accessibility qualification | Compare the previous and new behavior on physical Safari and Chromium devices, including 60 and 120 Hz displays. Check latency, scroll cancellation, energy, idle work, keyboard and screen readers before selecting defaults. |

For each phase, record the renderer and backdrop, compare identical gestures on the previous build and check idle callbacks, map identity and texture uploads. Follow [Apple’s interaction principles](https://developer.apple.com/videos/play/wwdc2025/219/) and compare with [Glisse](https://github.com/0kzh/glisse/blob/main/src/internal/press.ts). Velocity-dependent selection stretch is a NeoUI experiment. The [Selection playground](https://neoui-glass-lab.jimmyps-ong.chatgpt.site/experiments/glass/interactions/?demo=selection) exposes lift, maximum extension, sensitivity, travel speed, damping, edge resistance and quarter-speed playback.

The P1 browser test compares a small movement and a flick, checks the settled size with lift and stretch disabled, and verifies that the native filter identity or WebGL texture upload count stays unchanged while dragging. It also checks keyboard selection, release, remount and reduced motion. Chromium adds touch cancellation and vertical scrolling. Physical iPhone and high-refresh comparisons remain open.

### Motion reference for device review

Compare [Moerat’s recording](https://x.com/moeratmo/status/2134747216396820859/video/1) and [interactive demo](https://moerat.dev/liquid-glass) with NeoUI at normal speed, then review individual gestures at quarter speed. These are candidates for comparison before choosing defaults.

| Clip | What to try in NeoUI |
| --- | --- |
| 0–3 s · Switch | Tap quickly, then drag past the switching point and reverse. Try previewing the landing state in the track color while the thumb follows the finger. A small reversal should leave the preview stable. Cancel restores the original state and release commits once. |
| 3–6 s · Slider | Compare a flick with a steady sweep. Let the lens stretch as motion starts, recover at constant speed and compress as it stops. Keep the native value and rail fill under direct control. |
| 6–14 s · Segments and navigation | Repeat the same sweep on both bars. Keep the segmented base still and try a slight lift of the entire navigation bar. Check that glyphs stay centered through reversals. |
| 14–17 s · Actions | Compare a momentary press with the heart toggle. The selected icon should remain legible as the glass settles. |
| 17–25 s · Menus and popover | Watch how Sort By expands from its row and returns to it. Compare the spatial continuity with Notes while keeping our synchronized label fade and immediate keyboard access. |

The Controls and Selection studies share Original and Refined modes for the switch, slider, navigation pill and segmented control. Moerat’s [lift model](https://github.com/unzoid/liquid-glass/blob/b9844c349a5412d02c7441ccaad6e849eb98bf07/packages/liquid-glass/src/motion/lift.ts) separates size from optical strength. It allows size to overshoot and starts lowering no earlier than 220 ms after press. Test that minimum against quick repeated taps without delaying input. Compare our speed-based stretch with [deformation driven by changes in speed](https://github.com/unzoid/liquid-glass/blob/b9844c349a5412d02c7441ccaad6e849eb98bf07/packages/liquid-glass/src/motion/deform.ts) using the same gesture and renderer. Keep reduced motion and cancellation in both test passes.

### P3 control interactions

The [Controls study](https://neoui-glass-lab.jimmyps-ong.chatgpt.site/experiments/glass/interactions/?demo=controls) uses a framing grid, exposure adjustment and favorite heart. Tune each separately and compare all four presets. Run `node --test tests/browser/thumb-motion.spec.mjs` for simulated 60 and 120 Hz acceleration, braking, settling and idle checks. These test the motion model independently of device throughput. Run `node --test tests/browser/materials-controls.spec.mjs` with `NEOUI_DEMO_URL` set to the host. Repeat with `NEOUI_WEBKIT=1` for desktop WebKit. Chromium also tests touch cancellation and native range dragging. P4 still needs physical-device tests for thumb tracking, readability under a finger, switch cancellation during a scroll, screen readers and energy usage.

In a separate 1100 × 830 Linux browser check, two 18-step exposure drags from 35% to 85% of the rail reused a single displacement map in Chrome and Playwright WebKit. The heart used native SVG in Chrome and a WebGL picture in WebKit. Its WebKit texture upload counter stayed unchanged across both drags. During 1.1 seconds at rest after settling, neither browser scheduled another spring frame or changed the rail styles. These counters do not measure device frame rate or battery drain.

### P2 popup interactions

In Liquid, hold a trigger in Materials, pull toward its edge and release inside it. In Notes, try the ellipsis and the two submenu rows. The glass opens from the pressed edge as the trigger settles once. Press Escape mid-open and open again before the return finishes. The labels resume at their visible opacity and the original NeoUI controls retain focus handling.

Run `node --test tests/browser/materials-popup-press.spec.mjs` against the running host with `NEOUI_DEMO_URL` set. Repeat with `NEOUI_WEBKIT=1`. The test checks first-frame alignment within one CSS pixel, monotonic settling, stationary anchors, interrupted returns and reduced motion. The separate renderer and physical-device milestones below remain open.

### P1 drag comparison

Use `node tests/browser/materials-selection-bench.mjs` with `NEOUI_DEMO_URL` set to the running host. Set `NEOUI_WEBKIT=1` for Playwright WebKit. Run each build separately on the same computer. This test holds the Beach selection and sweeps the navigation pill back and forth over 90 animation callbacks at 4.8 CSS pixels per callback. The viewport is 1240 × 850 at 1.5× device scale.

The offset is the median absolute distance between the pointer target and the transformed center of the lens, including the small intentional trailing stretch. The counters track calls to `getBoundingClientRect` and SVG `setAttribute` across the page per callback. The comparison measures a steady drag after the initial lift. It cannot establish presentation latency, energy use or physical-device frame rate.

| Build and browser | Median offset | Rectangle reads | SVG writes |
| --- | ---: | ---: | ---: |
| v44 Chrome | 10.9 px | 5.8 | 37.6 |
| v45 packed selection, Chrome | 3.3 px | 0.5 | 4.0 |
| v44 WebKit | 10.0 px | 6.1 | 68.8 |
| v45 packed selection, WebKit | 3.6 px | 0.0 | 4.1 |

The browser regression test also compares screenshots of a held selection with magnification enabled and bypassed. The Map icon and text must change inside the lens. List must stay identical outside it. A second check measures the painted bounds of the Harbor and Map icons and labels separately. Each must grow while its vertical center stays within two device pixels of its resting position at 1.5× scale.

### P0 button comparison (before foreground stretch)

On the WebAssembly live switcher route, compare **Record visit** in Liquid using Chrome headless with software WebGL at 1152 × 800. Send one synthetic touch move per animation frame along a 55 × 16 px elliptical path. Discard 12 frames and measure 130 more. Two runs per build, ordered previous → candidate → candidate → previous, produced the following results.

| Build | Median callback interval | p95 by run | Additional WebGL draws / uploads |
| --- | ---: | ---: | ---: |
| Previous · fde6ef4 | 16.7 ms | 16.8 / 16.7 ms | 0 / 0 |
| Elastic press | 16.7 ms | 16.7 / 16.7 ms | 0 / 0 |

The measurement covers callback cadence and renderer counters. It cannot establish display presentation times, touch latency, energy use or 120 Hz behavior. The Interactions route also checks native SVG filter identity during a press and unchanged WebGL counters on Playwright WebKit.

## P0 · Implemented and measured

1. Coalesce demand-driven updates. Remove stationary per-surface polling without losing the first scroll update or the final position.
2. Add a reusable single displacement map with a scale derived from actual offsets. Preserve the RGB path for high quality.
3. Gate P1 on a fresh repeat of the original eight-surface Chromium test. Look for zero stationary callbacks, better p95 presentation gaps and improved scrolling over the advanced path. Inspect the optical difference.

## P1 · Implemented in the demo

1. Pool WebGL2 picture contexts, shader and textures. Count contexts and uploads across eight lenses. Test final release and remount.
2. Share one popup transition across real NeoUI Select, Dropdown Menu, nested Notes menus and Popover. Verify cancellation, keyboard selection and focus restoration with motion enabled and reduced.
3. Bring Classic, Sculpted, Frosted and Liquid to the live demo switcher. Keep the same artwork, selections and editable content when switching. Include light and dark and independent lighting adjustment.

## P2 · Before widening adoption

- Measure on integrated graphics, mobile Safari and physical 60/120 Hz displays. Compare energy, frame age and video memory. Profile copy overhead against the direct canvas.
- Exercise press-drag-release, nested overlays, edge flipping, screen readers and touch. Add hardware-specific visual regression baselines.
- Extend to segmented controls, tabs, switches and sliders, then floating toolbars, sheets and dialogs. Validate dense screens before any package proposal.

## P0 measurements

Linux Chromium 156 with ANGLE SwiftShader, 4 CPU cores and a virtual display near 60 Hz. These are medians from nine runs of the [eight-pill comparison](glass.md#repeat-the-rendering-benchmark). The baseline uses the archived v26 browser assets. The restored Blazor pages are tested separately because this fixture isolates renderer cost.

| Renderer | Scroll FPS | p95 gap (ms) | Idle callbacks/s | Scroll CPU cores |
| --- | ---: | ---: | ---: | ---: |
| Baseline | 18.64 | 76.18 | 484.14 | 1.14 |
| Advanced | 19.63 | 67.44 | 0.00 | 1.16 |
| Standard | 56.28 | 23.73 | 0.00 | 0.84 |

The updated Advanced sample was byte-identical to the original still. Standard removes color separation and changes two-axis quantization. At CSS resolution, 4.11% of pixels inside the eight pills differed from the original by over 16 levels in at least one 8-bit channel. This single backdrop cannot establish optical equivalence. These figures do not measure device energy, hardware frame rates or picture-lens latency.

## P1 evidence and remaining questions

Eight lenses on a common picture used one WebGL2 context and one texture upload. All eight redrew after a scroll with no additional upload. One remaining lens kept drawing after seven detached. After the final release, a remount created a new context and uploaded the picture once. This tests sharing and lifetime. It does not establish that copying a shared canvas beats direct rendering on every GPU. Profile this before recommending it for a single high-refresh lens.

The Chromium suite passed on both Blazor Server and WebAssembly. It checks the original routes, preset changes without losing state, interrupted popup motion, focus restoration, mobile width and cleanup. The three popup controls are early prototypes from later waves. They exercise the interaction contract ahead of a package decision. They do not replace the following device qualification, nested controls, accessibility and rollout milestones.

## 1. Qualify scrolling and touch on real devices

Start with Safari on a physical iPhone and Chrome on Android. Run the same sequence in desktop Chromium, Safari and Firefox to distinguish device limits from renderer-specific behavior.

1. Scroll the artwork past the fixed pill, then scroll the heading and badge in the marked HTML card underneath it. Pause with the pill straddling each boundary. Record which renderer is active and watch whether a letter or contour stays aligned with the page.
2. Drag the inspector across the heading while the pill overlaps the card. Drag the active tab, release it, and switch tabs with the keyboard. Check the selection, focus ring and destination. Repeat the visual checks in dark mode and check the reduced-motion and solid-surface preferences.
3. Compare enhanced glass and CSS frost on the same device using three 10-second scrolls per mode. Record the browser, device, observed refresh cadence, a screen recording and a frame trace. Include first entry into the card and steady scrolling as separate measurements. Edit the card text, then leave and revisit the route to check invalidation and cleanup.

**Proposed acceptance target.** At least 95% of steady-scroll frame intervals fall within 1.5 times the device’s observed idle animation interval. Record the frost baseline alongside the result. Also require visually aligned text, one activation per release, and zero additional static-content uploads from movement alone. If the target is missed, use the trace to isolate texture uploads, SVG work or compositing before tuning the effect.

## 2. Extract one opt-in material contract inside the demo

Start with the real Button live-switch proof and its app-wide material cascade. Exercise Classic → Sculpted → Frosted → Liquid → Classic, including a switch during module loading. Then make the pill and inspector consume the same small Blazor-facing API for material, appearance and an optional marked backdrop. Keep activation, selected value and keyboard behavior in their NeoUI controls. Keep renderer selection, motion, source caching and disposal in the browser module. Retain CSS frost as the baseline and the existing accessibility preferences.

The foundation and the first three control families receive the material default from ThemeService through AppProvider. Local overrides are optional. [Architecture and working proof](glass-material.md)

**Done when** focus and button identity survive live switching, both existing lens examples use the contract in the Server and WebAssembly hosts, navigating away releases resources, and moving the lens produces no per-frame .NET calls. The advanced optics controls can stay in the lab while ordinary callers get usable defaults.

## 3. Prove reuse with a segmented view switcher

The **List / Map** switcher in Interactions uses NeoUI’s single-select ToggleGroup and a bound view. It shares the lifted selection and renderer with the navigation links. Compare its movement on devices with the upstream segmented control. [NeoUI ToggleGroup](../../src/NeoUI.Blazor/Components/ToggleGroup/ToggleGroup.razor) · [Glisse segmented control](https://github.com/0kzh/glisse/blob/main/src/segmented-control.tsx)

**Done when** pointer, keyboard and programmatic value changes agree with the displayed selection, disabled choices stay disabled, and the switcher uses the same renderer and cleanup as the pill. Repeat the device scroll check with both controls mounted.

## 4. Decide the experimental release scope

Use the device results and both component integrations to decide whether to offer an opt-in preview in NeoUI. Document verified browser and backdrop combinations, fallback behavior, measured surface sizes, static asset loading and upstream MIT attribution. Include a minimal consumer example that needs no React or npm setup.

**Decision.** Promote the small controls that meet the criteria. A browser or surface that misses them can ship with CSS frost or remain in the lab. Defer larger sheets and panels until they have their own frame and readability measurements.

## After milestone 4 — component rollout

Follow the [Component Lab waves](#component-lab-rollout) above. Follow-on candidates include QuantityStepper and Rating for small controls, Menubar, SplitButton, Tooltip, HoverCard and Toast for overlays, InputGroup, MultiSelect and TagInput for fields and the app surfaces NavigationMenu and ResponsiveNav. Let labels, separators and layout helpers inherit foreground and spacing without creating more renderers. Release decisions remain separate from opt-in feature-branch integration. Record whether each family owns a surface, shares a parent or uses CSS. Label, Typography, Separator and layout helpers inherit the surrounding material. Evaluate a scrolling application with a header, actions and bottom bar together before broad release.

## Accepted experiment — directional lighting on larger surfaces

Accepted on 4 December 2026 for a floating bar and a multiline editor. The reference implementation is demo v25 at commit `de42e45c` on `feat/neoui-glass-poc`. The refractive Glass controls have their own v21 baseline. [Open the directional lighting demo](https://neoui-glass-lab.jimmyps-ong.chatgpt.site/experiments/glass/lighting/).

The opaque surface uses a CSS highlight on the edge facing the light, shading on the opposite edge, and a subtle cast shadow. Both surfaces share a light direction. Bevel size controls the lit edge, shadow offset sets the distance away from the light, and shadow depth controls softness. Day, Night and the lighting toggle allow comparison while editing.

The v25 starting settings are 315° (upper left), 70% intensity, a 4 px bevel, a 4 px shadow offset and 4 px shadow depth. Bevel and offset are independently adjustable from 0 to 24 px. **Reset lighting** restores these settings.
