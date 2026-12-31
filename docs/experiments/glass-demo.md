# Liquid in the NeoUI demo

## Recommendation

Use the existing gallery as the deliverable. Keep the Component Lab for tuning materials and the Glass Lab for rendering experiments. The gallery is the right place to verify real component pages, navigation, Spotlight, portal content and saved settings together.

[Routes](../../demo/NeoUI.Demo.Shared/Routes.razor) supplies the shared router. [MainLayout](../../demo/NeoUI.Demo.Shared/Common/MainLayout.razor) already wraps registry navigation, breadcrumbs, keyboard shortcuts, the theme switcher, Spotlight, dialogs, toasts and both portal hosts in one AppProvider. A second shell would duplicate navigation and introduce a second set of focus, scrolling and portal lifecycles. Keep those owners mounted across theme changes.

### What should change in MainLayout

1. Keep SidebarProvider, SidebarInset and the registry. Use the existing floating Sidebar treatment and a floating AppBar for Liquid. Move the existing header actions into AppBar slots. Retain the mobile drawer, keyboard shortcuts, document titles, active links and scroll reset. Keep the current header and spacing for other themes.
2. Use one scrolling content region under the header with enough inset for the first heading, anchor targets and keyboard focus. Test narrow widths, long documentation tables, interactive forms and code examples. Add a bounded backdrop source to curated regions where the sampled content is known. Native SVG can read the browser backdrop. WebGL needs registered content. The store-specific painter cannot reconstruct an arbitrary documentation page.
3. Keep the labs independent. The outer LabMaterialProvider holds experiment state. AppProvider inside MainLayout resolves the gallery's theme from ThemeService. Do not copy a Lab slider value to gallery storage or add a second global material owner.
4. Verify both hosts with the switcher open, with focus in a field and with a portaled menu mounted. Changing the look should preserve form edits, scroll offset, route, Sidebar state and focus. Test cold reload for a flash of the old material and check that the material stylesheet is present on first Liquid paint.

## Theme switcher proposal

The [existing switcher](../../src/NeoUI.Blazor/Components/Theme/ThemeSwitcher.razor) shows two controls named Liquid under Styles. The style chooses Luma-derived C# classes and geometry. The material activates the glass surfaces. AppProvider promotes the Default style when Liquid material is selected, but respects other explicit style selections. Choosing only the style can leave the material Classic.

- Put **Default**, **Luma** and **Liquid** visual presets at the top of Styles. Use the same tiny card, button and field over a colored strip in each preview. Indicate the active combination with a checkmark and accessible pressed state. Show **Custom** for a mixed combination.
- Apply style and material together, raising one theme change. Use the existing ThemePreset.Liquid pair and preserve the current light/dark preference, palette, font, radius and menu settings. Applying the complete stock preset directly also resets those preferences. Reserve that behavior for an explicit reset. Keep the Colors tab and light/dark control unchanged.
- Keep **Layout style** and **Surface material** as independent advanced choices. Match presets by the effective pair, including the provider's implicit Default + Liquid case. Retain the existing storage keys and read them before the first interactive render where possible.
- Leave renderer selection on Auto. Offer a link to Component Lab for comparing optical settings. Honor the existing accessibility overrides even when Liquid is selected.

Start with a vertical slice through Home, a form page, the table page and a portaled Select. Roll out the treatment through the shared layout once those cases work in both palettes. Keep the interaction policy independent from the user's theme.
