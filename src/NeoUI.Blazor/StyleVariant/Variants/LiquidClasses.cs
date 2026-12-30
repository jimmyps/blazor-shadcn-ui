namespace NeoUI.Blazor;

/// <summary>Inherit Luma's layout once. Glass optics live in material.css.</summary>
internal static class LiquidClasses
{
    public static readonly IReadOnlyDictionary<string, string> All = Build();

    private static Dictionary<string, string> Build()
    {
        var classes = new Dictionary<string, string>(LumaClasses.All)
        {
            // Match the action row height while reserving the leading indicator.
            ["Menu.CheckboxItem"] = "rounded-2xl py-2 pr-3",
            ["Menu.RadioItem"] = "rounded-2xl py-2 pr-3",
        };

        // Keep the native boxes underneath the glass. Luma's input fills,
        // shadows and thumb dimensions would compete with the material faces.
        foreach (var key in new[]
        {
            "Button.Root", "Card.Root", "Input.Root", "Textarea.Root", "SelectTrigger.Root",
            "Checkbox.Root", "RadioGroup.Item", "Slider.Root", "Slider.Handle",
            "Switch.Root", "Switch.Root.Small", "Switch.Root.Medium", "Switch.Root.Large",
            "Switch.Thumb.Small", "Switch.Thumb.Medium", "Switch.Thumb.Large",
            "SelectContent.Root", "DropdownMenu.Content", "DropdownMenu.SubContent",
            "ContextMenu.Content", "ContextMenu.SubContent", "Popover.Content",
            "Dialog.Content", "Sheet.Content", "Drawer.Content"
        })
            classes.Remove(key);

        return classes;
    }
}
