# NeoUI materials experiment

The demo at `/experiments/glass` is an opt-in test bed. The experiment adds no package API, service registration or global theme changes. See the [roadmap](materials-roadmap.md).

## Presets and overrides

| Preset | Base | Directional lighting | Typical use |
| --- | --- | --- | --- |
| Classic | Solid | Off | Conventional controls |
| Sculpted | Solid | On | Composer and floating toolbars |
| Frosted | Frost | Off | Dense lists and small controls |
| Liquid | Glass | Off by default | Floating navigation and controls |

Lighting is an independent CSS layer. The accepted 3D experiment combines an opaque face, directional edge highlights and an offset shadow. Angle, intensity, bevel, depth and offset also apply to frost and transparent glass. Light and dark palettes supply color. Tint and blur are material parameters. Illuminated Frost and tinted or clear glass are combinations of those settings.

Resolve a preset once on the demo root. Use inherited CSS properties for presentation and copy them to portal surfaces outside the root. Keep control instances, values and keyboard focus through a live switch. A local override may change lighting without changing the base material. The renderer owns only decorative layers. Solid and Frost need no optics. For reduced transparency or increased contrast, prefer an opaque face. Preserve visible focus, and disable spring and popup travel for reduced motion.

## Rendering contract

Blazor owns values, navigation, selection, and event callbacks. NeoUI's existing triggers, lists and portals own focus, positioning and dismissal. The browser owns optics and motion. Mount, update and clean up explicitly and release detached nodes if a circuit goes away. Keep frame work local. Consumers need neither React nor npm.

- Standard uses one XY map for a live SVG backdrop on supporting browsers. Advanced splits color channels for dispersion. Auto should favor the cheaper path for dense controls and reserve richer optics for prominent surfaces. Keep the requested quality independent from capability and accessibility fallbacks.
- A marked still image can use a WebGL2 lens. Mark only regions where the picture represents the actual backdrop. The browser SVG path sees live text. A bounded content lens can sample explicit compound content. CSS frost remains the fallback.
- Share frame scheduling, geometry work and picture resources. A screen with static glass should sleep. Wake for input, geometry, scene and visibility changes. Avoid unbounded caches and release resources on the last user.
- Press, hover, sliding selection and trigger-to-popup motion are behavior. They can be tuned independently of material. Portal motion must follow the final positioned rectangle, leave content interactive and release any decorative exit layer promptly.

## Evaluation

Compare equal-sized fixtures at the same pixel ratio. Record presentation gaps, idle animation callbacks, CPU, contexts and uploads separately. A smoothly scrolling document can reuse an old canvas. Recheck reflection alignment on hardware. Compare screenshots against the richer path before setting defaults. Keep the [upstream MIT notice](../demo/NeoUI.Demo.Shared/wwwroot/glass/GLISSE-LICENSE.txt) with adapted Glisse assets.
