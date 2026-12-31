# P6e · Liquid interactions under network latency

Use the [shared demo](glass-demo.md) on both hosts. The [benchmark page](../../demo/NeoUI.Demo.Shared/Pages/Experiments/Studio/BenchmarkStudio.razor) accepts `?preset=liquid&interaction=browser` or `?preset=liquid&interaction=blazor`. This pins the measured controls in Application and Settings. Omitting the interaction parameter preserves the older rendering benchmarks and their mixed component defaults. The rest of the gallery keeps its existing policy.

## Reproduction

Run Release builds of NeoUI.Demo.Server and NeoUI.Demo.Wasm on separate loopback HTTP ports. Serve the WASM publish directory's wwwroot with an index.html fallback for client-side routes. Use the Playwright dependency in tests/browser. Set CHROMIUM to a local Chromium executable if needed.

```sh
NEOUI_SERVER_URL=http://127.0.0.1:4293 NEOUI_WASM_URL=http://127.0.0.1:4292 \
  MATERIAL_RTT=0,50,100,200 MATERIAL_TRIALS=5 \
  node tests/browser/materials-interaction-bench.mjs > interactions.json
```

The [runner](../../tests/browser/materials-interaction-bench.mjs) creates an isolated browser context per configuration. It checks the interactive renderer name, SignalR use and Browser-mode control markers. A loopback TCP relay adds half the selected delay to each direction, including already-open WebSockets. The application first loads, connects and warms up without added delay. An uncached HTTP probe checks each delay level. The Blazor runs use ascending delays and the Browser runs reverse that order.

- **Application** opens the AppBar profile menu, waits for keyboard readiness and dismisses it with Escape. The interval to open ends when a menu item has layout and visible styling in the viewport. Blazor installs its keyboard listener after positioning. The runner records that registration and waits for it before testing Escape. The raw menu.listener field is its signed offset from pointer down. A negative offset means the mounted portal already had a listener from an earlier open. Escape ends when the trigger reports collapsed. The focus check waits for the menu to disappear, another 200 ms plus the configured round trip, then up to one second for the trigger to regain focus.
- **Settings** toggles New orders, fills Store name, opens Email summary and alternates Daily and Weekly. The timer starts in the browser on pointer down, key down or the native input event. It observes the checked attribute, field value, first visible option or selected trigger text. Input timing excludes inserting the text itself. Each bound measurement ends when a .NET render supplies the expected value to a separate hidden marker. A trial fails on timeout, a wrong final value or an unhandled page error.
- **Scrolling** covers the full AppBar range and returns in 24 steps once per configuration and delay. The harness records renderer continuity, animation callback gaps and outbound SignalR frame counts during the sweep. A frame can be a heartbeat. This probe cannot time physical presentation.

These are warm DOM response times. They exclude cold startup, data fetching, persistence to an application API and the end of visual transitions. WebAssembly updates local .NET state without a network request in this workload. The probes still pass through the delayed relay. Do not extrapolate to a form that calls a remote service on each edit. The same Chromium native SVG renderer runs in every cell to isolate hosting and interaction policy. The [P6d checks](glass-application-bench.md#p6d--full-scroll-range) separately cover WebKit regional refraction.

## Results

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

## Follow-up checks

- All 80 timed menus closed. Investigate focus restoration in Blazor mode on both hosts. Add a separate first-open test for Escape while the menu is positioning. A preliminary run missed an early Escape before the keyboard handler was ready.
- Investigate the JSDisconnectedException logged by SelectContentPrimitive during Server cleanup after disconnection. The measured actions all reached their expected state.
- Verify nested dialog exits, focus return, keyboard handling and scroll locks in Browser mode before changing modal defaults. Repeat the gallery checks on physical devices.
