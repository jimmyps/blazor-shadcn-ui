# Live material switching

The proposed NeoUI API gives an application one material preference alongside its existing style variant. A theme switch from Nova to Maia can change spacing and shape while a material switch changes how a supported control paints its surface. A plain Button under the app provider should respond to the latter immediately.

## Consumer contract

The proposed default is `Standard`. The built-in theme switcher would expose `Standard`, `Frost`, and `Glass`. A supported component would default to `Inherit`. Resolve an explicit component choice first, then the nearest optional material scope, then the application default. Accessibility preferences determine what can actually be drawn. An application can set a different material around a toolbar or directly on a control. The app-wide workflow needs only the ordinary provider.

In the proposed library integration, `ThemeService` owns the selected default and raises its existing theme-change notification. `AppProvider` cascades the material separately from `StyleVariant`. `ThemeSwitcher` writes to the service. Preserve user preference according to the same startup and persistence rules as the other theme choices. Portal hosts must carry the same resolved material as their triggering subtree.

## Component contract

Each participating component identifies the element that owns its visual surface. For Button this is the face under its label. For a switch it would be the thumb. A navigation group can share a bar surface among its links. The component retains ownership of its DOM identity, events, disabled state, ARIA and focus outline.

Use the existing component class merge for layout, radius and the caller's classes. Define material tokens for tint, frost and rim. When material is active, map the component variant and its hover, pressed or destructive state onto the surface paint and foreground. Give one layer responsibility for the fill so an opaque utility cannot hide the refraction.

| Material | First paint | Interactive behavior |
| --- | --- | --- |
| Standard | Existing component appearance | Ordinary component behavior |
| Frost | CSS blur and tint, with a solid accessibility fallback | Fine-pointer hover brightens the face and rim. Press increases the fill until release, entirely in CSS. |
| Glass | CSS frost | After interactive render, lazy-import the shared static ES module. Mount optics on a decorative, pointer-transparent face and select a supported renderer. Keep CSS frost available if enhancement fails. |

Keep the interactive element mounted across switches. A change away from Glass disposes its face, stops observers and frame work, and releases its renderer handle. If a pending import completes after disposal it must skip mounting. If the mount itself was already in flight, clean up its returned handle. Keep optical measurements and animation browser-local. Consumers should need no script tag, initialization call, React dependency or npm setup.

## Current branch proof

Open **Live material switcher** in Glass Lab, or visit `/experiments/glass/material` in the Server or WebAssembly demo. The three choices set a demo-wide cascading value owned above the router. The button adapter renders the real NeoUI `Button` once and changes its decorative face. The **Cycle material** action calls the same setter from the focused button, so pressing Space repeatedly exercises the entire sequence without moving focus to the switcher. A deliberate click on the switcher follows ordinary browser focus behavior.

**Record visit** keeps the current material while counting native activations. In Glass mode, hover adds a quiet highlight. A primary press lights the contact point and grows the decorative face slightly, with more travel for touch. Space and Enter light the center. Release springs back to the resting size. The button, label and focus outline keep their bounds, and the press controller never invokes .NET or changes the optical maps. Disabled controls skip the feedback. Reduced motion retains light without growth, and reduced transparency or increased contrast uses a solid face.

Interaction references include [Apple’s interactive Liquid Glass](https://developer.apple.com/documentation/swiftui/applying-liquid-glass-to-custom-views) and [Glisse’s press behavior](https://github.com/0kzh/glisse/blob/91ea5e93786588b57c952ba28add1a4192caecc0/src/internal/press.ts).

The demo remembers the choice across client-side route changes during the session. A full reload starts at Standard. The existing Glass Lab optics comparison has its own controls. The API on `ThemeService`, the packaged switcher, local scope and persistence described above are proposals for the library integration. [Roadmap](glass-roadmap.md)

### Optional directional lighting

The POC's **Lighting enabled** control is available under **Glass settings** on `/experiments/glass` and below the button preview on `/experiments/glass/material`. Both pages inherit the same session setting from the demo provider. Lighting starts off. When enabled, CSS adds a directional highlight, bevel shading and a cast shadow to Frost and enhanced Glass. Standard uses its ordinary component appearance. The standalone directional lighting study retains its own enabled starting state.

The floating navigation, lifted selection, artwork and compound inspection lenses, and material buttons reuse the same lighting recipe. The decorative overlay sits on the visual face so native events and focus outlines retain their existing owners. Refraction and the press highlight keep their own layers. Solid accessibility fallbacks suppress the added lighting.

| Setting | Range | Initial value |
| --- | --- | --- |
| Direction | 0–359°, clockwise from above | 315° |
| Light intensity | 0–100% | 70% |
| Bevel size | 0–24 px | 4 px |
| Shadow offset | 0–24 px away from the light | 4 px |
| Shadow depth | 0–16 px, controls softness | 4 px |

Use the demo provider's `SetLighting(LabLighting)` to change the shared settings. Omit the component's `Lighting` parameter to inherit them. Supply a value on a `GlassPill` or `LabMaterialButton` to override them locally.

```razor
<LabMaterialButton Material="LabMaterial.Glass"
                   Lighting="@(new LabLighting(Enabled: true, BevelSize: 2, ShadowOffset: 1))">
    Save
</LabMaterialButton>
```
