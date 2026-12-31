# Live material switching

The feature branch integrates the material provider into **Button, Toggle, BottomNav, non-scrollable single-select ToggleGroup** and the [next three component families](#component-lab-families). Try the unmodified examples at `/components/button`, `/components/toggle`, `/components/bottom-nav` and `/components/toggle-group`. Open **Change theme → Styles & Layout → Material**.

## Consumer contract

Keep existing Razor, bindings and events. Apps using `AppProvider` can select a material through `ThemeSwitcher ShowStyles`, call `await ThemeService.SetMaterialAsync(MaterialPreset.Liquid)`, or use `ThemePreset.Default with { Material = MaterialPreset.Liquid }` as their startup theme. The existing constructor and deconstruction still work. The service restores a valid `neoMaterial` preference from local storage. Without a provider the controls retain Classic behavior.

For the complete theme, use `builder.Services.AddNeoUIComponents(ThemePreset.Liquid)` or `await ThemeService.ApplyPresetAsync(ThemePreset.Liquid)`. The preset inherits Luma’s palette and typography and pairs `StyleVariant.Liquid` with `MaterialPreset.Liquid`. Selecting only the style changes component classes. Selecting only the material keeps the current colors and fonts. When the style is Default, `AppProvider` resolves Liquid styling locally for the Liquid material. An explicit style such as Nova keeps its own density. Changing the material back restores Default styling without writing a style preference.

`LiquidClasses` copies `LumaClasses.All` once for the C# variant registry. Select, menus, submenus and command rows inherit Luma spacing. Liquid gives checkbox and radio rows the same vertical padding as actions while preserving space for the indicator. The variant omits Luma fills, shadows and sizing that would interfere with glass controls. Use the component’s `Class` parameter for a local override. The provider stylesheet and Component Lab continue to share the optical tokens.

`AppProvider` cascades the resolved `MaterialPreset`. An optional `Material` parameter pins a subtree, as in the lab. Place portal hosts inside the intended provider. Detached portals inherit CSS from their physical ancestors. Liquid panels also copy the trigger’s scoped material variables when a trigger can be resolved by ID. Keep overlay hosts outside sticky or transformed containers so a body-level dismissal layer cannot cover the panel.

Classic renders the original native elements and requests no material assets. The other three treatments share a stylesheet. On startup, `theme.js` preloads the stylesheet for a saved non-Classic preference and the browser adapter for Liquid. The WebAssembly Component Lab also preloads its scoped Liquid theme on direct visits. `AppProvider` applies the stylesheet and activates the adapter on first use. The adapter binds the scoped palette for Dialog, AlertDialog, Sheet and Drawer independently of the optical renderer. CSS paints the tint, frost and rim while refraction loads. A selection bar loads its motion and label overlay on demand. The browser registers the decorative face once and upgrades instances as they approach the viewport. Disconnecting cancels work, destroys the binding and drops observers. No script tag, consumer npm install, React runtime or per-frame Blazor call is required. Arbitrary HTML can refract on the native SVG path. WebGL needs a sampleable source such as a local `img[data-glass-backdrop="local"]` in the same scene. CSS supplies the fallback.

### Local pictures behind panels

A local image marks the bottom of a scene. In the Choices lab the visible backdrop also includes the rounded panel between the illustration and the controls. Native SVG filters the browser backdrop directly. For WebGL, NeoUI supplies up to four intervening ancestor fills in paint order and approximates their CSS blur using the existing texture mip levels. The panel and lens have independent tints. Changes to panel paint update draw parameters without uploading another picture. A portaled menu uses the trigger’s ancestry and its own screen coordinates.

This path supports solid sRGB fills with a uniform radius and optional blur. It falls back to browser frost for detected gradients, unsupported filters or excess layers. It does not capture arbitrary DOM text, overlapping siblings or every CSS stacking effect. The regression check in `materials-families.spec.mjs` samples the glass before its own tint and checks that an opaque parent hides the artwork.

## Component Lab families

The [lab views](glass.md#component-lab) exercise the normal controls under the same provider. The raw camera, trip and Notes studies explicitly request Classic for the parts they paint themselves. This keeps each control on one rendering path.

- **Switch, Slider and RangeSlider.** Blazor renders the resting track, thumb and initial values inside `neo-field-face`. The motion module reuses those nodes, so a delayed download leaves control sizes and positions unchanged. The switch, native range input and both range handles retain their original bindings, steps and accessibility. The moving lens filters the local track using the same packed displacement map and motion code as the camera study. It needs no WebGL context. Only the active horizontal range handle uses the filter. A vertical pair uses lift without refraction. Reduced motion and reduced transparency suppress the dynamic lens.
- **Tabs and choices.** Horizontal Tabs use the existing selection overlay, tracking `aria-selected`. Vertical tabs retain the standard presentation. ButtonGroup uses one surface, with independent button press feedback. RadioGroupItem and Checkbox keep their checked, mixed and disabled semantics. The extra decoration is inert.
- **Floating panels.** Select, Popover, DropdownMenu, ContextMenu and their menu branches retain the existing portal controllers. A force-mounted Liquid panel observes its open state and binds a surface on demand. The trigger's scope supplies palette and material tokens where its ID is available. Opening animates the face and fades content on one timeline. All floating Liquid panels fade in place on close, including Popover, Combobox, MultiSelect, DatePicker, Select and nested menus. Their portals stop taking input immediately and release the glass after the fade. Matched-width panels retain their trigger width through dismissal, even when a selection rerenders the wrapper. Select starts its opacity and visibility transitions together on the next frame so that updating the selected value leaves the fade duration intact. The mobile Select drawer continues to use Drawer. Custom AsChild triggers keep their own presentation.

Set `--neo-liquid-switch-on`, `--neo-liquid-switch-off` and `--neo-liquid-slider-fill` for track colors. The lab exports the other field, choice and panel tokens under **Theme CSS**. In particular, `--neo-liquid-panel-open` and `--neo-liquid-panel-close` are independent durations. Use `0ms` to disable either animation. New settings can inherit the base light values or override them locally in dark mode.

### Application bars

In [Application](/experiments/neoui?demo=application), scroll the store or press Play. Pause over an image boundary and switch treatments or palettes to compare the same crop. Select the store title to return to the top. Each treatment has its own settings, dark overrides, reset and CSS export.

| Treatment | Height | Tint, light / dark | Frost | Rim | Zoom |
| --- | --- | --- | --- | --- | --- |
| Standard | 60px | Opaque theme background | — | — | — |
| Liquid | 60px | 55% / 65% | 9px | 8px | 100% |
| Floating | 56px | 40% / 58% | 6px | 14px | 110% |

```razor
<AppProvider Material="MaterialPreset.Liquid">
    <AppBar Title="Northlight" Treatment="AppBarTreatment.Floating" />
</AppProvider>
```

A Liquid provider defaults to Liquid. The playground starts on Floating to demonstrate the 12px inset and 28px radius. Other providers retain the existing AppBar. `Transparent` suppresses the surface. `OnBack` takes precedence over `StartContent`. The caller controls sticky positioning and the scroll container.

Standard exposes the fill, accent mix and bottom border width. Set `ShowBorder="false"` to omit the divider. Both glass treatments share one decorative face behind the slots, with an adaptive crystal rim and directional lighting off. Scope exported variables to the header to keep action buttons, menus and dialogs independent.

```css
:root [data-neo-appbar=Floating] { --neo-appbar-tint: 45%; }
:root.dark [data-neo-appbar=Floating] { --neo-appbar-tint: 60%; }
```

Native SVG follows the browser backdrop. For WebGL 2, place the sticky header and local pictures in the same scroll container and mark each source with `data-glass-backdrop="local"`. The renderer reuses the picture texture as the crop moves. Over ordinary page content without a registered picture it uses CSS frost. Shallow AppBars allow up to 1920 CSS pixels of width within the existing 180,000 pixel area limit. Reduced transparency, increased contrast and forced colors use a solid surface.

**Regional capture (experimental)** starts enabled under Navigation in [Application](/experiments/neoui?demo=application) and [Pill & toolbar](/experiments/neoui?demo=bars). Auto keeps native SVG backdrop displacement where available. When Auto uses WebGL 2, the horizontal bars use the registered store scene over text and artwork. On a native SVG browser, choose WebGL 2 under Refraction to try it explicitly. Clear the checkbox to compare picture-only WebGL at the same position. CSS only and accessibility settings still take priority. The Sidebar retains its usual path.

The Lab supplies a [bounded store scene](glass-application-bench.md#p6d--full-scroll-range) for the overview, print list, later captions and space below the final print. Scroll past **Top prints** to the bottom and back. The bars use the original picture texture over artwork and share cached sections when crossing text. The adapter keeps at most two sections within a 4.5 million pixel budget. Unsupported regions and oversized captures keep their fallback. The option is local to the Lab and excluded from theme CSS exports.

Run `node --test tests/browser/materials-appbar.spec.mjs` with `NEOUI_DEMO_URL` set to the running demo. Set `NEOUI_WEBKIT=1` to repeat in WebKit.

### Sidebars

Under a Liquid provider, `Sidebar` defaults to `SidebarTreatment.Liquid`. Choose the layout with `SidebarProvider.Variant` and the surface with `Sidebar.Treatment`. Other material providers keep their existing Sidebar styles.

```razor
<SidebarProvider Variant="SidebarVariant.Inset">
    <Sidebar Treatment="SidebarTreatment.Floating" aria-label="Store">
        <SidebarContent>
            <SidebarMenuButton Href="/orders">Orders</SidebarMenuButton>
        </SidebarContent>
    </Sidebar>
    <SidebarInset>
        <SidebarTrigger />
    </SidebarInset>
</SidebarProvider>
```

| Treatment | Light tint | Dark tint | Appearance |
| --- | --- | --- | --- |
| Standard | Opaque | Opaque | Fill, accent mix and divider, no lens |
| Liquid | 72% | 78% | Edge to edge with 10px frost |
| Floating | 62% | 70% | 12px inset, 24px corners, 14px rim and 9px frost |

In [Application](/experiments/neoui?demo=application), choose **Navigation → Sidebar**. Each treatment remembers its own width, icon rail width, item radius and selection tint. The glass treatments also expose rim, refraction, renderer and lighting settings. Reset and CSS export target the selected surface. The playground starts with Floating on both surfaces and limits the expanded sidebar to 36% of the preview width on narrow screens.

```css
:root [data-neo-sidebar=Floating] { --neo-sidebar-width: 220px; --neo-sidebar-tint: 55%; }
:root.dark [data-neo-sidebar=Floating] { --neo-sidebar-tint: 72%; }
```

The navigation button switches between expanded and compact navigation on desktop. On mobile it opens the existing Sheet. The Blazor sheet uses its own lens for the sidebar so blur is applied once. WebGL 2 refracts registered artwork where it overlaps the sidebar and uses live frost over the remaining content. Tall rails can reach 1200 CSS pixels within the shared 180,000 pixel limit. Oversized surfaces fall back to CSS frost.

### Search and static bars

In [Application](/experiments/neoui?demo=application), select **Search**. Put a `SearchBar` in the `SearchContent` slot to reuse the AppBar face. Render it outside the slot for its own floating lens. Both support `@bind-Value`, optional `Open` / `OpenChanged`, and an optional `OnVoice` callback. The application owns recording permissions, filtering and whether to retain the query.

```razor
<AppBar Title="Prints" Treatment="AppBarTreatment.Floating">
    <SearchContent>
        <SearchBar @bind-Value="query" Placeholder="Find prints" />
    </SearchContent>
</AppBar>
```

The integrated search reserves room for one trailing action by default. Set `--neo-search-trailing` on the header when using a wider action group. The two motion tokens are `--neo-appbar-search-open` and `--neo-appbar-search-close`. Reduced motion skips the transition.

[Pill & toolbar](/experiments/neoui?demo=bars) uses the built-in `SidebarPillNav`. Set `CollapsedMode="SidebarCollapsedMode.Pill"` on SidebarProvider. Place each SplitButton inside a `SidebarPillNavItem AsChild` and put search and account actions in `TrailingContent`. The pill uses Floating AppBar tokens on `[data-sidebar=pill-nav]` and a single 14px lens. The example opens Spotlight with commands scoped to the store.

Add `<SelectionIndicator Hover HoverTarget="[role^=menuitem]" />` after the items in a dropdown. For Select, use `Selector="[data-state=checked]"` and `HoverTarget="[role=option]"`. This keeps the moving highlight independent from the checkmark. Controls with their own Liquid selection face continue to own their highlight.

### Toolbars

In [Pill & toolbar](/experiments/neoui?demo=bars), choose **Toolbar** to compare Single, Grouped and Split layouts with icons, text, or both. Mixed shows labels on selected actions. Choose Prints to see the back action. On a narrow screen leave room for longer labels or let the groups wrap.

`Toolbar` groups independently tabbable actions under a required accessible label. Put a `Button` with `Variant="ButtonVariant.Ghost"` directly inside the toolbar to share its glass and retain individual press feedback. Use `Size="ButtonSize.Icon"` and `AriaLabel` on icon-only actions. Labeled buttons size to their contents. Each floating group casts one shadow and draws one lens.

```razor
<div class="flex items-end justify-between">
    <Toolbar Label="Navigation">
        <Button Variant="ButtonVariant.Ghost" Size="ButtonSize.Icon" AriaLabel="Back" OnClick="GoBack">
            <LucideIcon Name="chevron-left" Size="20" />
        </Button>
    </Toolbar>
    <Toolbar Label="Document actions">
        <Button Variant="ButtonVariant.Ghost" Size="ButtonSize.Icon" AriaLabel="Refresh" OnClick="Refresh">
            <LucideIcon Name="refresh-cw" Size="20" />
        </Button>
        <Button Variant="ButtonVariant.Ghost" OnClick="Share">
            <LucideIcon Name="share" Size="18" /> Share
        </Button>
    </Toolbar>
</div>
```

Position each toolbar through its parent. The floating toolbar shares the AppBar optics. Scope the following settings to `[data-neo-toolbar][data-neo-appbar=Floating]` to adjust it independently of the header and navigation pill.

| Toolbar setting | CSS variable | Default |
| --- | --- | --- |
| Bar height | `--neo-appbar-height` | 44px |
| Corner radius | `--neo-appbar-radius` | 22px |
| Action spacing | `--neo-appbar-item-gap` | 4px |
| Group side padding | `--neo-appbar-group-padding` | 5px per side |
| Highlight inset | `--neo-appbar-highlight-inset` | 2px on all sides |

Two or more direct buttons receive group padding. Three icon buttons form a 150 × 44px pill with centers 48px apart. A single icon stays circular at 44 × 44px. The inset leaves equal space above and below the hover and press highlight while keeping the entire button tappable. Toolbar actions and pill split buttons fade an 8% foreground tint in and out over 150ms on hover. They share the surrounding bar’s lens and retain the Button press highlight. Reduced motion skips the tint transition.

### Compact overlays and compound inputs

[Compact overlays](/experiments/neoui?demo=compact) exposes the `--neo-liquid-tooltip-`, `--neo-liquid-hovercard-` and `--neo-liquid-toast-` prefixes. Each accepts `tint`, `frost`, `radius` and `rim-width`. Place variables on the trigger scope for portaled hints and on the toast host for notifications. Popup positioning, trigger delays and dismissal stay with the interaction primitives.

[Form controls](/experiments/neoui?demo=forms) uses the popover trigger and panel for Combobox, MultiSelect and DatePicker. The embedded date grid is transparent. Standalone Calendar uses Card optics. InputGroup and TagInput share one anchored editor face per group. DateInput and TimeInput use the same face when their picker button is enabled. An editable field keeps its normal focus preset until its popup opens. While expanded, the face takes the same shallow inset as an open picker. Closing restores the preset if focus remains. Try typing “sun” in Tags, then press Escape.

In light mode, **Form controls → Fields → Embedded badges** adjusts the foreground mix and inner border opacity separately for TagInput and MultiSelect. Both use the theme foreground over the glass already painted by the field. Shared defaults are `--neo-liquid-badge-ink` (8%) and `--neo-liquid-badge-border` (6%). Override them locally with `--neo-liquid-tag-badge-ink`, `--neo-liquid-tag-badge-border`, `--neo-liquid-multiselect-badge-ink` and `--neo-liquid-multiselect-badge-border`. Dark mode, outlined tags, custom tag templates and standalone badges retain their own styles.

### Data tables and advanced editors

In [Data table](/experiments/neoui?demo=table), one Card supplies the glass behind the print orders. DataTable provides the search field, Columns popover, sorting and pagination. On narrow screens, open **View settings** to sort. **Compact rows** toggles DataTable’s `Dense` parameter. Try 100 rows per page and scroll the list. The toolbar and pager stay outside the scrolling rows.

DataTable and DataGrid share `--neo-grid-background`, `--neo-grid-header`, `--neo-grid-border`, `--neo-grid-hover` and `--neo-grid-selection`. Ordinary rows and cells use CSS fills without additional lenses. The DataTable sample runs without loading AG Grid.

In [Advanced editors](/experiments/neoui?demo=writing), choose **Controls** to adjust the shared field treatment and focus settings. CurrencyInput, NumericInput, RichTextEditor and MarkdownEditor each use one editor face. Built-in formatting actions share the editor background. The Lab loads Quill on demand. Applications still provide the usual Quill script.

### Floating panels

The [Overlays sample](/experiments/neoui?demo=overlays) compares two Liquid popup profiles. Compact keeps the current panel defaults. Container uses the [Liquid Card](#liquid-card) bezel and frost. Both use 80% tint in light and dark modes, 100% zoom and 240ms open / 180ms close timing. Switching treatments keeps the Card, trigger settings and location unchanged. **Reset** and **Use light settings** affect the selected layer and treatment. **Theme CSS** exports the selected profile, with trigger overrides scoped to the Card when shown.

| Popup | Radius | Frost | Rim | Light / dark tint | Lighting |
| --- | ---: | ---: | ---: | ---: | --- |
| Compact | 19px | 4px | 10px | 80% / 80% | Off |
| Container | 28px | 9px | 12px | 80% / 80% | Light only |

Use `--neo-liquid-panel-*` on the trigger's scope to override the floating surface. For example, `--neo-liquid-panel-frost: 9px` and `--neo-liquid-panel-bend: 170%` affect the popup and its menu branches. Unset optical overrides continue to inherit ordinary Liquid settings, with the existing panel-specific defaults for tint, rim width and zoom. Controls inside a popover retain their own Liquid tokens. The popup uses one decorative face. No extra Card wrapper is needed around menu items.

WebGL reconstructs the rounded Card fill and the edge of an overlapping parent menu above registered local artwork. When a popup or dialog crosses an image edge, the shader bends the boundary with the lens and blends it into the live browser frost. It uses the surrounding solid page color when available. If a submenu extends over the parent's labels, it falls back to browser frost. This approximation cannot sample arbitrary DOM content as pixels. Native SVG uses the browser backdrop directly.

### Dialogs and alerts

Under a Liquid `AppProvider`, existing `DialogContent` (Default and Form) and `AlertDialogContent` use one inert Card surface. The provider's material cascades across the portal to the buttons and fields. A hidden marker at the content declaration supplies the theme and palette even after the menu closes. Place `DialogHost` under the provider whose theme should apply to service alerts. No trigger needs to be present for the service case.

| Component Lab layer | Theme variables | Behavior |
| --- | --- | --- |
| Dialog | `--neo-liquid-dialog-*` | Uses Card optics with 70% tint in both modes. Set `radius`, `tint`, `frost`, `renderer`, rim, lighting and refraction independently. |
| AlertDialog | `--neo-liquid-alert-*` | Inherits the dialog values unless overridden. The Lab exports a complete profile for independent comparison. |
| Controls | `--neo-liquid-dialog-control-*` | Both modal interiors use Full Liquid in light mode and Subtle glass with brighter neutral fills in dark mode. This layer also controls field focus and press behavior. |
| Backdrop | `--neo-liquid-dialog-scrim` and `--neo-liquid-dialog-blur` | Sets the black overlay opacity and blur. The Lab starts at 28% light, 40% dark and 2px blur. |

In **Dialogs → Controls → Surface**, dark mode uses a 22% rim and keeps the 36% tint, 2px frost and 4px rim width. `--neo-liquid-dialog-control-button-white` mixes 32% white into the neutral button color before tinting. Primary and destructive actions keep their semantic colors. `--neo-liquid-dialog-control-editor-white` mixes 18% white into the resting field color. Ordinary dark Cards retain their 16% rim and original fills.

Under **Focus style**, `--neo-liquid-dialog-control-editor-focus-white` sets the white mix for the focus layer independently (8% in dark mode). Try 0% for the base color. **Surface tint** sets the opacity of that layer (50% by default). All three white mixes start at 0% in light mode.

Dialog and AlertDialog use NeoUI’s fade and zoom with cubic-out easing. The panel starts at 75% for Dialog and 90% for AlertDialog. Both exit to 95%. The panel takes 300ms each way and the backdrop fades over 200ms. **Dialog motion** sets `open`, `close` and `scale` independently for each Liquid profile. The closed panel is inert until the portal finishes its exit. If a parent and nested alert close together, both panels and both backdrops start their exits together. Focus returns to the outer launcher. Dismissing just the alert returns focus to its trigger inside the dialog. Keep the dialog mounted and bind `Open` to allow dismissal to animate. Reduced motion skips both animations. Forced colors, reduced transparency and increased contrast use solid surfaces.

Centered Liquid dialogs fit the lens to the final layout dimensions before the zoom. During the fade the panel filters the page directly, since its opacity isolates descendant filters. After entry the same filter moves to the decorative face so embedded controls can sample the glass. The portal and its animation timing are unchanged.

Native SVG samples the browser backdrop. WebGL uses registered artwork, modeled Card fills and the dimmer. Declare the dialog inside the local artwork scope, even when the trigger is a menu item that disappears on selection. The dialog’s frost softens both Card and artwork edges before refraction. The area beyond the artwork uses the same frost and saturation settings through CSS. It cannot capture arbitrary DOM text. A nested alert over a live form and an oversized surface use CSS frost on the picture path. The existing surface limits are 800px wide, 640px tall and 180,000 CSS square pixels.

### Sheet and Drawer

The [Sheet & Drawer lab](/experiments/neoui?demo=sheets) opens the same album editor from any edge. Choose **Sheet** or **Drawer**, then **Surface**, **Controls** or **Backdrop**. Each panel has its own light settings, sparse dark overrides, reset and theme export. The Lab starts with a compact Sheet so the refraction stays within the renderer limits. Uncheck **Compact preview** for the full size. Size, edge and initial snap are sample choices.

Existing `SheetContent` and `DrawerContent` use the Liquid provider and a container portal. The portal keeps the dimmer and panel outside the launcher's clipping and stacking context. One inert face stays behind the scrollable content. The scrolling body positions each editor’s glass so it moves with the native input. The declaration site supplies the palette and theme. The regular Dialog tokens provide defaults. A matching Sheet or Drawer token overrides that value for just that panel.

| Layer | Sheet | Drawer |
| --- | --- | --- |
| Surface | `--neo-liquid-sheet-*` | `--neo-liquid-drawer-*` |
| Controls | `--neo-liquid-sheet-control-*` | `--neo-liquid-drawer-control-*` |
| Backdrop | `--neo-liquid-sheet-scrim`, `--neo-liquid-sheet-blur` | `--neo-liquid-drawer-scrim`, `--neo-liquid-drawer-blur` |

Both surfaces start with 70% tint in light and dark modes, 9px frost and a 28px radius. The dark profile keeps lighting off, with 32% white mix for neutral buttons, 18% for fields and 8% for the focus layer. Set `inset` to change the 10px gap from the viewport and `open` to change the 280ms slide. Bottom drawers also support `snap` (300ms), `handle-width` (42px) and `handle-height` (5px). Reduced motion disables the slide and snap animations.

During the opening slide, native SVG moves with the panel. WebGL updates the picture crop and the fading dimmer on each animation frame from the first overlap with registered artwork. It reuses the picture texture and stops tracking at rest. Areas outside the artwork keep live CSS frost, as do panels above the existing size limits.

To benchmark the compact Sheet, run `node tests/browser/materials-entry-bench.mjs` with `NEOUI_DEMO_URL` pointing at the Component Lab. Set `MATERIAL_CASE=drawer` for a bottom Drawer at 65% height in a 390 × 720 viewport. Set `NEOUI_BASE_URL` to compare a second build in alternating order. Each page warms up once. The benchmark forces WebGL 2 and reports elapsed time from mounting the face to first refraction and to the later of animation completion and the last canvas draw. Two quiet frames confirm the draw count has stabilized. These browser timings do not measure physical display latency.

Configure bottom snap fractions through the existing `SnapPoints` and `SnapIndex` parameters. The handle captures one pointer. Cancellation restores the last committed height, and release commits the nearest snap using the final pointer position. Dragging and settling use live CSS frost to avoid regenerating the displacement map at every height. The face refits once at rest, within the same size limits as Dialog. The scroll area and draft survive the resize. The visual viewport determines available height when an on-screen keyboard appears.

### Shared geometry

Classic omits the material hooks. Sculpted, Frosted and Liquid share the following material defaults. The five sizing variables in the table have historical Liquid names. Setting one on an ancestor also affects the matching Sculpted and Frosted controls in that scope.

| Control | Shared defaults |
|---|---|
| BottomNav, single non-scrollable ToggleGroup and horizontal Tabs | Pill corners, 5px padding, no gap, 40px minimum item height. Horizontal tab triggers use 40px height. |
| Fixed BottomNav | 12px side and bottom insets plus the bottom safe area, 640px maximum width, centered. |
| ButtonGroup | 16px outer radius from `--neo-liquid-group-radius`. The 4px inset on pressed choices is Liquid-only. |
| RadioGroupItem and Checkbox | 22px square from `--neo-liquid-choice-size`. Checkbox uses a 7px radius from `--neo-liquid-check-radius`. |
| Liquid Select, Combobox, MultiSelect and picker triggers | At rest, use the same glass and radius as text fields (`--neo-liquid-editor-radius`, 14px). Set `--neo-liquid-trigger-radius` to override the corners. An open popup uses the recessed state. |
| DropdownMenu and ordinary Popover triggers | Pill corners from `--neo-liquid-trigger-radius` (999px). Custom AsChild triggers retain their styling. |
| Floating panels, including context menus and submenus | 19px radius from `--neo-liquid-panel-radius`. Only Liquid derives the highlight radius from the panel inset. |
| Keyboard focus | 2px outline with 3px offset on material buttons, −3px on bar items and 4px on switch and slider controls. |

### Liquid press styles

In the Overlays lab at `/experiments/neoui?demo=overlays`, open **Press & stretch → Press style**. Hold the location selector, then release it to open the menu. The same setting appears in Button & Toggle and Choices. Theme CSS exports the choice and any dark override.

Set `--neo-liquid-press-style` on the theme, a subtree or an individual control. The default `auto` uses `recessed` for Select, Combobox, MultiSelect, DatePicker, DateRangePicker, TimePicker and ColorPicker. Other Liquid buttons retain `elastic` feedback, including menu and general popover actions. Elastic uses the pointer profile and stretch settings. Recessed uses an inset shadow, a lower reflection and slight compression. The open trigger keeps a shallower inset until dismissal. Select shows one outline on keyboard focus in either style.

The **Press & stretch** sliders preserve the original recessed appearance at their defaults. With Auto selected, use **Overlays → Triggers** or **Form controls → Fields** to tune picker feedback. Choose Recessed to tune any supported button.

| Setting | CSS variable | Default | Range and effect |
|---|---|---|---|
| Recessed depth | `--neo-liquid-press-depth` | `4px` | 0–10px. Controls the inset spread and downward travel of the face and label. |
| Recessed shadow intensity | `--neo-liquid-press-shadow-intensity` | `1` | 0–200% in the lab. Scales the inner shade independently of the lighting shadow. |
| Compression ratio | `--neo-liquid-press-compression` | `4%` | 0–12% height reduction in 0.5% steps. Width contracts by 45% of that amount. |

Liquid Select and menu highlights use the panel radius minus the inner padding, with a minimum of zero. For a 19px panel and 4px inset, each item has a 15px radius.

Both styles use the existing contact tracking, highlight and hold settings. The recessed face uses CSS transitions and leaves the popup anchor fixed. Reduced motion removes the compression and transitions. No additional component parameters or scripts are required.

## Theme definitions and scoped defaults

### Building and maintaining material styles

Run `npm run build:css` in `src/NeoUI.Blazor` to compile both stylesheets with Tailwind v4, or `npm run watch:css` during development. Commit both generated outputs when they change. AppProvider links `glass/material.css` independently for non-Classic presets. The material entry point omits Preflight and utility generation so it can coexist with either NeoUI’s `components.css` or an application’s own Tailwind build.

Keep semantic theme colors in the existing theme. Edit [material-variables.css](../../src/NeoUI.Blazor/wwwroot/css/material-variables.css) for the low-specificity base, dark and embedded defaults. Liquid uses its own `--neo-liquid-*` namespace alongside Sculpted and Frosted. [material-input.css](../../src/NeoUI.Blazor/wwwroot/css/material-input.css) imports these variables and defines the surface rules and face-specific fallbacks.

The demo build runs [material-defaults.mjs](../../demo/NeoUI.Demo.Shared/material-defaults.mjs) to generate typed C# tokens in `obj`. The generator reads the unminified sources for CSS blocks marked `@defaults` and the numeric fallbacks of face-specific `var()` expressions. Keep the markers when reorganizing the stylesheet. It understands scalar values, shared lighting aliases and the initial Auto option. New computed expressions or units need a corresponding conversion and test. The Lab needs no additional runtime fetch or CSS parsing.

[StudioSettings.cs](../../demo/NeoUI.Demo.Shared/Pages/Experiments/Studio/StudioSettings.cs) owns the labels, field ranges, display units, sample-only treatments and per-session edits. Each control group starts with the generated values. The Full Liquid and Subtle comparisons retain their independent edits. Dialog, Sheet and Drawer use the Card optics with their own overrides. To verify a change, rebuild the demo and compare **Theme CSS** before and after Reset in both palettes. Include Light inside a dark document. Liquid Outline buttons preserve their border space while the glass supplies the contour. Keyboard focus and accessibility borders remain independent.

Use [the demo theme](../../demo/NeoUI.Demo.Shared/wwwroot/styles/theme.css) as a working example. Write base values once. A sparse dark rule overrides only the properties it defines. Omit blank fields when generating a stylesheet. In a live editor use `style.removeProperty(name)` or `style.setProperty(name, '')` to clear a value. A literal whitespace-only CSS declaration can mask an inherited value.

```css
:root {
    --neo-liquid-lighting: 0;
    --neo-liquid-light-intensity: 0.7;
    --neo-liquid-light-bevel: 3px;
    --neo-liquid-shadow-intensity: 0.53;
    --neo-liquid-tint: 35%;
    --neo-liquid-tint-contrast: 90%;
    --neo-liquid-accent-tint: 70%;
    --neo-liquid-frost: 4px;
    --neo-liquid-rim-taper: 1;
    --neo-liquid-rim-reach: 90deg;
    --neo-liquid-rim-bottom-reduction: 20%;
    --neo-liquid-adaptive-rim: 1;
    --neo-liquid-rim-chroma: 100%;
    --neo-liquid-rim-white: 0.32;
    --neo-liquid-rim-width: 10px;
    --neo-liquid-bend: 200%;
    --neo-liquid-zoom: 150%;
    --neo-liquid-nav-rim-width: 14px;
    --neo-liquid-nav-zoom: 110%;
    --neo-liquid-panel-rim-width: 10px;
    --neo-liquid-panel-zoom: 100%;
    --neo-liquid-panel-tint: 80%;
    --neo-liquid-dialog-tint: 70%;
    --neo-liquid-card-rim-width: 12px;
    --neo-liquid-rim: 35%;
    --neo-liquid-rim-light: 1.4;
    --neo-liquid-edge-contrast: 1;
    --neo-liquid-press-touch-grow: 15;
    --neo-liquid-press-intensity: 40%;
    --neo-liquid-adaptive-contrast: 0;
    --neo-liquid-contrast-tint: 52%;
    --neo-liquid-contrast-highlight: 100%;
    --neo-frosted-frost: 14px;
}
:root.dark {
    --neo-liquid-lighting: 0;
    --neo-liquid-edge-contrast: 1;
    --neo-liquid-light-intensity: 0.5;
    --neo-liquid-tint: 58%;
    --neo-liquid-rim: 32%;
    --neo-liquid-press-intensity: 30%;
    --neo-liquid-contrast-tint: 80%;
    --neo-liquid-contrast-highlight: 16%;
    --neo-frosted-tint: 82%;
}
.toolbar {
    --neo-liquid-rim-width: 6px;
    --neo-liquid-press-touch-grow: 5;
    --neo-liquid-press-stretch: 0;
}
```

Both controls in the toolbar use the same quieter motion and 6 px rim in either palette. Motion is sampled at the start of a press. The optical adapter listens for inherited class, inline style and palette changes. Use percentages and px literals for optical inputs read by JavaScript.

### Choosing a Liquid bezel

Liquid controls start with directional lighting off in both palettes. The Liquid Card uses lighting in light mode only. Start on a detailed backdrop to judge refraction, then try white and ink to judge the edge on a uniform surface. The bright lip grows with the width of the curved band, within limits for small controls and large panels. BottomNav and Liquid Card also have a soft contact shadow. These cues remain when the optional lamp is off. A flat color has no detail to bend.

**Taper highlights** is on by default. The same reflection follows a circle, a capsule or the four corners of a rectangular panel. A thin contour remains at the sides. **Highlight reach** sets the angular extent from the top and bottom of each corner (20°–90°, initially 90° for standard controls). Smaller angles shorten the arcs. Rim strength and Rim light scale the reflection, which is softer on dark surfaces. Turning off taper restores the previous continuous rim. Turning off Crystal rim removes the reflection while retaining the selected lens width.

**Bottom rim reduction** dims only the lower reflection, including both rounded corners. It defaults to 20%, so the bottom receives 80% of the top highlight. Set it to 0% for matching reflections. The maximum reduction of 75% leaves a quarter of the top intensity. This relative minimum still lets Rim light, Rim strength or Crystal rim turn off the reflection completely. The adjustment leaves the contour, shading and refraction unchanged.

Find these controls under **Surface** in the Component Lab, or **Track & thumb** for Sliders & switch. Card and Notification surfaces use `--neo-liquid-card-rim-taper`, `--neo-liquid-card-rim-reach` and `--neo-liquid-card-rim-bottom-reduction`. The Full Liquid and Subtle glass treatments inside a card use the regular control tokens. Dark overrides inherit the light values until edited. The two flat treatments omit the rim controls.

With the adaptive rim disabled, CSS paints the reflection using an elliptical mask and angular falloff at each corner. The radius comes from the existing renderer fit. No extra image sampling, rendering loop, or consumer markup is required. The effect is also available with CSS frost. See the [renderer comparison](glass-refraction.md#tapered-crystal-rim).

#### Tint on pale backgrounds

**Tint** sets the opacity of the surface color. Moving a sample across a uniform area returns the same color, so increasing lens bend alone has no visible effect there. **Pale backdrop contrast** deepens bright refracted colors before applying the light tint. The highlight uses the original sample.

In **Floating controls**, pause over the ivory section of Poster. Leave Tint at 35% and compare 0% (original tint) with 90% (default). On a boundary, the adjustment follows each pixel, so darker areas stay unchanged. This setting is independent of Adaptive rim and Adaptive contrast.

Use `--neo-liquid-tint-contrast` on controls and `--neo-liquid-card-tint-contrast` on cards and notifications. The adjustment applies to pale translucent fills in light mode with native SVG or a fully covered WebGL 2 lens. Dark mode, clear and opaque fills, and CSS frost retain their original tint.

#### Comparing the adaptive rim

**Adaptive rim** is on by default. In **Component Lab → Surface**, turn it off over Quiet coast or Afterglow to compare the original white reflection. Keep **Crystal rim** and **Taper highlights** on and give the lens a positive width. **Boost edge contrast**, **Adaptive contrast** and **Lighting** are independent.

- **Refracted color** scales the sampled color in the highlight from 0% to 200%. Start at 100%.
- **White highlight** reserves a share of the glint for white. Start at 32%. At 100% NeoUI uses the original reflection and skips the adaptive pass.

Try 10 px width, 30% strength and 160% rim light for the reference look. Edit Dark to override any value independently. Cards and notifications use the separate `--neo-liquid-card-adaptive-rim`, `--neo-liquid-card-rim-chroma` and `--neo-liquid-card-rim-white` tokens.

Native SVG uses the displaced backdrop. WebGL 2 needs a registered picture covering the face. CSS frost, partial artwork, artwork-only SVG fallback and the separate track and selection thumb lenses keep their existing reflections.

The **Optics grid** backdrop in the Component Lab makes the difference visible. Set Frost and Tint to zero to inspect the grid, then restore both to judge legibility. At 100% zoom the lines should stay registered through the center. Look for bending around the perimeter. Compare **Surface** and **Refraction** with **Lifted glass** while dragging. Changing zoom affects the backdrop. Glass scale changes geometry and content scale changes the label.

Standard controls and the Full Liquid treatment use 200% bend, 55% depth and 140% rim light. Cards, notifications and Subtle glass retain their own profiles. Each token in the table takes the `--neo-liquid-` prefix.

| Surface | Width | Zoom |
| --- | --- | --- |
| BottomNav in Nav & segments | `nav-rim-width` 14px | `nav-zoom` 110% |
| Standard controls, including segmented bars and popup triggers | `rim-width` 10px | `zoom` 150% |
| Floating panels, including nested menus | `panel-rim-width` 10px | `panel-zoom` 100% |
| Liquid Card in Containers | `card-rim-width` 12px | `card-zoom` 100% |
| Notifications example, scoped to `.neo-notification` | `card-rim-width` 16px | `card-zoom` 100% |
| Moving selections and optional elastic presses | `lift-rim-width` 10px | `lift-zoom` 122% |
| Raised Switch, Slider and RangeSlider thumbs | `thumb-rim-width` 8px | `thumb-zoom` 120% |

Selections use the lifted profile automatically when refraction is available. Under **Button & Toggle → Lifted glass**, enable **Change lens on elastic press** (`--neo-liquid-press-lens: 1`) to fit the lifted profile on press and restore the resting profile on release. It defaults off. Recessed presses and grouped buttons keep their shared or resting lens. For a thumb, use **Sliders & switch → Track & thumb**. Switch zoom adjusts the compression of the sampled track relative to its 120% reference. All sliders support separate dark overrides and **Theme CSS** export. The Notifications example reuses Card tokens in its own scope, so changing it leaves Containers alone.

Each width applies to its own face. A panel inherits its setting through the portal. Changing the panel width leaves the trigger alone. The renderer limits the effective width on small surfaces. Zero selects CSS frost for that face. To remove the glint while retaining the bend, disable **Crystal rim** and keep the width positive. **Lighting → Bevel size** only affects the optional directional light. Sculpted still starts with that light enabled.

### Material tokens

| Prefix | Settings |
| --- | --- |
| `--neo-liquid-` | `color`, `tint`, `tint-contrast` (0–100%), `accent-tint`, `pressed-tint`, `frost`, `fallback-frost`, `saturation`, `crystal-rim` (0 or 1), `rim-taper` (0 or 1), `rim-reach` (angle), `rim-bottom-reduction` (0–75%), `adaptive-rim` (0 or 1), `rim-chroma` (0–200%), `rim-white` (0–1), `rim` (strength), `rim-light` (multiplier), `rim-width`, `edge-contrast` (0 or 1) |
| `--neo-liquid-` optics | `renderer` (auto, webgl, css), `quality` (auto, standard, advanced), `bend`, `depth`, `zoom`, `dispersion`, `squircle` (optical curve). Auto uses the packed map for controls. Advanced adds dispersion. Disabling the glint retains displacement. A zero band width removes bending. |
| `--neo-frosted-` | `color`, `tint`, `accent-tint`, `frost`, `saturation`, `rim`, `hover-tint`, `pressed-tint`, `fade` |
| `--neo-sculpted-` | `color` and `pressed` brightness |
| Each non-Classic material | `lighting` (0 or 1), `light-direction`, `light-intensity`, `light-bevel`, `light-bevel-dark-intensity`, `light-bevel-dark-color`, `shadow-offset`, `shadow-depth`, `shadow-intensity`. Shared lamp values use `--neo-light-*` and `--neo-shadow-*`. Overrides such as `--neo-liquid-shadow-offset` take precedence. |
| `--neo-liquid-press-` | `style` (auto, elastic, recessed), `depth`, `shadow-intensity`, `compression`, `profile` (auto, touch, mouse), `track`, `stretch`, `elasticity`, `extension`, `travel`, `slow`, `hold`, `key-hold`, `intensity`, `radius` and optional `radius-x`, `radius-y`. Each of `touch-` and `mouse-` takes `grow`, `k`, `d`, `return`, `settle`. |
| `--neo-liquid-` feedback | `hover` and `pressed` set contact light opacity. `highlight-rise` (110ms) and `highlight-fade` (240ms) control press and release separately. `touch-action` defaults to manipulation. Reduced motion and contrast preferences take precedence. |

Pointer gestures suppress selection while a contact is active, including when it moves over nearby text. Releasing or cancelling the contact restores normal selection immediately, even while the highlight fades.

Primary buttons and pressed toggles use the accent fill. Destructive actions retain their own palette and `--neo-destructive-tint`. Slider value zoom is available in Track & thumb.

### Adaptive contrast for compact Liquid controls

**Adaptive contrast is off by default.** Enable it with `--neo-liquid-adaptive-contrast: 1` on the theme or an ancestor of the relevant controls. At zero the renderer skips the contrast estimate and thumbnail read. This option applies to neutral Button and Toggle faces and the shared base of each selection bar. Adaptive contrast adds tint behind dark labels on dark backdrops and light labels on bright backdrops. On a difficult patch, neutral controls use the higher of the requested tint and `--neo-liquid-contrast-tint` (52% light, 80% dark). The contact light is capped at `--neo-liquid-contrast-highlight` (100% light, 16% dark). The default press highlight is 40% in light mode and 30% in dark mode. Stronger tints and dimmer highlights are respected. Set `--neo-liquid-adaptive-contrast: 0` on a scope to use the requested values directly. Edge contrast separately controls the crystal rim.

The browser estimates brightness near the label from a marked local still image with `object-fit: cover` and percentage positioning, or from an opaque RGB or neutral OKLCH ancestor background. Controls share one 48 × 48 thumbnail per image, refreshed when its source or filter changes. No image capture runs on pointer movement. This estimate cannot account for arbitrary overlapping HTML or video. Unreadable image data leaves the base values in place. Check custom foreground colors and busy backgrounds in both palettes.

Dense galleries benefit from bounding blur within each opaque preview panel. See `.demo-preview` in [app-input.css](../../demo/NeoUI.Demo.Shared/wwwroot/css/app-input.css). Only create such a backdrop boundary when all pixels needed by the glass live inside it.

### Liquid Card

Under a Liquid provider, a standard `Card` places one inert surface behind its content. Its existing layout, child components and native editing targets stay in Blazor. No extra scope or consumer script is required. Other materials keep the original Card markup. The Card follows the panel size limits (800 × 640 CSS pixels, at most 180,000 square pixels) and falls back to CSS frost above them. Accessibility preferences can force a solid surface.

Use `--neo-liquid-card-*` for the Card face. To adjust only the controls inside it, scope ordinary Liquid variables to `[data-neo-card=Liquid]`. For example, a more opaque card can contain lightly tinted controls.

```css
:root {
    --neo-liquid-card-tint: 72%;
    --neo-liquid-card-radius: 26px;
}
[data-neo-card=Liquid] {
    --neo-liquid-tint: 24%;
    --neo-liquid-rim-width: 4px;
    --neo-liquid-light-bevel: 2px;
}
```

In **Containers** the same album, input, segmented control and buttons stay mounted while comparing four sets of CSS variables. Controls start with **Full Liquid** in light mode and **Subtle glass** in dark mode. Each mode remembers its own treatment selection. The Card uses a 12px rim, 9px frost, 80% pale backdrop contrast and 60% tint. In light mode the lamp uses 315°, 89% intensity and a 6px bevel. Its shadow uses a 22px offset, 12px depth and 30% intensity. Dark mode disables the lamp, sets its stored intensity to 50% and uses 68% tint and 32% rim strength.

In light mode, embedded controls use 15% pale backdrop contrast as a base. Fields and buttons have independent overrides. In dark mode, Subtle glass uses 36% tint, 2px frost, a 4px rim at 16% strength, 85% bend and 100% zoom. The 22px button radius stays the same. Standalone controls retain 90% pale backdrop contrast. Override `--neo-liquid-tint-contrast` on `[data-neo-card=Liquid]` to change the embedded treatment. The Notifications example keeps its separate profile.

| Embedded treatment | Rendering |
| --- | --- |
| Full Liquid | Standard refraction and rim settings for each control surface |
| Subtle glass | Narrower rim and less magnification, still refracting |
| Translucent | CSS tint with the child backdrop filter disabled |
| Recessed | CSS tint plus adjustable inset depth, shadow and lower highlight |

Each treatment remembers its edits during the session. The Card keeps its settings across treatments. Reset and dark inheritance operate on the selected layer. Theme CSS exports both layers with the selected treatment for each mode. Save changes stores an in-memory snapshot of the album name and visibility. Revert restores that snapshot. Neither action sends data to a service.

The Card and its children reuse the regular renderer. Native SVG uses the browser backdrop. WebGL approximates the Card’s interior using its tint, radius and effective blur over the shared picture. The child does not replay the parent’s edge distortion, lighting, arbitrary HTML or sibling text. Test with a fully opaque Card to detect unwanted image bleed. Switching to either CSS treatment should remove the child picture canvases and keep the Card canvas when using WebGL.

#### Dashboards and section cards

Compare [Dashboard](/experiments/neoui?demo=dashboard) and [Store settings](/experiments/neoui?demo=settings) in the Component Lab. Both pages open with Liquid cards and the Small bevel. Once you select a treatment, it follows you between these two pages. Each treatment keeps independent light settings and dark overrides during the session. Reset affects the current treatment and palette. The existing Containers, overlay and dialog profiles stay separate.

Solid and Elevated use the standard Classic Card. Customize the surface color, accent mix, radius and border. Elevated adds a top highlight and shadow controls. Liquid uses the provider’s Card optics and embedded Liquid controls. The **Theme CSS** section exports the selected treatment with a scoped class for use on a Card. Solid and Elevated remain Lab examples using the existing material presets.

With Liquid selected, choose **Card** or **Controls** to edit each layer independently. The embedded controls start with Full Liquid in light mode and Subtle glass in dark mode. Translucent and Recessed are also available. The two pages share these choices and edits, separately from Containers. The exported `.neo-card-liquid` rules include both layers. Try the sales period selector on Dashboard or the fields, email schedule and action buttons in Store settings.

Under **Liquid → Card → Lighting**, choose **Small** or **Regular**. Standalone cards and the Containers sample still default to Regular. Each size sets the bevel width, dark bevel intensity, shadow depth and shadow intensity. Both preserve the tint, refraction, crystal rim, bevel color, light direction, light intensity and shadow offset. Lighting stays off by default in dark mode.

| Card lighting | Class | Bevel width | Dark bevel intensity | Shadow depth | Shadow intensity |
| --- | --- | ---: | ---: | ---: | ---: |
| Regular | `neo-card-lighting-md` | 6px | 35% | 12px | 30% |
| Small | `neo-card-lighting-sm` | 3px | 22% | 8px | 15% |

**Unshaded bevel** (`neo-card-bevel-unshaded`) sets the dark bevel intensity to 0% on either size. It preserves the bevel width, bright highlights, crystal rim and outer shadow. In the Lab, choose a size first, then **Unshaded bevel**. Selecting a size again restores its default intensity. The CSS export includes the resolved values for each palette.

**Dark bevel intensity** (0–100%) and **Dark bevel color** (default `#3D4838`) control the shaded inner edge opposite the light. At 315° this is the right and bottom edge. Light intensity scales the shade, so 35% at 89% light gives about 31% opacity. To fine-tune a group, override `--neo-liquid-card-light-bevel-dark-intensity` with a value from 0 to 1 and `--neo-liquid-card-light-bevel-dark-color` with a CSS color.

Apply classes to a Liquid Card or a group. In this Small group, the featured card uses Regular and the last card keeps Small’s geometry with an unshaded bevel. Embedded controls retain their own settings.

```razor
<AppProvider Material="MaterialPreset.Liquid">
    <div class="neo-card-lighting-sm">
        <Card Class="neo-card-lighting-md"><CardContent>Sales overview</CardContent></Card>
        <Card><CardContent>Orders</CardContent></Card>
        <Card Class="neo-card-bevel-unshaded"><CardContent>Returns</CardContent></Card>
    </div>
</AppProvider>
```

Change the sales period to compare short and long figures, or edit the store profile, alerts and report schedule. The data is illustrative. Save and Revert work only within the mounted settings preview. No data is sent and no notifications are scheduled.

For pages with several KPIs, start with a single `<AppProvider Material="MaterialPreset.Classic">` around the content grid. The existing Card uses the theme's card and foreground colors in both palettes. This also gives the grid's children Classic controls. Scope a separate Liquid provider to floating tools or a featured overlay when needed.

| Content | Starting treatment |
| --- | --- |
| Small KPIs | Group related values on a shared surface with dividers. Align the figures and reserve accent color for changes. |
| Large KPIs and charts | Give each chart a solid Card with a quiet border. Keep axes, labels and trend colors stable while scrolling. |
| Stacked forms and settings | Use one Card per task. Separate internal groups with spacing or rules and use a single floating action bar for page-wide actions. |

When the local scene clips a scrolling Card, the visible portion keeps the full Card’s WebGL tint and crystal rim. A surface extending visibly beyond the artwork still needs the surrounding backdrop.

Reserve a refracting Card for a floating summary that crosses artwork or other content. The size limits above can otherwise make adjacent large and small glass cards switch between frost and refraction at different breakpoints.

### Neutral Liquid buttons

In light mode, apply a class to one button or a group such as a dialog footer. A class on the button takes precedence over an inherited treatment. Primary, selected and destructive actions keep their semantic fills. The classes leave dark mode unchanged, including its independent white mix in dialogs and edge panels.

| Class | Appearance | Default use |
| --- | --- | --- |
| `neo-glass-adaptive` | Picks up the backdrop hue and adds shade near white | Cards, launchers, Dialog, AlertDialog, Sheet and Drawer |
| `neo-glass-clear` | Light tint with no added shade or contrast boost | Optional for toolbar controls |
| `neo-glass-muted` | Mixes 32% of the theme foreground into the translucent button fill | Optional for actions that need a consistent gray tint |

```razor
<DialogFooter Class="neo-glass-muted">
    <Button Class="neo-glass-clear" Variant="ButtonVariant.Outline">Help</Button>
    <Button Variant="ButtonVariant.Outline">Cancel</Button>
    <Button>Save changes</Button>
</DialogFooter>
```

In the Component Lab, select **Liquid** and **Light**, then find **Neutral buttons** in **Button & Toggle** or **Floating controls**, under **Triggers** in **Overlays**, or under **Controls** in **Dialogs**, **Sheet & Drawer** or **Containers**. Containers offers these choices for Full Liquid and Subtle glass. Dialog and AlertDialog share their control settings. Sheet and Drawer have independent settings.

In light mode, Liquid editors and picker triggers use **Field backdrop contrast** (`--neo-liquid-field-tint-contrast`, 90%). Adaptive neutral buttons have an independent **Neutral button backdrop contrast** (`--neo-liquid-button-tint-contrast`, 90%). The resting shade depends on the container.

| Container | Field shade (`--neo-liquid-field-shade`) | Neutral button shade (`--neo-liquid-button-shade`) |
| --- | --- | --- |
| Card | 6% | 10% |
| Dialog, AlertDialog, Sheet and Drawer | 8% | 14% |

In the four overlays, a colored backdrop receives the same shade as a neutral one of equivalent brightness. The controls retain the refracted hue. In the Component Lab, choose **Controls** and adjust **Field shade** or **Neutral button shade**. Focused fields keep the standard 6% under the focus effect. Keyboard-focused neutral buttons keep the standard 10% limit. Both retain the standard color response.

On Cards, the optical renderers reduce the shade as the backdrop gains color. Field shade fades between 2% and 6% channel spread. The CSS frost fallback uses a translucent foreground mix because CSS cannot measure the underlying color. Set field contrast to 0% to disable field shading and contrast adjustments.

**Neutral button foreground mix** (`--neo-liquid-button-ink`) starts at 0% for Adaptive and Clear. Adjusting button contrast, shade or foreground mix creates a custom mix. Choosing a preset restores just these three settings.

### Text fields

Standalone Input and Textarea keep their native editing element across live material changes. Classic renders the original field alone. For Sculpted, Frosted and Liquid, an inert sibling tracks the control’s border box with a unique CSS anchor. Liquid uses the existing material face behind the editor. It receives no press or drag controller. The browser continues to handle selection, caret movement, composition and resizing. No text or password values are copied into the glass.

Set `--neo-liquid-editor-radius`, `--neo-frosted-editor-radius` or `--neo-sculpted-editor-radius` on the provider scope. Each defaults to 14px. The usual surface, lighting and refraction variables apply.

**Natural** is the default for Liquid fields. Focus tints the caret and brightens the glass. **Accent** adds a colored reflection along the lower edge. **Ring** outlines the field for both pointer and keyboard focus. Tabbing into a Natural or Accent field also shows a keyboard outline.

Compare the presets in **Text fields → Focus style** or under **Controls → Focus style** for Liquid Cards in Containers and Settings, Dialog and AlertDialog, Sheet and Drawer. Dark mode inherits the light selection until you override it. Changing presets keeps your custom color, surface tint, reflection geometry and timing.

In Text fields, choose **Live** to follow actual focus or pin **Photo title** or **Caption** while tuning. Editing either field takes precedence over the pin. The pin is local to the Lab and never moves keyboard focus.

Use the `--neo-liquid-editor-focus` color token to override the primary color. The following suffixes extend that token. With Natural defaults, set `--neo-liquid-editor-focus-line: 1` for Accent or `--neo-liquid-editor-focus-ring: 1` for Ring.

| Effect | Suffixes and defaults |
| --- | --- |
| Custom focus and caret tint | `-enabled: 1`, `-caret: 1` |
| Lower reflection | `-line: 0`, `-length: 100%`, `-thickness: 2px`, `-strength: 60%`, `-bloom: 5%` |
| Ring | `-ring: 0`, `-width: 2px`, `-offset: 2px`, `-opacity: 85%` |
| Outer glow | `-glow: 36%`, `-blur: 12px` |
| Surface tint and top highlight | `-tint: 50%`, `-light: 47%` |
| Fade in and out | `-rise: 211ms`, `-fade: 240ms` |

Turning off custom focus keeps the native caret and the keyboard outline. Invalid fields retain an error outline. Reduced motion skips the fades. The field becomes solid and shows a focus outline when the browser lacks anchor positioning or the user requests increased contrast, reduced transparency or forced colors.

The Component Lab sample at `/experiments/neoui?demo=editors` uses browser interaction mode. In Liquid mode the Input and Textarea sit in the same NeoUI Card as the Containers sample. **Card background opacity** adjusts the shared Card tint for the current palette. The field controls and Theme CSS export still target the text fields. File inputs, formatted adapters and the embedded InputGroup and command search fields retain their existing chrome.

### Selection bars in the provider

`BottomNav`, horizontal `TabsList` and single-select `ToggleGroup` each use one base surface per bar. Existing `@bind-ActiveTab`, `@bind-Value`, item events and disabled states remain authoritative. Multiple selection and scrollable groups keep their original interaction and layout. Classic uses the original markup. Sculpted and Frosted have a static selection. Liquid adds a draggable lens. No extra Razor wrapper, script tag or consumer event handler is required.

Keep any existing `SelectionIndicator` in the markup. The Liquid selection overlay takes over the visible highlight. Navigation and segmented bars suspend indicator tracking, while horizontal tabs hide the indicator with CSS. Switching back restores the indicator at the current selection. Vertical tabs, other containers and nested indicators keep their own behavior.

The decorative face owns the moving lens and clipped, inert text and icon copies. Dragging previews the enabled item under the pointer. The pickup offset eases out as the lens moves. Release clicks the target once, even if the lens is still catching up. In gaps or beyond the ends, the nearest available item wins. Taps, keyboard activation and optional deselection keep their native behavior. In Liquid, Left and Right move focus on the nav pill and Home and End reach the edges. Enter or Space activates. Browser-mode ToggleGroup retains its own arrow navigation. The selection follows the committed `aria-current` or `aria-checked` state. A missing selection hides the indicator.

The raised lens bends text and icons at its curved ends on both native SVG and WebGL backgrounds. Each copy keeps the original button’s computed color by default. Set `--neo-liquid-selection-ink` to override the color of all content inside the lens. To compare two colors, turn on **Accent selected label** in Component Lab under Choices or Nav & segments. This sample colors only the committed item, using yellow in dark mode and amber in light mode. The accent moves when the selection changes.

Use `--neo-liquid-` followed by the settings below. These are also available under **Selection motion** at `/experiments/neoui?demo=selection`. Overrides can be scoped to one bar or a palette. Drag tint affects the raised surface. The base retains its own tint and frost.

| Setting | Default | Purpose |
| --- | --- | --- |
| `nav-glass-scale`, `segment-glass-scale` | 120% | Raised capsule size |
| `nav-content-scale`, `segment-content-scale` | 114.5% | Magnification of text and icons inside the capsule |
| `selection-tint` | 2% | Tint while raised |
| `selection-stretch`, `selection-flex` | 34px, 100% | Maximum extension and response to changes of speed |
| `selection-speed`, `selection-damping` | 100%, 100% | Travel speed and damping |
| `selection-edge`, `selection-bounce`, `selection-hold` | 14px, 38%, 220ms | Overscroll distance, rebound and minimum lift time |

## Component contract

Each participating component identifies the element that owns its visual surface. For Button this is the face under its label. For a switch it would be the thumb. A navigation group can share a bar surface among its links. The component retains ownership of its DOM identity, events, disabled state, ARIA and focus outline.

Use the existing component class merge for layout, radius and the caller's classes. Define material tokens for tint, frost and rim. When material is active, map the component variant and its hover, pressed or destructive state onto the surface paint and foreground. Give one layer responsibility for the fill so an opaque utility cannot hide the refraction.

| Material | First paint | Interactive behavior |
| --- | --- | --- |
| Standard | Existing component appearance | Ordinary component behavior |
| Frost | CSS blur and tint, with a solid accessibility fallback | Fine-pointer hover brightens the face and rim. Press increases the fill until release, entirely in CSS. |
| Glass | CSS frost | After interactive render, lazy-import the shared static ES module. Mount optics on a decorative, pointer-transparent face and select a supported renderer. Keep CSS frost available if enhancement fails. |

Keep the interactive element mounted across switches. A change away from Glass disposes its face, stops observers and frame work, and releases its renderer handle. If a pending import completes after disposal it must skip mounting. If the mount itself was already in flight, clean up its returned handle. Keep optical measurements and animation browser-local. Consumers should need no script tag, initialization call, React dependency or npm setup.

## Presets and overrides

| Preset | Base | Directional lighting | Typical use |
| --- | --- | --- | --- |
| Classic | Standard (solid) | Off | Conventional controls |
| Sculpted | Standard (solid) | On | Composer and floating toolbars |
| Frosted | Frost | Off | Dense lists and small controls |
| Liquid | Glass | On only for light-mode Cards by default | Floating navigation and controls |

Liquid includes a crystal rim in light and dark palettes. Shared CSS in `lighting.css` provides a curved reflection and subtle contact shadow even over a flat color. Supported lenses also bend visible backdrop detail. Lighting is an independent CSS layer. The accepted 3D experiment combines an opaque face, directional edge highlights and an offset shadow. Angle, intensity, bevel, depth and offset also apply to frost and transparent glass. **Shadow intensity** scales only the directional cast shadow. At 100% it retains the original appearance, 0% removes the cast shadow and 200% doubles its opacity. Highlight strength, contact lines, the unlit material and shadow geometry remain independent. The shared controls and portalled surfaces use the same value. Light and dark palettes supply color. Tint and blur are material parameters. Illuminated Frost and tinted or clear glass are combinations of those settings.

Resolve a preset once on the demo root. Use inherited CSS properties for presentation and copy them to portal surfaces outside the root. Keep control instances, values and keyboard focus through a live switch. A local override may change lighting without changing the base material. The renderer owns only decorative layers. Standard and Frost need no optics. For reduced transparency or increased contrast, prefer an opaque face. Preserve visible focus, and disable spring and popup travel for reduced motion.

## Rendering contract

Blazor owns values, navigation, selection, and event callbacks. NeoUI's existing triggers, lists and portals own focus, positioning and dismissal. The browser owns optics and motion. Mount, update and clean up explicitly and release detached nodes if a circuit goes away. Keep frame work local. Consumers need neither React nor npm.

- Standard uses one XY map for a live SVG backdrop on supporting browsers. Advanced splits color channels for dispersion. Auto should favor the cheaper path for dense controls and reserve richer optics for prominent surfaces. Keep the requested quality independent from capability and accessibility fallbacks.
- A marked still image can use a WebGL2 lens. Mark only regions where the picture represents the actual backdrop. The browser SVG path sees live text. A bounded content lens can sample explicit compound content. CSS frost remains the fallback.
- Share frame scheduling, geometry work and picture resources. A screen with static glass should sleep. Wake for input, geometry, scene and visibility changes. Avoid unbounded caches and release resources on the last user.
- Press, hover, sliding selection and trigger-to-popup motion are behavior. They can be tuned independently of material. Portal motion must follow the final positioned rectangle, leave content interactive and release any decorative exit layer promptly.

## Internal browser primitives

The names below describe responsibilities inside NeoUI. They introduce no public Razor components. The [library static assets](../../src/NeoUI.Blazor/wwwroot/glass/) own shared rendering, motion and interaction. [Demo modules](../../demo/NeoUI.Demo.Shared/wwwroot/glass/) add Notes and compound backdrop adapters. The library has no imports from the demo.

| Responsibility | Implementation | Boundary |
| --- | --- | --- |
| GlassSurface | `surface.js` and the renderer in `renderer.js` | Bind one host to one renderer handle. Reuse an existing face or create an inert decorative layer. Only its owner removes it. |
| GlassLens | `glass-lens.js`, `packed.js` and the selection overlay in `selection-overlay.js` | Fit a map to the painted source. Move it with measured geometry. Magnify clipped icons and text independently of surface scale. |
| GlassMotion | `thumb-motion.js`, `spring.js` and `frames.js` | Normalize response settings, share the spring clock, and batch invalidated surfaces. Sleep at rest. |
| GlassInteraction | `interaction.js` and the control handlers in `selection.js`, `field.js` and `press.js` | Track a primary contact, arbitrate horizontal drags, and release capture. Control handlers choose the preview and commit behavior. |

A navigation pill and segmented control share one selection implementation. Native SVG backdrop support lets the raised surface sample the bar directly. Otherwise the moving lens filters the bar already painted by the renderer. The switch and slider use that same filter path over their tracks. The switch supplies its own curved-end map. Dragging changes placement and optical strength without refitting the map or reading geometry back from the transformed face. Each mounted lens owns its SVG nodes. Identical shapes may share immutable packed maps within the bounded cache.

### Interaction ownership

[`bindInteraction`](../../src/NeoUI.Blazor/wwwroot/glass/interaction.js) installs global pointer listeners only during an accepted contact. A button or popup trigger keeps its native click target. The slider uses the browser's range input. The switch and selection bars wait for horizontal intent before capture, leaving vertical scrolling available. After a captured drag, the handler consumes the browser's follow-up click even if a preset change cancelled the preview. Keyboard activation and the next pointer gesture remain available.

The switch decides which state to preview. The selection bar resolves its destination. NeoUI commits values, routes and keyboard actions. The provider's `panel.js` and the raw study's `popups.js` read the trigger's pose once when the portal is positioned. Both use `popup-motion.js` to keep the portal's focus and hit targets stationary while animating the decorative sheet. The free-moving inspection lens retains its own two-axis controls.

### Internal Blazor adapter

[`GlassBinding`](../../demo/NeoUI.Demo.Shared/Common/Glass/GlassBinding.cs) manages imports, updates and disposal for the pill, Selection, Controls, Materials and Notes. Each binding owns a stable host or host group. After interactive render it imports one module on demand and retains one controller. The selection pair mounts or updates in one interop call. The controls and Notes controllers observe DOM settings locally. Materials passes explicit optics settings. Spring frames and pointer tracking stay in the browser.

The adapter serializes calls and skips superseded updates before mounting. Disposal invalidates queued work, waits for an outstanding call, then destroys any controller that arrived late and releases both JS references. A failed optional import leaves the CSS face and semantic controls usable. Circuit-loss and reconnect testing remains open. The gallery tests cover application components outside the lab.

### Library lifecycle

1. The provider resolves material and palette. Components apply CSS tokens to their existing hosts and propagate resolved values through portals. Keep parameter binding, keyboard and accessibility semantics in NeoUI.
2. After interactive render, AppProvider imports the shared Liquid module on demand. The custom element owns the surface handle. A late import can upgrade only connected faces.
3. Update the existing binding when appearance changes. On downgrade, cancel pending work and release filters, observers and borrowed styles. Preserve the semantic control, its value and focus. On disposal or remount, remove only renderer-owned decoration. A disconnected circuit must not leave an active frame loop.
4. Keep the packaged runtime free of playground selectors and settings panels. CSS supplies the baseline before hydration and when enhancement is unavailable. No animation frame crosses the Blazor interop boundary.

## Shared implementation

The provider in `Routes.razor` lives above the router. Its `SetPreset` updates a cascading `MaterialPreset`, the resolved `LabMaterial` and the lighting enable flag together. Solid is named `LabMaterial.Standard` in the original API. The separate Standard *quality* refers to the packed optical path and only matters for Glass. Switching presets preserves the numeric lighting settings. The lab passes its selection to AppProvider. The directional study uses a local record.

The shared `LabMaterialSwitcher` is used by the button, popup and Notes pages. A direct load of Materials, Interactions or Notes starts on Liquid. Other direct entries start on Classic. Client-side navigation preserves the choice until a full reload. The original optics page still compares its own Frost and Enhanced settings, and shares the provider’s lighting. The editor and selection stay mounted during a preset switch. No service or preference changes are made in the packages.

### Popup playground

`/experiments/glass/materials` uses NeoUI Select, DropdownMenu and Popover in browser interaction mode. The trigger, focus, dismissal, keyboard events and semantic DOM belong to the existing primitives. Once the portal is positioned, the glass expands from the adjoining trigger edge. It opens upward if the menu is above the trigger. The background stays at full element opacity, preserving the configured tint. The list viewport or popover children fade in on the same 240 ms timeline with no delay. The rows and hit targets stay at their final positions so keyboard and pointer input work during the transition.

In Liquid, press and pull **Cove Beach**, **Actions** or **Guide** slightly before releasing inside the button. The panel starts at the edge of the visible, stretched face. The contact controller supplies its current scale and translation once when NeoUI reports the positioned portal. It cancels the tap timer and removes any remaining spring velocity. A critically damped return lets the trigger settle without bouncing while the panel expands. A tap that opens before the first press frame starts at the resting edge. No gesture delays the native click.

Closing dismisses the real menu immediately. An inert shell retraces the opening path to the adjoining button edge over 180 ms. A visual copy of the rows fades first, starting at the current text opacity if opening was interrupted. The glass remains visible through the first half of the contraction and fades to zero without crossing the trigger label or focus ring. Reopening during the return resumes from the visible rectangle and label opacity. The old copy and animations are removed together. Classic, reduced motion, reduced transparency, increased contrast and forced colors skip the animation.

In **Liquid**, choose **Edge renderer** for the nav pill, three buttons and their open panels. Auto uses the browser’s SVG backdrop on supported Chromium browsers and tries WebGL 2 elsewhere. WebGL 2 and CSS only can also be selected explicitly. A static image can fall back to SVG artwork. Unregistered backgrounds keep CSS frost. Accessibility preferences override these choices. **Control renderer** and **Nav pill** show the actual paths independently.

**Crystal rim** toggles the reflected highlights and contact line. Turn it off to keep refraction without the glint. **Rim width** sets the width of the curved band independently and defaults to 14 px, capped at 58% of each corner radius. Setting the width to zero removes displacement and leaves a thin highlight if enabled. **Rim light intensity** scales the white reflection from 0% to 200% with 100% as the default. Above 100%, the reflection spreads slightly as the white highlight saturates. The contact line, refraction, cast shadow and directional light stay independent. Turning off the rim disables the slider and preserves its value. **Depth** scales displacement within the chosen band. **Quality** controls color separation separately from renderer choice. The draggable picture inspector keeps its own image optics.

The scene image uses `data-glass-backdrop="local"` because it moves with the three triggers. Keep these controls inside the image’s parent and use this marker only when their crop stays fixed during document scroll. Resizing a control, replacing the image or changing optics refreshes the crop. A floating nav outside that parent can still sample live text instead of the scene image.

The menu panel gets a decorative layer only while open. The panel retains at least 76% tint and 4 px frost with no central zoom for readable rows. Opening transforms a layer inside the stationary sampling rectangle. Only the closing shell uses a temporary CSS surface. Directional lighting is copied into the portal.

To compare text, scroll the **About the lab** paragraph under the bar. Native SVG samples the browser backdrop. The WebGL adapter in `materials-scene.js` follows two regions independently, the sticky scene and the journal through About. It draws registered artwork, measured words and the journal field into bounded local canvases, each capped at 1.6 million pixels. Changing the crop reuses the current texture. Editing, resizing or changing palette can refresh it. Text rendering and textarea wrapping are approximate. The settings form, overlapping controls, selections and arbitrary HTML are outside the WebGL scene. No pixels leave the browser.

The demo imports local Floating UI 1.8.0 browser modules from the existing browser-test lockfile via the positioning service’s preloaded global hook. A previously supplied implementation wins. The vendor directory contains the MIT license and `core` and `dom` browser builds with the core import redirected to a sibling file. The renderer itself remains independent of Floating UI.

### Notes and floating panels

Open **Notes** from the comparison header, then open the ellipsis and **Recent Notes**. These are NeoUI DropdownMenu and DropdownMenuSub in browser interaction mode. The notebook stores edits in the page instance. It never accesses a real notebook. Appearance switches the shared preset and controls a local light. Liquid starts with directional lighting off in both palettes. Each palette remembers its lighting toggle while comparing them. Sculpted starts lit. Classic and Frosted start unlit. Changing the preset keeps the edited draft and numeric lighting controls.

The ellipsis opens the action menu. In Liquid, it and the two submenu rows use the same press controller as Materials. Their painted fill, label and icons move together. The compact controls use 4 px of growth for a mouse, 7 px for touch and up to 4 px of travel. The submenu can take over a press while the pointer is still down. Row listeners are removed when the parent closes.

**Recent Notes** and **Lines & Grids** expand from the adjacent side of their parent row, following the actual portal placement. All three reuse the Materials timeline. The glass grows for 240 ms as the text fades in. The row layout stays fixed, and a paint mask keeps the text inside the growing panel. The reverse takes 180 ms. NeoUI dismisses the interactive portal immediately and returns focus. Its inert visual copy fades the text first, then the glass. The copy reuses the detached paper canvas when available. Classic and accessibility fallbacks skip motion. The menu samples its final rectangle so scaling does not change the WebGL crop.

The light reflects along the rounded perimeter. A narrow highlight faces the light, a broader inset falloff shades the bevel and a second reflection picks out the opposite edge. A fine contact line and two soft shadows separate overlapping white panels. The CSS in `lighting.css` derives the reflection and shadows from the existing light settings. It scales the bevel, offset and softness by 0.48 for the toolbar, 1 for the primary panel and 1.26 for the submenu. The Notes study starts at 340°, 80% intensity, 9px bevel, 9px offset and 10px depth. For Liquid and Frosted, Appearance also sets tint (0–100%) and frost (0–32px) on the toolbar, menu and submenu. Reset surface restores 26% tint and 12px frost for Liquid, 85% and 18px for Frosted, and the Notes lighting defaults for the current preset. It keeps the palette and draft. These values are specific to the Notes scene.

On white paper, Liquid carries its own thin rim, reflected band and soft cast shadow even with the directional light off. This gives depth on a uniform white background where bending a solid color has no visible effect. The round search control uses a shorter shadow and a curved lower reflection. The menu and submenu cast progressively broader shadows.

### Optional edge contrast in both playgrounds

In Liquid with Auto or WebGL 2, set a nonzero rim width and enable **Boost edge contrast**. The default is off. Compare the same point on a stripe in Materials, then try it over dark or light text in Notes. On a flat backdrop the available color is limited. The boost uses the actual refracted sample and retains uniform frost. It also reduces the white reflection to a quarter of the chosen intensity. The Crystal rim toggle can still hide the reflection without disabling refraction.

In light mode the boost raises saturation around the sampled luminance. A smooth mask fades the effect across the outer 80% of the curved band. Near the edge, magnification eases so a stripe passing under a button stays visible along its curve. The adjustment is bounded by the band depth to avoid stretching long bars. Materials also feathers the tint over the outer few pixels of buttons and navigation, keeping the full tint under labels. Menus keep their stronger tint for readability. Dark mode retains the screen blend on the outer third of the band.

WebGL applies the optical changes in the existing shader without another texture read. SVG stores the mask in the unused blue channel of an existing map and adds four filter primitives only when enabled. CSS frost has no displacement map. This is a visual experiment. Profile these additional operations separately from the original benchmark.

### Edge renderer in Notes

Under **Appearance → Liquid → Edge renderer**, Auto selects the native SVG backdrop on supported Chromium browsers. Elsewhere, including WebKit, Auto tries the shared WebGL 2 lens against the registered note paper. WebGL 2 and CSS only can be selected explicitly. The readout reports the active toolbar path. A menu can fall back independently when oversized. CSS only can show the crystal rim without displacing pixels. Lighting works independently of that choice. If an SVG displacement map fails to build, Auto also tries WebGL 2.

**Crystal rim** starts enabled. The same **Rim light intensity** slider as Materials adjusts the toolbar, search control and both menu levels, even when the directional light is off. Clearing it removes the reflection and contact line while retaining the SVG filter or WebGL texture on the toolbar, search button and menus. **Rim width** remains adjustable with the rim off and controls refraction from 0 to 14 CSS pixels on either enhanced renderer, capped to fit the corner radius. The default is 14 px. At zero there is no displacement. With the rim enabled a thin highlight remains. Reset restores Auto, the enabled 14 px rim and 100% intensity for both the rim light and shadow.

- **SVG backdrop** uses a cached XY map per size and radius. The browser composites the live page, including arbitrary HTML, through the curved band. The marker releases the filter when removed. Maps share the 2 MiB cache.
- **WebGL 2** needs a sampleable source. The Notes adapter in `paper.js` draws the date, title, editor text and paper pattern of `[data-glass-paper]` to one local canvas. It does not capture the screen, read other HTML or upload notes to a service. Text wrapping is approximate. Selection, cursor, nested overlays and arbitrary HTML are outside this source. The foreground remains native NeoUI. The toolbar, search button and open menu levels share one context, shader program and paper texture. A single shader pass per visible face bends the sample coordinates with uniform frost from centre to rim. The edge therefore preserves the chosen blur over high-contrast text. Rim changes reuse the existing texture. CSS retains tint, shadows and optional directional lighting.
- **Cost and fallback**. Dirty frames are coalesced in `frames.js`. Page scroll changes the lens crop without rebuilding the paper. Edits, internal field scrolling, layout, font and palette changes can refresh the paper. There is no idle animation or frame callback into .NET. Both enhanced paths cap a face at 180,000 CSS pixels. WebGL skips scrolling menu interiors, search results, papers over 1.6 million pixels or 4,096 pixels high and fields over 16,000 characters. Missing WebGL or context loss leaves CSS frost and rim. Reduced transparency, increased contrast and forced colors use solid panels. Removing the last client releases the shared resources.

A new WebGL backdrop needs its own image or scene adapter. Enabling Liquid on an arbitrary HTML surface supplies no pixels to WebGL.

Run `NEOUI_WEBKIT=1 node --test --test-name-pattern="WebGL paper" tests/browser/materials-notes.spec.mjs` with Playwright WebKit installed and `NEOUI_DEMO_URL` set to the demo origin. The same test normally forces WebGL in Chromium. Check actual Safari hardware separately for scrolling, battery and visual fidelity.

## Current branch proof

Open **Live material switcher** in Glass Lab, or visit `/experiments/glass/material` in the Server or WebAssembly demo. The four presets set a demo-wide cascading value owned above the router. NeoUI Button changes its decorative face in place. The **Cycle material** action calls the same setter from the focused button, so pressing Space repeatedly exercises the entire sequence without moving focus to the switcher. A deliberate click on the switcher follows ordinary browser focus behavior.

**Record visit** keeps the current material while counting native activations. In Glass mode, hover adds a quiet highlight. A primary press lights the contact point and grows the decorative face slightly, with more travel for touch. Space and Enter light the center. Release springs back to the resting size. The label and icons stretch with the glass. The hit target and focus outline keep their bounds, and the press controller never invokes .NET or changes the optical maps. Disabled controls skip the feedback. Reduced motion retains light without growth, and reduced transparency or increased contrast uses a solid face.

Interaction references include [Apple’s interactive Liquid Glass](https://developer.apple.com/documentation/swiftui/applying-liquid-glass-to-custom-views) and [Glisse’s press behavior](https://github.com/0kzh/glisse/blob/91ea5e93786588b57c952ba28add1a4192caecc0/src/internal/press.ts).

The button demo starts at Classic on a fresh load. The existing Glass Lab optics comparison has its own controls. The ordinary gallery uses the saved theme independently. [Roadmap](glass-roadmap.md)

### Switch, slider and toggle

Open [Interactions → Controls](https://neoui-glass-lab.jimmyps-ong.chatgpt.site/experiments/glass/interactions/?demo=controls). The field camera is an illustration. It needs no camera permission and stores no photos. Change presets or switch between light and dark while holding the same grid, exposure and favorite values.

| Control | Try it | Initial Liquid settings |
| --- | --- | --- |
| Grid switch | Tap or press Space. Drag past the midpoint to preview the green track. Drag back to preview muted. Release to change the framing grid. | 21 px stretch, 100% snap speed, 85% damping |
| Exposure slider | Drag slowly and then quickly. The lens reveals the changing fill as it responds to motion. Arrow keys, Home and End use the native range. | 14 px lift, 12 px maximum stretch, 120% value zoom, value above rail |
| Favorite toggle | Hold the heart and pull in any direction. Its outline or solid fill reflects the saved state while the icon and glass stretch together. | 8 px growth, 7 px travel, 18 release damping |

**Original** reproduces the fixed switch growth, speed-based slider stretch and shared optical and size response. **Refined** starts with both experiments on. Switch between them without resetting the camera or losing your tuning. The heart keeps its press motion settings in both modes.

- **Drag tint** starts at 2% in Refined. It controls the white fill of each lifted thumb and the pressed heart’s surface tint. Set it to zero to keep only the edge lighting and refraction. The switch samples a wider area of its actual track to reveal the curved end inside the lens. Its landing state changes at 55% going right and 45% going left. Cancellation restores the committed color. The accessible value and camera grid stay unchanged until release.
- **Color on** and **Color off** tune the Refined switch track from 0 to 800 ms. The 380 ms green and 250 ms muted defaults approximate the first switch sequence in [Moerat’s recording](https://x.com/moeratmo/status/2134747216396820859/video/1). The transition starts when the preview crosses the threshold. Reversing blends from the current shade. Release continues the same transition without delaying the field change. Original and reduced motion change color instantly.
- The slider refracts the rounded fill and ticks together. The percentage stays above the rail. Enable **Show value** for an optional second reading inside the lens. The two modes remember their own value visibility and switch stretch. Original defaults to 11 px stretch and the in-lens value.
- **Acceleration stretch** compares how quickly the thumb moves over two time scales. Make a brisk start, keep moving steadily, then stop with your finger down. The lens lengthens, relaxes and compresses. Flex strength adjusts sensitivity (100% initially). Zero removes flex while retaining lift. Switching the experiment off restores the original stretch behavior.
- **Independent springs** lets the lens grow past its resting target while refraction and transparency stay bounded. Size bounce starts at 38% and optical speed at 100%. Minimum lift time starts at 220 ms from pointer down. A quick tap commits immediately and the lens finishes lifting. A long press can settle immediately on release. Cancellation skips the hold.

**Slow motion** plays spring movements and switch color transitions at quarter speed. Direct manipulation still follows the pointer. **Disable controls** lets you inspect disabled states. **Reset control settings** restores the motion settings without changing the shot. The settings are local to this study and are provisional.

`ControlsPlayground.razor` binds the three NeoUI components in browser interaction mode. `thumb-motion.js` runs both lenses on the shared spring scheduler. It estimates speed from frame displacement and elapsed time. The visual response leaves field positions under native input control. `controls.js` uses a dedicated switch map and shares the packed selection map for the slider. It filters the painted rail beneath each thumb, including the slider tick marks. The numeric readout scales independently about the thumb center. A switch drag previews travel locally and commits only a changed selection through the real button. The slider retains NeoUI’s standard input notifications for changed values. Animation frames make no .NET calls. The heart uses the same `neo-material-face` and press controller as Buttons.

Reduced motion, reduced transparency, forced colors and increased contrast suppress the moving lenses. Switching away from Liquid releases the rail filters. Leaving Controls stops the springs, disconnects observers, removes input listeners and releases the toggle renderer.

### Selection interactions

The navigation pill and segmented control color the magnified portion of each label and icon as the lens passes over it. This feedback stays inside the lens. Links, selection semantics and the underlying page change on activation.

Open [Interactions → Selection](https://neoui-glass-lab.jimmyps-ong.chatgpt.site/experiments/glass/interactions/?demo=selection) and select Liquid. Drag Beach to Island slowly, flick back, then hold at either end. Try the same gesture on List / Map. The pill changes the stop in the URL. The required NeoUI ToggleGroup changes the bound itinerary view. Both keep their native focus and keyboard behavior. Use Tab and Enter on the links and the arrow keys in the switcher.

| Setting | Playground start | What to compare |
| --- | ---: | --- |
| Motion | Refined | Original links lift to optical strength and uses velocity stretch |
| Drag tint | 2% | Set to zero to remove the moving lens fill while keeping the bar tint |
| Acceleration stretch / flex strength | On / 100% | Stretch as the gesture starts, relax at steady speed and compress when braking |
| Independent springs | On | Compare size bounce (38%), optical speed (100%) and minimum lift (220 ms) with a single lift spring |
| Glass scale (Refined) | 120% | Size of the raised lens relative to the resting selection, from 100% to 150% |
| Content scale (Refined) | 114.5% | Magnification of icons and text inside the lens, from 100% to 130% |
| Lift width / height (Original) | 20 / 14 px | Extra size while held still |
| Velocity stretch | On in Original | Also available when acceleration stretch is off. Turn off for lift alone. |
| Max stretch | 34 px | Upper bound on extra width from travel |
| Velocity sensitivity | 100% | At this setting a fully lifted lens reaches half its maximum stretch at 600 CSS px/s |
| Speed / damping | 100 / 100% | Travel time and rebound |
| Edge travel | 14 px | Limit on the target displacement beyond the outer item centers |
| Slow motion | Off | Quarter-speed spring playback with velocity compensation |

Nav pill and Segmented control each have their own scale settings. Hold still until stretch settles to judge the ratios. At 100% the corresponding layer stays at its resting size. Other motion settings apply to both controls. Reset leaves the current stop and view alone. Values are provisional. The existing navigation outside this preview keeps its own lift dimensions.

Both studies use `LensMotionEditor` and the same `thumb-motion.js` springs. Selection scales flex sensitivity for longer travel and limits compression to keep labels readable. Original uses the slide spring’s signed velocity, with 62% of extra width trailing during direct manipulation and 74% trailing after release. Switching modes preserves the view and stop. The Materials pill uses Refined with its existing lift dimensions. At the default speed and damping, drag uses a critically damped spring (stiffness 15625, damping 250). Keyboard travel and release keep the softer spring (1024, 58.9). The lens compresses slightly along the other axis. Pausing removes stretch while preserving lift. All spring frames run in the browser.

The raised face bends the **painted bar**, including its tint. Chromium samples that layer with a native SVG backdrop filter. When WebGL draws the bar, a small SVG content filter acts on the existing surface while lifted. It reuses the bar’s canvas without another artwork sample or texture upload. The controller passes the live position and stretched size directly to the filter and its clips. The native backdrop tracks the moving face automatically.

The Selection demo starts at 1.1× background zoom and 1.145× label zoom. Changing content scale leaves the background displacement map intact. The raised face magnifies icons and labels around the moving horizontal center and the original row’s vertical center. A separate cached displacement map follows the two curved ends in the label strip’s local coordinates. The bend setting controls distortion there independently of content scale. The label strip scales inside the clip, so stretching the capsule never changes the text baseline independently of its icon. The two inert copies show magnified content inside the lens and unscaled content outside. Both are removed when the lift settles.

Horizontal movement past 6 CSS px captures the pointer once it dominates vertical movement. Initial vertical drift leaves the gesture pending so the browser can still scroll. Release checks the same threshold even if no intermediate move event arrived. Selection commits on release. The minimum lift time controls only how long the lens stays raised. After horizontal pickup, the bar prevents single-finger scrolling for that drag. Moving above or below the bar keeps tracking the horizontal position. Releasing beyond either end chooses the nearest enabled item. A vertical swipe before pickup still scrolls, and the handler leaves multi-touch gestures to the browser.

If pointer capture transfers, window listeners keep tracking the original contact. A final mouse move with no buttons pressed leaves the release listener active. Only the matching pointerup commits the destination. Pointer cancellation, window blur or hiding the document returns the preview to the committed value. Changes to the actual aria-current or aria-checked attributes also move the selection. Reduced motion, reduced transparency and increased contrast suppress lift and stretch. The links and radio buttons remain operable.

Run `node --test tests/browser/materials-selection.spec.mjs` with `NEOUI_DEMO_URL` set to the running host. Repeat with `NEOUI_WEBKIT=1` for WebKit. The additional touch sequence uses Chromium’s DevTools protocol.

### Button interactions

Open **Interactions** from Materials or load `/experiments/glass/interactions/` directly. Choose Liquid, then hold **Save stop** or a round arrow and drag. Each stop retains its own saved state for the lifetime of the page. Reset restores interaction settings without changing the itinerary. Select Touch to simulate a finger with a mouse, or Mouse for a quieter response. The preview starts on Touch. Elsewhere the controller chooses the profile from the input, with pen using Touch and keyboard using Mouse.

| Preview profile | Growth on long side | Press stiffness / damping | Release stiffness / damping |
| --- | ---: | ---: | ---: |
| Touch | 15 px | 515 / 27 | 250 / 12 |
| Mouse | 6 px | 418 / 29 | 230 / 24 |

Growth is capped at 20% of the longer side. Press and release settings are independent per profile. Lower release damping produces more rebound. Shared controls adjust elasticity, maximum stretch, travel and the intensity, radius and tracking of the contact light. The light follows a pointer on hover and press or stays centered with tracking off. Turn off Stretch to compare plain enlargement. Slow motion divides stiffness by 16 and damping by four for quarter-speed springs. Free drag lets vertical gestures on the three preview buttons exercise stretch while leaving page gestures elsewhere alone. It starts off.

The playground overrides the shared motion profile with inherited `--press-*` properties at contact. Set `--press-stretch:0` on an ancestor to retain growth and illumination alone. The preview scopes overrides to its own scene. Settings apply to the next gesture. `press.js` uses the shared `spring.js` scheduler to commit two scales and two offsets together. A bounded pull follows displacement and reciprocal scaling compresses the perpendicular dimension. The decorative surface, contact highlight, label and icons inherit one transform from the button, so they stretch, travel and rebound in the same frame. The native button itself stays fixed, including the anchor used to position a popup. The source crop stays fixed during the gesture, so the lens image flexes with the button. NeoUI owns activation, selection and focus throughout. No per-frame .NET calls, new renderer, texture capture or React dependency are required.

A quick tap keeps its visual response for at least 80 ms and a key press for 120 ms without delaying activation. Cancellation, loss of focus, visibility changes, disabling and disposal release the interaction. Reduced motion skips deformation. High contrast and reduced transparency retain the solid fallback. Frosted buttons keep their quieter CSS feedback. Directional lighting remains independent.

Run `node --test tests/browser/materials-interactions.spec.mjs` with `NEOUI_DEMO_URL` set to the running demo origin. Repeat with `NEOUI_WEBKIT=1`. The cases exercise both real actions and synthetic drag cancellation. See the [interaction roadmap](glass-roadmap.md#interaction-priorities) for the device checks.

### Optional directional lighting

The POC's **Lighting enabled** control is available under **Glass settings** on `/experiments/glass` and below the button preview on `/experiments/glass/material`. Both pages inherit the same session setting from the demo provider. The Classic preset starts with lighting off. When enabled, CSS adds a directional highlight, bevel shading and a cast shadow to Frost and enhanced Glass. Standard with lighting enabled uses the Sculpted bevel on the demo button. The standalone directional lighting study retains its own enabled starting state.

The floating navigation, lifted selection, artwork and compound inspection lenses, and material buttons reuse the same lighting recipe. The decorative overlay sits on the visual face so native events and focus outlines retain their existing owners. Refraction and the press highlight keep their own layers. Solid accessibility fallbacks suppress the added lighting.

| Setting | Range | Initial value |
| --- | --- | --- |
| Direction | 0–359°, clockwise from above | 315° |
| Light intensity | 0–100% | 70% |
| Bevel size | 0–24 px | 4 px |
| Shadow offset | 0–24 px away from the light | 4 px |
| Shadow depth | 0–16 px, controls softness | 4 px |

Use the demo provider's `SetLighting(LabLighting)` for lab-wide comparisons. GlassPill also accepts a local lighting record. In ordinary apps set the [theme variables](#theme-definitions-and-scoped-defaults) on the desired subtree.
