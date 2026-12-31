# P6e through P6h · Liquid interactions under network latency

Use the [shared demo](glass-demo.md) on both hosts. The [benchmark page](../../demo/NeoUI.Demo.Shared/Pages/Experiments/Studio/BenchmarkStudio.razor) accepts `?preset=liquid&interaction=browser` or `?preset=liquid&interaction=blazor`. This pins the measured controls in Application and Settings. Omitting the interaction parameter preserves the older rendering benchmarks and their mixed component defaults. The rest of the gallery keeps its existing policy.

## Reproduction

Run Release builds of NeoUI.Demo.Server and NeoUI.Demo.Wasm on separate loopback HTTP ports. Serve the WASM publish directory's wwwroot with an index.html fallback for client-side routes. Use the Playwright dependency in tests/browser. Set CHROMIUM to a local Chromium executable if needed.

```sh
NEOUI_SERVER_URL=http://127.0.0.1:4293 NEOUI_WASM_URL=http://127.0.0.1:4292 \
  MATERIAL_RTT=0,50,100,200 MATERIAL_TRIALS=5 \
  node tests/browser/materials-interaction-bench.mjs > interactions.json
```

The [runner](../../tests/browser/materials-interaction-bench.mjs) creates an isolated browser context per configuration. It checks the interactive renderer name, SignalR use and Browser-mode control markers. A loopback TCP relay adds half the selected delay to each direction, including already-open WebSockets. The application first loads, connects and warms up without added delay. An uncached HTTP probe checks each delay level. The Blazor runs use ascending delays and the Browser runs reverse that order.

- **Application** opens the AppBar profile menu, waits for keyboard readiness and dismisses it with Escape. The interval to open ends when a menu item has layout and visible styling in the viewport. P6e Blazor installed its keyboard listener after positioning. P6f persistent menus install it on mount. The runner records that registration and waits for it before testing Escape. The raw menu.listener field is its signed offset from pointer down. A negative offset means the mounted portal already had a listener before this open. Escape ends when the trigger reports collapsed. The focus check waits for the menu to disappear, another 200 ms plus the configured round trip, then up to one second for the trigger to regain focus.
- **Settings** toggles New orders, fills Store name, opens Email summary and alternates Daily and Weekly. The timer starts in the browser on pointer down, key down or the native input event. It observes the checked attribute, field value, first visible option or selected trigger text. Input timing excludes inserting the text itself. Each bound measurement ends when a .NET render supplies the expected value to a separate hidden marker. A trial fails on timeout, a wrong final value or an unhandled page error.
- **Scrolling** covers the full AppBar range and returns in 24 steps once per configuration and delay. The harness records renderer continuity, animation callback gaps and outbound SignalR frame counts during the sweep. A frame can be a heartbeat. This probe cannot time physical presentation.

These are warm DOM response times. They exclude cold startup, data fetching, persistence to an application API and the end of visual transitions. WebAssembly updates local .NET state without a network request in this workload. The probes still pass through the delayed relay. Do not extrapolate to a form that calls a remote service on each edit. The same Chromium native SVG renderer runs in every cell to isolate hosting and interaction policy. The [P6d checks](glass-application-bench.md#p6d--full-scroll-range) separately cover WebKit regional refraction.

## P6e results

Chromium 156.0.8078.79, Release .NET 10, 1100 × 820 viewport on Linux with software graphics. Each number is a median in milliseconds over five trials after a warm-up. Each host and interaction pair was run in its own context. Host label detection used RendererInfo on Server, then OperatingSystem.IsBrowser on WebAssembly after the diagnostic property was unavailable in the published client. The final source uses the latter check for both hosts.

| Host | Interaction | Added ms | Menu | Escape | Switch | Select | Choice | Switch bound | Choice bound | Input bound |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Server | Blazor | 0 | 85.5 | 35.5 | 87 | 711.1 | 115 | 87 | 115 | 11.7 |
| Server | Blazor | 50 | 162.6 | 79.9 | 97 | 848.4 | 128.3 | 97 | 128.3 | 63.2 |
| Server | Blazor | 100 | 250.1 | 118.3 | 135.1 | 756.9 | 157.1 | 135.1 | 157.1 | 108.8 |
| Server | Blazor | 200 | 432.4 | 221.4 | 227.5 | 846.8 | 274.1 | 227.5 | 274.1 | 213.1 |
| Server | Browser | 0 | 56.9 | 23.9 | 6 | 184 | 29.2 | 87.5 | 81 | 12.5 |
| Server | Browser | 50 | 64.6 | 34.4 | 4.2 | 293.5 | 35.6 | 75.1 | 116.3 | 73.2 |
| Server | Browser | 100 | 63.7 | 40.1 | 6 | 181.7 | 45.2 | 119.3 | 157.5 | 114.6 |
| Server | Browser | 200 | 42.1 | 32.1 | 4.5 | 171.6 | 46.3 | 215.7 | 256.7 | 216.4 |
| WebAssembly | Blazor | 0 | 166.1 | 64.5 | 97 | 238.7 | 132.5 | 97 | 132.6 | 38.2 |
| WebAssembly | Blazor | 50 | 131.1 | 46.3 | 80.2 | 219.7 | 99.6 | 80.2 | 99.7 | 34.1 |
| WebAssembly | Blazor | 100 | 103.4 | 44.3 | 71.9 | 244.5 | 74.3 | 72 | 74.3 | 27.8 |
| WebAssembly | Blazor | 200 | 232.5 | 51 | 49.6 | 210.2 | 77 | 49.6 | 77 | 27.8 |
| WebAssembly | Browser | 0 | 49.2 | 68.6 | 40.2 | 230.3 | 44.7 | 40.2 | 91.3 | 52.7 |
| WebAssembly | Browser | 50 | 57.2 | 74.6 | 47.4 | 249.9 | 45.2 | 47.4 | 77 | 37.5 |
| WebAssembly | Browser | 100 | 49.4 | 63.9 | 57.8 | 183.4 | 40.7 | 57.8 | 97.8 | 34.3 |
| WebAssembly | Browser | 200 | 47.6 | 94.1 | 43.6 | 208.4 | 35.3 | 43.7 | 73 | 42.8 |

### Keyboard focus after Escape

| Host | Interaction | Trigger regained focus |
| --- | --- | ---: |
| Server | Blazor | 0 / 20 |
| Server | Browser | 20 / 20 |
| WebAssembly | Blazor | 0 / 20 |
| WebAssembly | Browser | 20 / 20 |

## Implications for the gallery

Prioritize Browser interaction for the AppBar menu and Settings controls on Interactive Server. At 200 ms added round-trip delay, the Browser Switch reflected the change in 4.5 ms and the bound value arrived in 215.7 ms. Keep save confirmation tied to application state. The Server Blazor menu took 432.4 ms to open, compared with 42.1 ms in Browser mode. Profile Select opening separately. Even with zero added delay, Server Blazor took 711.1 ms to show an option.

WebAssembly ran the measured application logic on the client. The variability across delay settings warrants repeated runs before changing its defaults. Browser mode improved menu opening and choice feedback here, while Escape took longer at 200 ms. Keep interaction policy independent of the selected theme.

All 384 scroll samples across 16 sweeps retained native SVG. The eight Server sweeps sent zero outbound SignalR frames. Median animation callback gaps per sweep ranged from 50 to 83.3 ms on this software-rendered host. This run cannot establish 60 fps on hardware.

## P6e follow-up checks

- All 80 timed menus closed. Investigate focus restoration in Blazor mode on both hosts. Add a separate first-open test for Escape while the menu is positioning. A preliminary run missed an early Escape before the keyboard handler was ready.
- Investigate the JSDisconnectedException logged by SelectContentPrimitive during Server cleanup after disconnection. The measured actions all reached their expected state.
- Verify nested dialog exits, focus return, keyboard handling and scroll locks in Browser mode before changing modal defaults. Repeat the gallery checks on physical devices.

## P6f · Interaction and dialog lifecycle

The four configurations keep their P6e meanings. The benchmark route now forwards the same interaction override to Dialog and AlertDialog. [Browser dialogs](../browser-interactions.md#browser-dialogs-p6f-unreleased) keep the existing portal mounted. Hidden content is inert. Button, scrim and keyboard actions can update presentation immediately. Subscribed changes flow to .NET in order, and versioned Open commands take precedence over old notifications. Model-dependent dialogs can continue using the lazy Blazor path.

### Changes under test

- **DropdownMenu** installs the keyboard handler before allowing the portal to autofocus. A mounted menu reuses its subscriptions. Escape returns focus to the trigger unless another overlay took focus.
- **Dialog and AlertDialog** use the shared browser trap and reference-counted scroll lock. Blazor installs keyboard handling, focus and locking together. Browser mode also handles local dismissal, exits and reopening during an exit. The default animation and palette are unchanged.
- **Select** keeps the Blazor trigger and item callbacks. For the default persistent popup, the browser reads the open command from the portal render, positions the listbox and reveals it with its keyboard handler ready. A stale placement cannot reopen a dismissed listbox. Floating UI skips redundant initial measurements when the caller already applied the position. The nonpersistent Select path retains its existing setup. Module disposal handles a disconnected circuit.

### Comparing the same workloads

Run the P6e command above against both Release hosts. Each cell is the P6e median followed by the P6f median in milliseconds. Both sessions used the same Chromium version, viewport, software graphics, network relay, warm-up, actions and five trials per delay. The Server Blazor Application run overlapped a separate test suite, so the entire Application run for that configuration was repeated in isolation. Only the isolated run is included. The Settings run was separate.

| Host | Interaction | Added RTT | Menu | Escape | Select | Choice | Switch |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Server | Blazor | 0 | 85.5 → 80.5 | 35.5 → 47.1 | 711.1 → 748.7 | 115 → 235.5 | 87 → 80.1 |
| Server | Blazor | 50 | 162.6 → 196.9 | 79.9 → 77.8 | 848.4 → 360.4 | 128.3 → 171.8 | 97 → 105 |
| Server | Blazor | 100 | 250.1 → 264.9 | 118.3 → 124.1 | 756.9 → 564 | 157.1 → 216.9 | 135.1 → 142.8 |
| Server | Blazor | 200 | 432.4 → 452.8 | 221.4 → 221.1 | 846.8 → 437.1 | 274.1 → 347.4 | 227.5 → 261.1 |
| Server | Browser | 0 | 56.9 → 58.3 | 23.9 → 27.6 | 184 → 199.5 | 29.2 → 41.9 | 6 → 7.7 |
| Server | Browser | 50 | 64.6 → 60.1 | 34.4 → 30.7 | 293.5 → 209.7 | 35.6 → 40.1 | 4.2 → 6.6 |
| Server | Browser | 100 | 63.7 → 90 | 40.1 → 81.2 | 181.7 → 192.9 | 45.2 → 47.9 | 6 → 7.6 |
| Server | Browser | 200 | 42.1 → 67.1 | 32.1 → 77.9 | 171.6 → 264.1 | 46.3 → 47.9 | 4.5 → 10.7 |
| WebAssembly | Blazor | 0 | 166.1 → 72.9 | 64.5 → 56.6 | 238.7 → 263.3 | 132.5 → 105.2 | 97 → 76.2 |
| WebAssembly | Blazor | 50 | 131.1 → 76.7 | 46.3 → 59.3 | 219.7 → 264.7 | 99.6 → 79.5 | 80.2 → 69.9 |
| WebAssembly | Blazor | 100 | 103.4 → 67.4 | 44.3 → 57.4 | 244.5 → 199.4 | 74.3 → 88.6 | 71.9 → 50.2 |
| WebAssembly | Blazor | 200 | 232.5 → 66.5 | 51 → 47.7 | 210.2 → 225.3 | 77 → 93.5 | 49.6 → 56.6 |
| WebAssembly | Browser | 0 | 49.2 → 61.4 | 68.6 → 81.3 | 230.3 → 263.4 | 44.7 → 67.1 | 40.2 → 70.4 |
| WebAssembly | Browser | 50 | 57.2 → 43.3 | 74.6 → 68.8 | 249.9 → 229.3 | 45.2 → 41 | 47.4 → 70.2 |
| WebAssembly | Browser | 100 | 49.4 → 47.1 | 63.9 → 77.7 | 183.4 → 310.7 | 40.7 → 48.4 | 57.8 → 46.5 |
| WebAssembly | Browser | 200 | 47.6 → 45.5 | 94.1 → 89.2 | 208.4 → 265.2 | 35.3 → 55.9 | 43.6 → 59.4 |

AppBar Escape restored focus in 20/20 trials in each configuration. Blazor improved from 0/40 to 40/40 across the two hosts. Browser retained 40/40. All 384 sampled steps across 16 scroll sweeps retained native SVG. The eight Server sweeps sent zero outbound SignalR frames. Median callback gaps by sweep ranged from 50 to 108.3 ms compared with 50 to 83.3 ms in P6e. The unchanged Switch workload also varied between sessions. Use the results to diagnose round trips and focus behavior. The host is unsuitable for certifying hardware frame rate.

### Dialog comparison

The original P6e benchmark did not time dialogs. Run the following against the saved P6e builds with MATERIAL_MODES=Blazor, then against P6f with both modes. The older demo used Blazor for every dialog, including when a Browser workload was requested. Both P6f modes therefore share the same P6e baseline per host.

```sh
MATERIAL_WORKLOADS=dialogs MATERIAL_RTT=0,200 MATERIAL_TRIALS=5 \
  node tests/browser/materials-interaction-bench.mjs > dialogs.json
```

The Details workload measures pointer down to a visible dialog with focus inside and the body locked. After entry finishes, Escape is timed until the trigger has focus again, the panel reports closed and the lock has been released. Each run waits for the exit to finish before reopening. Frame counts include possible SignalR heartbeats. This dialog has no application callback. The bound editor is covered separately in regression tests.

| Host | P6f interaction | Added RTT | Focus and lock | Restore and unlock |
| --- | --- | ---: | ---: | ---: |
| Server | Blazor | 0 | 438.8 → 343.4 | 156.6 → 86.6 |
| Server | Blazor | 200 | 1417.5 → 698 | 873.9 → 435.8 |
| Server | Browser | 0 | 438.8 → 206.2 | 156.6 → 59.2 |
| Server | Browser | 200 | 1417.5 → 221.5 | 873.9 → 46.8 |
| WebAssembly | Blazor | 0 | 371.5 → 338.7 | 128.7 → 92.3 |
| WebAssembly | Blazor | 200 | 440.2 → 406.9 | 91.1 → 94.2 |
| WebAssembly | Browser | 0 | 371.5 → 239.1 | 128.7 → 102.3 |
| WebAssembly | Browser | 200 | 440.2 → 226.5 | 91.1 → 76.2 |

At 200 ms added delay the median Server frame count for one open and Escape fell from 17 to 9 with Blazor. All five Browser trials at this delay finished with zero outbound frames. Across all 40 P6f dialog trials the panel gained focus, locked scrolling and restored the trigger and scrolling after Escape. Browser-mode dialog opening improved on both hosts. The Blazor WebAssembly close measurement at 200 ms rose 3.1 ms. That client has no remote application calls in this test.

### Repeating the Settings baseline

To check timing variance, the same P6e Release binaries ran Settings again at the two endpoints during the P6f session. Each comparison run uses five trials per cell. The measurements are sequential, with no competing test suite during these runs. The repetition is a separate control and does not replace the P6e numbers above.

| Host | Interaction | Added RTT | Select · archived P6e | Select · repeated P6e | Select · P6f | Choice · repeated P6e | Choice · P6f |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Server | Blazor | 0 | 711.1 | 746.3 | 748.7 | 76 | 235.5 |
| Server | Blazor | 200 | 846.8 | 797.8 | 437.1 | 271.8 | 347.4 |
| Server | Browser | 0 | 184 | 161.9 | 199.5 | 30.1 | 41.9 |
| Server | Browser | 200 | 171.6 | 198.5 | 264.1 | 33.9 | 47.9 |
| WebAssembly | Blazor | 0 | 238.7 | 274.9 | 263.3 | 137.3 | 105.2 |
| WebAssembly | Blazor | 200 | 210.2 | 274 | 225.3 | 82.3 | 93.5 |
| WebAssembly | Browser | 0 | 230.3 | 210.8 | 263.4 | 43.3 | 67.1 |
| WebAssembly | Browser | 200 | 208.4 | 180.8 | 265.2 | 46.2 | 55.9 |

The strongest Select result was opening on Server with Blazor at 200 ms, down 48% against the archived run and 45% against the repeat. At zero added delay it was essentially unchanged against the repeat. Choice feedback on Server with Blazor took longer, by 75.6 ms at 200 ms compared with the repeat. For Browser interaction on both hosts, opening and choice feedback were slower at both endpoints than in either baseline. The separate Switch timings also moved. Five samples on a software graphics host cannot isolate the cause. Profile pointer handling, layout, material rendering and the selection commit separately before expanding the optimization. Keep the interaction policy independent of the Liquid theme.

### Regression checks

Run the first command against the browser test host, then the second once per published demo host. Point CHROMIUM at the test executable if necessary.

```sh
NEOUI_TEST_URL=http://127.0.0.1:4328 node --test --test-concurrency=1 \
  tests/browser/dialog-exit.spec.mjs tests/browser/menu-opening-focus.spec.mjs
NEOUI_DEMO_URL=http://127.0.0.1:4323 node --test tests/browser/materials-interaction.spec.mjs
```

The fixture covers nested dismissal, simultaneous exits, reopening, delayed binding acknowledgements, retained editor state, lazy model cleanup, focus trapping, lock release and menu opening with keyboard, mouse and emulated touch. The demo tests issue Escape on first menu focus and exercise the Select trigger width, active option, keyboard cancel and commit, reopening and focus after an outside click. Physical iPhone and iPad testing remains outstanding.

## P6g · Select focus and Liquid popup setup

P6g keeps the P6f dialog lifecycle, AppBar Escape fix and persistent Blazor Select path. It leaves the default interaction policy unchanged.

- Browser popups again use P6e's initial placement and synchronous Floating UI subscription callback, including when an open layer is repositioned. Blazor keeps the P6f behavior. A persistent Blazor Select already applied its placement before subscribing and needs no duplicate measurement.
- Browser Select keeps DOM focus on the listbox as the active option changes. Navigation only calls focus if the listbox lost it. Re-entering an already active option with the pointer skips the repeated scroll. Keyboard commands still scroll to the active option. Blazor Select updates only changed focus attributes and drops two unused rectangle reads.
- Native Liquid floating panels read current bounds, corner radius and resolved surface color together on mount. Decorative changes then use those readings for the first render only. No screenshot, geometry or filter is retained across closures. Later resizes and theme changes continue through the existing renderer. WebGL and CSS fallback still resolve their normal sources.

### Isolating the cost

The diagnostic used a warm WebAssembly Settings page with Browser interaction in Chromium. It timed the listbox focus call and the panel update from the start of theme inheritance through the end of renderer setup using the page clock. These timings include synchronous browser style and layout work. They are separate from the uninstrumented comparison below.

| Diagnostic | Trials | Focus call | Material setup |
| --- | ---: | ---: | ---: |
| P6f | 10 | 46.2 ms | 30.4 ms |
| Read bounds alone before decoration | 9 | 49.8 ms | 32.9 ms |
| Read bounds, radius and color together | 9 | 48.7 ms | 10.8 ms |

Reading only bounds shifted the layout cost to the corner style read. The combined read reduced setup time in this sample. Initial focus still takes time. Repeated navigation is where redundant focus calls were removed. These instrumented runs used different sessions and cannot establish a precise speedup for the whole interaction.

Two additional runs held P6g positioning and focus handling constant on a single WebAssembly Settings page per run. Each discarded four warmups and measured 20 opens. The first used a repeating off, on, on, off pattern for grouped material reads and the second reversed that order. All opens used the native SVG filter. The visibility observer here checks option visibility after material setup. Its timing differs from the Release benchmark and does not measure presentation to the display.

| Order | Samples per setting | Listbox focus | Material setup | Pointer down to visible option |
| --- | ---: | ---: | ---: | ---: |
| Off first | 10 | 31.15 → 43.85 | 25.10 → 8.25 | 123.60 → 131.60 |
| On first | 10 | 35.15 → 33.85 | 30.40 → 9.15 | 139.90 → 111.90 |
| Both | 20 | 34.50 → 35.70 | 27.70 → 8.65 | 132.85 → 121.45 |

Values show medians in milliseconds with grouped reads off → on. Grouped reads reduced median setup by 69% across the two runs. Initial focus changed by 1.2 ms. The time to a visible option fell by 11.4 ms overall, but the direction varied by order. The result supports the smaller setup cost. It does not establish a reliable end-to-end gain from that change alone.

### Release comparison

Repeat the reproduction command at the top of this document. The benchmark reuses the archived P6e and P6f measurements and runs P6g sequentially on the same four configurations. All runs use the same five trials per action, scenario and round-trip delay, with the same Chromium version and viewport. Timings are warm DOM medians in milliseconds, in order **P6e → P6f → P6g**. Each All row pools 20 trials, with equal weight for each delay. Differences with delay on WebAssembly and the unchanged Switch give context for host variability.

| Host | Interaction | RTT | Select open | Choice text | Menu open | Menu Escape | Switch |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Server | Blazor | 0 | 711.1 → 748.7 → 292.1 | 115 → 235.5 → 250.3 | 85.5 → 80.5 → 114.9 | 35.5 → 47.1 → 30 | 87 → 80.1 → 37.1 |
| Server | Blazor | 50 | 848.4 → 360.4 → 338.7 | 128.3 → 171.8 → 196 | 162.6 → 196.9 → 192.1 | 79.9 → 77.8 → 85.1 | 97 → 105 → 84.5 |
| Server | Blazor | 100 | 756.9 → 564 → 313 | 157.1 → 216.9 → 254 | 250.1 → 264.9 → 273.5 | 118.3 → 124.1 → 120.9 | 135.1 → 142.8 → 139.6 |
| Server | Blazor | 200 | 846.8 → 437.1 → 407.9 | 274.1 → 347.4 → 260.2 | 432.4 → 452.8 → 457.5 | 221.4 → 221.1 → 221.6 | 227.5 → 261.1 → 229.8 |
| Server | Blazor | All | 840 → 496.9 → 337.6 | 152.3 → 251.8 → 253.3 | 203.8 → 237.6 → 249.1 | 102.9 → 115.3 → 118.5 | 112.9 → 122.3 → 116.9 |
| Server | Browser | 0 | 184 → 199.5 → 214 | 29.2 → 41.9 → 45.4 | 56.9 → 58.3 → 46.7 | 23.9 → 27.6 → 30 | 6 → 7.7 → 6.1 |
| Server | Browser | 50 | 293.5 → 209.7 → 264.1 | 35.6 → 40.1 → 48.3 | 64.6 → 60.1 → 62.7 | 34.4 → 30.7 → 33.6 | 4.2 → 6.6 → 5.8 |
| Server | Browser | 100 | 181.7 → 192.9 → 229.5 | 45.2 → 47.9 → 42.6 | 63.7 → 90 → 48.8 | 40.1 → 81.2 → 29.2 | 6 → 7.6 → 4.5 |
| Server | Browser | 200 | 171.6 → 264.1 → 203.2 | 46.3 → 47.9 → 58.4 | 42.1 → 67.1 → 80.6 | 32.1 → 77.9 → 46.6 | 4.5 → 10.7 → 6.4 |
| Server | Browser | All | 182.8 → 230.9 → 222.8 | 39.2 → 44.5 → 48.2 | 59.5 → 65.4 → 54 | 33.4 → 31.2 → 33.5 | 5.5 → 7.3 → 6 |
| WebAssembly | Blazor | 0 | 238.7 → 263.3 → 268 | 132.5 → 105.2 → 158 | 166.1 → 72.9 → 90.7 | 64.5 → 56.6 → 85.8 | 97 → 76.2 → 67.5 |
| WebAssembly | Blazor | 50 | 219.7 → 264.7 → 255 | 99.6 → 79.5 → 85.7 | 131.1 → 76.7 → 60.4 | 46.3 → 59.3 → 56.6 | 80.2 → 69.9 → 68.4 |
| WebAssembly | Blazor | 100 | 244.5 → 199.4 → 220.3 | 74.3 → 88.6 → 138.1 | 103.4 → 67.4 → 66.4 | 44.3 → 57.4 → 58.4 | 71.9 → 50.2 → 64.6 |
| WebAssembly | Blazor | 200 | 210.2 → 225.3 → 161 | 77 → 93.5 → 119.3 | 232.5 → 66.5 → 66.8 | 51 → 47.7 → 42.6 | 49.6 → 56.6 → 56 |
| WebAssembly | Blazor | All | 222.5 → 227.1 → 195.7 | 89 → 91.6 → 113.2 | 143.3 → 70.2 → 68.8 | 49.8 → 53.3 → 57.5 | 73.7 → 62.2 → 65.6 |
| WebAssembly | Browser | 0 | 230.3 → 263.4 → 142.1 | 44.7 → 67.1 → 44.6 | 49.2 → 61.4 → 55.4 | 68.6 → 81.3 → 67.7 | 40.2 → 70.4 → 36.7 |
| WebAssembly | Browser | 50 | 249.9 → 229.3 → 170.4 | 45.2 → 41 → 44 | 57.2 → 43.3 → 44.7 | 74.6 → 68.8 → 91.1 | 47.4 → 70.2 → 42 |
| WebAssembly | Browser | 100 | 183.4 → 310.7 → 211.9 | 40.7 → 48.4 → 49.7 | 49.4 → 47.1 → 46.3 | 63.9 → 77.7 → 80.4 | 57.8 → 46.5 → 57.7 |
| WebAssembly | Browser | 200 | 208.4 → 265.2 → 201.6 | 35.3 → 55.9 → 36.2 | 47.6 → 45.5 → 51 | 94.1 → 89.2 → 114.5 | 43.6 → 59.4 → 44.5 |
| WebAssembly | Browser | All | 208.8 → 260.4 → 180.1 | 43.3 → 47.3 → 43.5 | 49.3 → 48.2 → 48.6 | 76.4 → 82.6 → 89.1 | 46.7 → 48.3 → 44.4 |

### Interpretation

- **Browser interaction.** On WebAssembly the median Select opened 31% sooner than P6f and 14% sooner than P6e. Choice feedback was within 1 ms of P6e. On Server, opening improved only 3.5% against P6f and remained 22% slower than P6e. The trigger showed the choice 3.7 ms later than P6f, though the Server binding finished 10.3 ms earlier. Keep the current local focus behavior and profile the choice handler separately before making further Browser changes.
- **Blazor interaction.** Median opening improved 32% on Server and 14% on WebAssembly against P6f. Choice feedback on Server was almost unchanged against P6f and still substantially slower than P6e. On WebAssembly it took 21.6 ms longer than P6f. A faster open does not imply a faster selection commit.
- **Application.** AppBar Escape restored focus in all 80 P6g trials, matching P6f. The 16 scroll sweeps recorded no renderer switches over 384 steps and no outbound Server frames. Median frame callback gaps per sweep ranged from 50 to 133 ms on this software graphics host, compared with 50 to 108 ms in P6f. These checks establish renderer continuity. They do not establish device frame rates.

The runs use separate sessions. Only the alternating diagnostic isolates one code change. The end-to-end differences include host variability, particularly in the zero-delay Server runs.

### P6g regression coverage

Run `node --test tests/browser/positioning-detach.spec.mjs` with CHROMIUM set, then repeat with `NEOUI_BROWSER_ENGINE=webkit`. The tests use the real controller with an instrumented Floating UI substitute. They check the placement calls on open and reopen, observer cleanup, detached anchors and corner styling. All 16 checks passed on each engine. WebKit used an explicit Playwright executable path on this host.

The demo test above now covers Home and End, pointer movement in Browser mode, and the number of listbox focus calls during navigation. All four combinations passed in Chromium, including cancel, commit, reopen, focus restoration and outside-click handling. The separate visual check uses the published Server Settings page in Chromium. The first observable native Select filter and the settled filter 650 ms later agreed in both themes and both interaction modes over two opens each. All eight checks matched P6f for geometry, palette, color, clipping, renderer and SVG definitions after normalizing generated IDs. The four settled popup screenshots matched P6f pixel for pixel.

This comparison covers Application and Settings. The P6f dialog timings above remain the latest separate lifecycle measurements. Physical iPhone and iPad interaction and first-frame rendering still need device verification.

## P6h · Selection feedback and Server with Browser interaction

The change is limited to the mounted Blazor Select. The listbox already controls the keyboard cursor locally. It now uses a delegated pointer handler for the same active descendant. This avoids sending a Blazor mouseenter event, changing shared state and rendering the portal on the way to a click. Pointer movement leaves the selected value, list scroll and DOM focus alone. Touch, disabled options and movement within one option are ignored. Selection, dismissal and binding stay with Blazor. The unmounted path retains its existing handlers. Browser interaction retains the P6g controller and positioning sequence.

### What the Select timer includes

The release runner measures the first visible option on open and the changed trigger text on choice. A separate Settings diagnostic traced pointer events, WebSocket sends, listbox focus, trigger focus and the popup visibility events in the page clock. It repeated four warm trials each at 0 and 200 ms added round trip per tested configuration. These instrumented runs are separate from the full release results below.

- **Server using Browser interaction.** In the archived runs, opening took 182.8 ms in P6e and 222.8 ms in P6g. During the repeat, neither version sent any WebSocket frames between pressing the trigger and observing the option across 16 opens. The Browser controller handles the click, positions and focuses the panel locally. In both versions the option click updates the trigger and restores focus before the application commit. The network still affects when the application receives a choice.
- **Server using Blazor interaction.** P6e showed the selected text without a synchronous return of focus to the trigger in all eight traces. P6g called focus on the trigger in all eight. The median call took 40.9 ms, including any pending style or layout work. On WebAssembly with Blazor that call took 63.4 ms in the P6g diagnostic. The text timer can include this work because mutation observers run at a microtask checkpoint. Delaying focus just to move this cost outside the timer would weaken the interaction.
- **Hover traffic.** Both P6e and P6g sent a message before pointer down on each of the eight Server Blazor choices. The option's mouseenter handler propagated focus through the Select context even though keyboard navigation was already local. This is avoidable work common to both releases. It does not by itself explain the difference between versions.

#### Server with Browser interaction, instrumented opening

| Version | Press to click | Click to listbox focus call | Focus call | End of focus call to visible option | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| P6e | 50.4 | 33.5 | 52.7 | 74.4 | 199.1 |
| P6g | 55.1 | 35.6 | 53.8 | 43.3 | 189.8 |

Medians are in milliseconds. Each column is calculated independently. The last interval includes material initialization and browser scheduling. At 0 ms added delay P6g opened 21.9 ms later, while at 200 ms it opened 40.7 ms sooner. The earlier Server with Browser slowdown did not reproduce consistently. The traces do not establish a persistent positioning or transport penalty. The full release comparison below uses fresh P6h trials against archived P6e, P6f and P6g trials.

#### Mounted Blazor Select, instrumented repeat

| Host | Revision | Open | Choice text | Trigger focus call | Sends before pointer down on option |
| --- | --- | ---: | ---: | ---: | ---: |
| Server | P6g | 381.4 | 257.1 | 40.9 | 8 in 8 trials |
| Server | P6h | 363.1 | 177.4 | 38.1 | 0 in 8 trials |
| WebAssembly | P6g | 263.6 | 154.2 | 63.4 | No circuit |
| WebAssembly | P6h | 266.8 | 112.5 | 32.7 | No circuit |

In each P6h Server trace the click still sent a commit and the trigger regained focus. The removed traffic happened before the timer started, so its effect on the measured choice interval depends on overlap with pending renders. The WebAssembly traces also show that focus cost alone can fluctuate substantially. The smaller choice times in these runs are encouraging, but the measurements cannot assign the entire change to the hover handler.

#### Interleaved controls at 100 ms added RTT

One Chromium process kept two independent Server demo contexts warm. The runner alternated which context was in front in a balanced order. Each revision completed eight Settings trials at 100 ms added round trip. Each trial started with the Switch and Store name actions to preserve the original focus path.

| Interaction | Revision | Select open | Choice text | Choice binding |
| --- | --- | ---: | ---: | ---: |
| Blazor | P6g | 370.0 | 184.7 | 184.7 |
| Blazor | P6h | 324.3 | 162.4 | 162.5 |
| Browser | P6e | 193.9 | 34.8 | 151.9 |
| Browser | P6g | 193.8 | 40.9 | 152.0 |

Blazor choice time fell 12% in this comparison. The median click-to-focus interval fell from 140.9 to 120.2 ms while the focus call itself stayed close at 41.9 and 40.3 ms. The eight sends before option presses in P6g disappeared in P6h. The pooled opening slowdown against the archived P6g build did not recur in this comparison.

Browser opening medians differed by 0.1 ms, and there were zero sends during these 16 opens. Press to click took 44.1 ms in P6e and 69.1 ms in P6g. Time after focus returned until the first visible option went the other way at 64.5 and 37.0 ms. The earlier difference is consistent with variation in local event and rendering costs. The data cannot identify one cause for the original run. Browser choice feedback was 6.1 ms slower in this control while the binding time was almost identical. Keep the P6g Browser path and avoid dropping focus restoration.

### Release comparison

Timings are medians in milliseconds for **P6e → P6f → P6g → P6h**. Each delay includes five trials per action. All combines the 20 trials per action. The same runner, Chromium 156, .NET 10 Release builds, Linux software graphics and 1100 × 820 viewport were used throughout. Application and Settings ran on each configuration sequentially. P6h changes the mounted Blazor option hover path. The Browser controller, positioning modules and Liquid material code are unchanged from P6g.

| Host | Interaction | RTT | Select open | Choice text | Menu open | Menu Escape | Switch |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Server | Blazor | 0 | 711.1 → 748.7 → 292.1 → 343.3 | 115 → 235.5 → 250.3 → 129.1 | 85.5 → 80.5 → 114.9 → 118.3 | 35.5 → 47.1 → 30 → 64.5 | 87 → 80.1 → 37.1 → 61.6 |
| Server | Blazor | 50 | 848.4 → 360.4 → 338.7 → 440.2 | 128.3 → 171.8 → 196 → 235 | 162.6 → 196.9 → 192.1 → 181 | 79.9 → 77.8 → 85.1 → 79.1 | 97 → 105 → 84.5 → 95.2 |
| Server | Blazor | 100 | 756.9 → 564 → 313 → 422.1 | 157.1 → 216.9 → 254 → 164.7 | 250.1 → 264.9 → 273.5 → 262.4 | 118.3 → 124.1 → 120.9 → 123.4 | 135.1 → 142.8 → 139.6 → 141 |
| Server | Blazor | 200 | 846.8 → 437.1 → 407.9 → 605.5 | 274.1 → 347.4 → 260.2 → 301.5 | 432.4 → 452.8 → 457.5 → 460.7 | 221.4 → 221.1 → 221.6 → 225.6 | 227.5 → 261.1 → 229.8 → 234.5 |
| Server | Blazor | All | 840 → 496.9 → 337.6 → 447.6 | 152.3 → 251.8 → 253.3 → 191.8 | 203.8 → 237.6 → 249.1 → 246.9 | 102.9 → 115.3 → 118.5 → 110 | 112.9 → 122.3 → 116.9 → 124.1 |
| Server | Browser | 0 | 184 → 199.5 → 214 → 196.1 | 29.2 → 41.9 → 45.4 → 43.7 | 56.9 → 58.3 → 46.7 → 68.8 | 23.9 → 27.6 → 30 → 48.7 | 6 → 7.7 → 6.1 → 6.8 |
| Server | Browser | 50 | 293.5 → 209.7 → 264.1 → 248.6 | 35.6 → 40.1 → 48.3 → 41.4 | 64.6 → 60.1 → 62.7 → 87.7 | 34.4 → 30.7 → 33.6 → 60 | 4.2 → 6.6 → 5.8 → 5 |
| Server | Browser | 100 | 181.7 → 192.9 → 229.5 → 193.7 | 45.2 → 47.9 → 42.6 → 38.6 | 63.7 → 90 → 48.8 → 67.9 | 40.1 → 81.2 → 29.2 → 39.9 | 6 → 7.6 → 4.5 → 6.9 |
| Server | Browser | 200 | 171.6 → 264.1 → 203.2 → 217.5 | 46.3 → 47.9 → 58.4 → 63.2 | 42.1 → 67.1 → 80.6 → 47 | 32.1 → 77.9 → 46.6 → 30.9 | 4.5 → 10.7 → 6.4 → 5.1 |
| Server | Browser | All | 182.8 → 230.9 → 222.8 → 201.9 | 39.2 → 44.5 → 48.2 → 44.1 | 59.5 → 65.4 → 54 → 59.9 | 33.4 → 31.2 → 33.5 → 43.8 | 5.5 → 7.3 → 6 → 5.8 |
| WebAssembly | Blazor | 0 | 238.7 → 263.3 → 268 → 232.4 | 132.5 → 105.2 → 158 → 117.3 | 166.1 → 72.9 → 90.7 → 79.5 | 64.5 → 56.6 → 85.8 → 83.8 | 97 → 76.2 → 67.5 → 60.4 |
| WebAssembly | Blazor | 50 | 219.7 → 264.7 → 255 → 207.6 | 99.6 → 79.5 → 85.7 → 105 | 131.1 → 76.7 → 60.4 → 73.1 | 46.3 → 59.3 → 56.6 → 57.3 | 80.2 → 69.9 → 68.4 → 71.4 |
| WebAssembly | Blazor | 100 | 244.5 → 199.4 → 220.3 → 192.2 | 74.3 → 88.6 → 138.1 → 84.4 | 103.4 → 67.4 → 66.4 → 77.4 | 44.3 → 57.4 → 58.4 → 51.4 | 71.9 → 50.2 → 64.6 → 63.1 |
| WebAssembly | Blazor | 200 | 210.2 → 225.3 → 161 → 235.6 | 77 → 93.5 → 119.3 → 67.2 | 232.5 → 66.5 → 66.8 → 83 | 51 → 47.7 → 42.6 → 50.7 | 49.6 → 56.6 → 56 → 59.7 |
| WebAssembly | Blazor | All | 222.5 → 227.1 → 195.7 → 218.9 | 89 → 91.6 → 113.2 → 91.2 | 143.3 → 70.2 → 68.8 → 78.5 | 49.8 → 53.3 → 57.5 → 54.5 | 73.7 → 62.2 → 65.6 → 60.6 |
| WebAssembly | Browser | 0 | 230.3 → 263.4 → 142.1 → 168 | 44.7 → 67.1 → 44.6 → 46.5 | 49.2 → 61.4 → 55.4 → 51.2 | 68.6 → 81.3 → 67.7 → 76 | 40.2 → 70.4 → 36.7 → 39.9 |
| WebAssembly | Browser | 50 | 249.9 → 229.3 → 170.4 → 174.3 | 45.2 → 41 → 44 → 38.2 | 57.2 → 43.3 → 44.7 → 39.8 | 74.6 → 68.8 → 91.1 → 77.1 | 47.4 → 70.2 → 42 → 39.1 |
| WebAssembly | Browser | 100 | 183.4 → 310.7 → 211.9 → 169.8 | 40.7 → 48.4 → 49.7 → 45.8 | 49.4 → 47.1 → 46.3 → 48.8 | 63.9 → 77.7 → 80.4 → 85.7 | 57.8 → 46.5 → 57.7 → 46.7 |
| WebAssembly | Browser | 200 | 208.4 → 265.2 → 201.6 → 161.2 | 35.3 → 55.9 → 36.2 → 34.7 | 47.6 → 45.5 → 51 → 44.6 | 94.1 → 89.2 → 114.5 → 95 | 43.6 → 59.4 → 44.5 → 46.1 |
| WebAssembly | Browser | All | 208.8 → 260.4 → 180.1 → 168.9 | 43.3 → 47.3 → 43.5 → 41.7 | 49.3 → 48.2 → 48.6 → 47.8 | 76.4 → 82.6 → 89.1 → 82.8 | 46.7 → 48.3 → 44.4 → 43 |

### Interpretation and checks

- **Server with Blazor interaction.** Compared with P6g the pooled median choice time fell 24% from 253.3 to 191.8 ms, while the opening time rose 33% from 337.6 to 447.6 ms. Choice feedback was still slower than P6e. At 200 ms added delay the new trigger text took 301.5 ms, up from 260.2 ms in P6g. This workload still requires a round trip for the commit.
- **WebAssembly with Blazor interaction.** Choice feedback improved 19% against P6g to 91.2 ms, close to P6e and P6f. Opening rose 12% from 195.7 to 218.9 ms. There are no remote application calls in this host.
- **Browser interaction.** Server opening still took 19.1 ms longer than archived P6e. WebAssembly was 39.9 ms faster than archived P6e. The P6h run changed on both hosts even with the same Browser controller. Avoid assigning differences across sessions to the hover change. The median Server Browser choice was shown at 44.1 ms and confirmed in the binding at 145.8 ms.
- **Application.** All 80 AppBar Escape trials restored focus. All 384 sampled steps in 16 scroll sweeps kept the native SVG backdrop. The Server sweeps sent zero frames. Median callback intervals per sweep ranged from 50 to 100 ms. This is a software graphics measurement, with no physical iPhone or iPad qualification.

Use the reproduction command above for the full comparison and run the demo regression test against both hosts. The test now checks Home and End, pointer moves, exactly one active row, unchanged binding on hover, keyboard commit and dismissal, reopening, outside click and focus restoration. The isolated pointer fixture also covers touch, pen, disabled options, nested labels, scrolling and disposal in Chromium and WebKit.

All four demo combinations passed in Chromium. Four Server Select popup screenshots in light and dark mode across both interaction modes matched P6g pixel for pixel. Across eight opens, the first observable native filter and its settled state agreed on bounds, clipping, palette, color and SVG definitions after normalizing IDs. These checks cover the tested Select scenarios. Dialog lifecycle timings remain those from P6f.
