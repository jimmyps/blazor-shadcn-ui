using System.Globalization;
using NeoUI.Blazor;

namespace NeoUI.Demo.Shared.Pages.Experiments.Studio;

// Slider values use the editor's display units. The provider consumes ordinary CSS tokens.
internal sealed record StudioSetting(string Key, string Label, int Initial, int Min = 0, int Max = 100,
    string Unit = "%", int? Night = null, string[]? Options = null)
{
    public bool Color => Unit == "color";
    public bool Switch => Max == 1 && Options is null;
    public string SliderValue(int n) => (Unit == "half-percent" ? n / 2m : n).ToString(CultureInfo.InvariantCulture);
    public int Parse(object? value) => Color
        ? int.Parse(((string)value!)[1..], NumberStyles.HexNumber, CultureInfo.InvariantCulture)
        : Unit == "half-percent"
        ? (int)(Convert.ToDecimal(value, CultureInfo.InvariantCulture) * 2) : Convert.ToInt32(value);
    public string Value(int n) => Options is not null ? Options[n] : Unit switch
    {
        "color" => n < 0 ? "initial" : $"#{n:x6}",
        "half-percent" => SliderValue(n) + "%",
        "ratio" => (n / 100m).ToString(CultureInfo.InvariantCulture),
        "°" => $"{n}deg",
        _ => $"{n}{Unit}"
    };
    public string Display(int n) => Unit switch { "half-percent" => Value(n), "ratio" => $"{n}%", _ => $"{n}{Unit}" };
}

internal sealed record StudioGroup(string Name, string Icon, params StudioSetting[] Fields);

internal enum StudioSurface { Standalone, Card, Notification, CompactPopup, ContainerPopup, OverlayTriggers, EmbeddedTriggers, EmbeddedEditors, Dialog, Alert, DialogControls, Backdrop, Sheet, SheetControls, SheetBackdrop, Drawer, DrawerControls, DrawerBackdrop, Full, Subtle, Translucent, Recessed }

internal sealed class StudioSettings
{
    private static StudioGroup Lighting(bool enabled, bool liquid = false) => new("Lighting", "sun",
        new("lighting", "Lighting enabled", enabled ? 1 : 0, 0, 1, "", Night: liquid ? 0 : null),
        new("light-direction", "Direction", 315, 0, 360, "°"),
        new("light-intensity", "Light intensity", 70, Unit: "ratio", Night: liquid ? 50 : null),
        new("light-bevel", "Bevel size", liquid ? 3 : 4, 0, 24, "px"),
        new("shadow-offset", "Shadow offset", 4, 0, 24, "px"),
        new("shadow-depth", "Shadow depth", 4, 0, 16, "px"),
        new("shadow-intensity", "Shadow intensity", liquid ? 53 : 100, 0, 200, "ratio"));

    private static readonly StudioGroup Optics = new("Refraction", "scan",
        new("renderer", "Renderer", 0, Options: ["auto","webgl","css"]),
        new("fallback-frost", "CSS fallback frost", 14, 0, 30, "px"),
        new("quality", "Quality", 0, Options: ["auto","standard","advanced"]),
        new("bend", "Bend", 200, -100, 300),
        new("depth", "Depth", 55, 5, 100),
        new("zoom", "Resting zoom", 150, 100, 200),
        new("dispersion", "Dispersion", 140, 0, 300),
        new("saturation", "Saturation", 120, 50, 180),
        new("squircle", "Squircle", 0));

    private static readonly StudioGroup Press = new("Press & stretch", "pointer",
        new("press-style", "Press style", 0, Options: ["auto","elastic","recessed"]),
        new("press-depth", "Recessed depth", 4, 0, 10, "px"),
        new("press-shadow-intensity", "Recessed shadow intensity", 100, 0, 200, "ratio"),
        new("press-compression", "Compression ratio", 8, 0, 24, "half-percent"),
        new("press-profile", "Input profile", 0, Options: ["auto","mouse","touch"]),
        new("press-track", "Track pointer", 1, 0, 1, ""),
        new("press-stretch", "Stretch", 1, 0, 1, ""),
        new("press-mouse-grow", "Mouse growth", 6, 0, 24, ""),
        new("press-touch-grow", "Touch growth", 15, 0, 24, ""),
        new("press-elasticity", "Elasticity", 100, 0, 200, ""),
        new("press-extension", "Extension", 6, 0, 14, ""),
        new("press-travel", "Travel", 8, 0, 16, ""),
        new("press-radius", "Highlight radius", 64, 12, 120, "px"),
        new("press-intensity", "Highlight", 72, Night: 30),
        new("highlight-rise", "Highlight fade in", 110, 0, 400, "ms"),
        new("highlight-fade", "Highlight fade out", 240, 0, 600, "ms"),
        new("press-hold", "Minimum hold", 80, 0, 350, "ms"));

    private static readonly StudioGroup Lift = new("Lifted glass", "scan",
        new("press-lens", "Change lens on elastic press", 0, 0, 1, ""),
        new("lift-zoom", "Lifted zoom", 122, 100, 160),
        new("lift-rim-width", "Lifted rim width", 10, 1, 18, "px"));

    private static readonly StudioGroup Selection = new("Selection motion", "move-horizontal",
        new("nav-glass-scale", "Nav glass scale", 120, 100, 150),
        new("nav-content-scale", "Nav content scale", 229, 200, 260, "half-percent"),
        new("segment-glass-scale", "Segment glass scale", 120, 100, 150),
        new("segment-content-scale", "Segment content scale", 229, 200, 260, "half-percent"),
        new("selection-tint", "Drag tint", 2),
        new("selection-stretch", "Maximum stretch", 34, 0, 60, "px"),
        new("selection-flex", "Flex sensitivity", 100, 0, 200),
        new("selection-speed", "Travel speed", 100, 40, 160),
        new("selection-damping", "Damping", 100, 50, 150),
        new("selection-edge", "Edge resistance travel", 14, 0, 32, "px"),
        new("selection-bounce", "Bounce", 38),
        new("selection-hold", "Minimum lift", 220, 0, 500, "ms"));

    private static readonly StudioGroup Editor = new("Field shape", "rectangle-horizontal",
        new StudioSetting("editor-radius", "Field radius", 14, 0, 30, "px"));

    private static readonly StudioGroup Focus = new("Focus style", "scan",
        new("editor-focus-enabled", "Focus style enabled", 1, 0, 1, ""),
        new("editor-focus", "Focus color", -1, Unit: "color"),
        new("editor-focus-caret", "Tint caret", 1, 0, 1, ""),
        new("editor-focus-line", "Lower reflection", 1, 0, 1, ""),
        new("editor-focus-length", "Reflection length", 100, 10, 100),
        new("editor-focus-thickness", "Reflection thickness", 2, 1, 6, "px"),
        new("editor-focus-strength", "Reflection intensity", 60),
        new("editor-focus-bloom", "Inner glow", 5),
        new("editor-focus-ring", "Focus ring", 0, 0, 1, ""),
        new("editor-focus-width", "Ring width", 2, 1, 6, "px"),
        new("editor-focus-offset", "Ring offset", 2, -4, 6, "px"),
        new("editor-focus-opacity", "Ring opacity", 85),
        new("editor-focus-glow", "Outer glow", 36),
        new("editor-focus-blur", "Glow blur", 12, 0, 32, "px"),
        new("editor-focus-tint", "Surface tint", 50),
        new("editor-focus-light", "Top highlight", 47),
        new("editor-focus-rise", "Focus fade in", 211, 0, 600, "ms"),
        new("editor-focus-fade", "Focus fade out", 240, 0, 800, "ms"));

    // Each treatment owns a light profile and sparse dark overrides. The two
    // inexpensive treatments use the ordinary CSS renderer with zero blur.
    private static StudioGroup[] ContainerGroups(StudioSurface surface)
    {
        var notification = surface == StudioSurface.Notification;
        var container = surface == StudioSurface.Card;
        var card = notification || container;
        var subtle = surface == StudioSurface.Subtle;
        var full = surface == StudioSurface.Full;
        var flat = surface is StudioSurface.Translucent or StudioSurface.Recessed;
        var inset = surface == StudioSurface.Recessed;
        var (day, night) = surface switch
        {
            StudioSurface.Card => (60, 68),
            StudioSurface.Notification => (52, 64),
            StudioSurface.Subtle => (27, 36),
            StudioSurface.Translucent => (32, 42),
            StudioSurface.Recessed => (18, 32),
            _ => (35, 58)
        };
        var fields = new List<StudioSetting> { new("tint", "Tint", day, Night:night) };
        if (card) fields.Add(new("radius", "Card radius", 28, 0, 52, "px"));
        else
        {
            fields.Add(new("accent-tint", "Selected tint", 70));
            fields.Add(new("editor-radius", "Field radius", 14, 0, 26, "px"));
            fields.Add(new("button-radius", "Button radius", 22, 0, 24, "px"));
        }
        if (flat)
        {
            fields.Add(new("embedded-depth", "Inset depth", inset ? 4 : 0, 0, 12, "px"));
            fields.Add(new("embedded-shadow", "Inset shadow", inset ? 24 : 0));
            fields.Add(new("embedded-highlight", "Lower highlight", inset ? 48 : 0));
            return [new("Surface", "layers", fields.ToArray()), Press];
        }
        fields.Insert(1, new("tint-contrast", "Pale backdrop contrast", container ? 80 : full ? 15 : 75));
        fields.AddRange([
            new("frost", "Frost", card ? 9 : subtle ? 2 : 4, 0, 12, "px"),
            new("crystal-rim", "Crystal rim", 1, 0, 1, ""),
            new("rim-taper", "Taper highlights", 1, 0, 1, ""),
            new("rim-reach", "Highlight reach", full ? 90 : 80, 20, 90, "°"),
            new("rim-bottom-reduction", "Bottom rim reduction", 20, 0, 75),
            new("adaptive-rim", "Adaptive rim", 1, 0, 1, ""),
            new("rim-chroma", "Refracted color", 100, 0, 200),
            new("rim-white", "White highlight", 32, 0, 100, "ratio"),
            new("rim-width", "Rim width", notification ? 16 : card ? 12 : subtle ? 4 : 10, 0, card ? 32 : 14, "px"),
            new("rim", "Rim strength", subtle ? 18 : 35, Night: subtle ? 16 : 32),
            new("rim-light", "Rim light", subtle ? 75 : full ? 140 : 120, 0, 200, "ratio"),
            new("edge-contrast", "Boost edge contrast", 1, 0, 1, "")
        ]);
        var lighting = Lighting(container, liquid: true);
        var optics = Optics with { Fields = Optics.Fields.Select(f => f.Key switch
        {
            "bend" when !full => f with { Initial = subtle ? 85 : 170 },
            "zoom" when card || subtle => f with { Initial = 100 },
            _ => f
        }).ToArray() };
        if (subtle || card)
            lighting = lighting with { Fields = lighting.Fields.Select(f => f.Key switch
            {
                "light-intensity" => f with { Initial = container ? 89 : subtle ? 38 : 70 },
                "light-bevel" => f with { Initial = container ? 6 : notification ? 8 : 2 },
                "shadow-depth" => f with { Initial = card ? 12 : 2 },
                "shadow-offset" => f with { Initial = container ? 22 : notification ? 8 : 2 },
                "shadow-intensity" => f with { Initial = container ? 30 : notification ? 90 : 25 },
                _ => f
            }).ToArray() };
        var surfaceGroup = new StudioGroup("Surface", "layers", fields.ToArray());
        return card ? [surfaceGroup, optics, lighting] : [surfaceGroup, optics, Lift, lighting, Press];
    }

    private static readonly StudioSetting OverlayTint = new("tint", "Tint", 80, Night: 80);

    private static StudioGroup[] OverlayGroups(StudioSurface surface)
    {
        var standard = CreateGroups(MaterialPreset.Liquid);
        if (surface == StudioSurface.OverlayTriggers)
            return standard.Where(g => g.Name is "Surface" or "Contrast limits" or "Refraction" or "Lifted glass" or "Lighting" or "Press & stretch")
                .Select(g => g with { Fields = g.Fields.Where(f => !f.Key.StartsWith("panel-") && !f.Key.StartsWith("nav-")).ToArray() })
                .ToArray();

        // Each popup starts with its own copy of the optics. Never bind a
        // popup to the live Card values or export the trigger's panel keys.
        var container = surface == StudioSurface.ContainerPopup;
        var card = ContainerGroups(StudioSurface.Card).ToDictionary(g => g.Name);
        var surfaceFields = card["Surface"].Fields;
        var defaults = standard.SelectMany(g => g.Fields).ToDictionary(f => f.Key);
        StudioSetting Panel(string key) => defaults["panel-" + key] with { Key = key };
        var fields = surfaceFields.Where(f => f.Key != "radius").Select(f => f.Key switch
        {
            "tint" => OverlayTint,
            _ when container => f,
            "rim-width" => Panel(f.Key),
            _ => defaults[f.Key]
        }).ToArray();
        var radius = container ? surfaceFields.Single(f => f.Key == "radius") with { Label = "Corner radius" } : Panel("radius");
        var optics = Optics with { Fields = Optics.Fields.Select(f => f.Key == "zoom" ? Panel("zoom") : f).ToArray() };
        return [
            new("Surface", "layers", fields),
            new("Panel motion", "panels-top-left", radius, Panel("open"), Panel("close")),
            container ? card["Refraction"] : optics,
            container ? card["Lighting"] : Lighting(false, liquid: true)
        ];
    }

    // Keep each sample's light defaults and field list. Only pin the dark
    // values that distinguish Subtle glass so other fields still inherit edits.
    private static StudioGroup[] WithSubtleNight(StudioGroup[] groups)
    {
        var subtle = ContainerGroups(StudioSurface.Subtle).SelectMany(g => g.Fields)
            .ToDictionary(f => f.Key, f => f.Night ?? f.Initial);
        return groups.Select(group => group with
        {
            Fields = group.Fields.Select(f => subtle.TryGetValue(f.Key, out var value) && value != (f.Night ?? f.Initial)
                ? f with { Night = value } : f).ToArray()
        }).ToArray();
    }

    private static StudioGroup[] DialogControlGroups()
    {
        var groups = WithSubtleNight(ContainerGroups(StudioSurface.Full));
        var fields = groups[0].Fields.Select(f => f.Key == "rim" ? f with { Night = 22 } : f).ToList();
        fields.InsertRange(1, [
            new("button-white", "Neutral button white mix", 0, Night: 32),
            new("editor-white", "Field white mix", 0, Night: 18)
        ]);
        groups[0] = groups[0] with { Fields = fields.ToArray() };
        var focus = Focus.Fields.ToList();
        focus.Insert(focus.FindIndex(f => f.Key == "editor-focus-tint") + 1,
            new("editor-focus-white", "Focused field white mix", 0, Night: 8));
        return [..groups, Focus with { Fields = focus.ToArray() }];
    }

    private static StudioGroup[] DialogGroups(StudioSurface surface)
    {
        var groups = ContainerGroups(StudioSurface.Card);
        groups[0] = groups[0] with { Fields = groups[0].Fields.Select(f => f.Key switch
        {
            "tint" => OverlayTint,
            "radius" => f with { Label = "Corner radius" },
            _ => f
        }).ToArray() };
        if (surface is StudioSurface.Sheet or StudioSurface.Drawer)
        {
            var motion = new List<StudioSetting> {
                new("inset", "Edge inset", 10, 0, 32, "px"),
                new("open", "Slide duration", 280, 0, 600, "ms")
            };
            if (surface == StudioSurface.Drawer)
            {
                motion.Add(new("snap", "Snap duration", 300, 0, 600, "ms"));
                motion.Add(new("handle-width", "Handle width", 42, 16, 120, "px"));
                motion.Add(new("handle-height", "Handle thickness", 5, 2, 10, "px"));
            }
            return [new("Layout & motion", "panels-top-left", motion.ToArray()), ..groups];
        }
        return [..groups, new("Entry motion", "panels-top-left",
            new("open", "Open duration", 200, 0, 500, "ms"),
            new("scale", "Starting scale", 96, 85, 100))];
    }

    private readonly MaterialPreset _preset;
    private readonly StudioSurface _surface;
    public StudioGroup[] Groups { get; }

    public StudioSettings(MaterialPreset preset, StudioSurface surface = StudioSurface.Standalone)
    {
        _preset = preset;
        _surface = surface;
        Groups = surface switch
        {
            StudioSurface.Standalone => CreateGroups(preset),
            StudioSurface.Dialog or StudioSurface.Alert or StudioSurface.Sheet or StudioSurface.Drawer => DialogGroups(surface),
            StudioSurface.DialogControls or StudioSurface.SheetControls or StudioSurface.DrawerControls => DialogControlGroups(),
            StudioSurface.EmbeddedEditors => WithSubtleNight(CreateGroups(preset)),
            StudioSurface.EmbeddedTriggers => WithSubtleNight(OverlayGroups(StudioSurface.OverlayTriggers)),
            StudioSurface.Backdrop or StudioSurface.SheetBackdrop or StudioSurface.DrawerBackdrop => [new("Backdrop", "layers",
                new("scrim", "Dimming", 28, 0, 90, Night: 40),
                new("blur", "Backdrop blur", 2, 0, 20, "px"))],
            StudioSurface.CompactPopup or StudioSurface.ContainerPopup or StudioSurface.OverlayTriggers => OverlayGroups(surface),
            _ => ContainerGroups(surface)
        };
        Reset(true);
    }

    private static StudioGroup[] CreateGroups(MaterialPreset preset) => preset switch
    {
        MaterialPreset.Liquid => [
            Focus, new("Surface", "layers",
                new("tint", "Tint", 35, Night: 58),
                new("tint-contrast", "Pale backdrop contrast", 90),
                new("accent-tint", "Selected tint", 70),
                new("frost", "Frost", 4, 0, 12, "px"),
                new("crystal-rim", "Crystal rim", 1, 0, 1, ""),
                new("rim-taper", "Taper highlights", 1, 0, 1, ""),
                new("rim-reach", "Highlight reach", 90, 20, 90, "°"),
                new("rim-bottom-reduction", "Bottom rim reduction", 20, 0, 75),
                new("adaptive-rim", "Adaptive rim", 1, 0, 1, ""),
                new("rim-chroma", "Refracted color", 100, 0, 200),
                new("rim-white", "White highlight", 32, 0, 100, "ratio"),
                new("rim-width", "Rim width", 10, 0, 14, "px"),
                new("nav-zoom", "Navigation zoom", 110, 100, 200),
                new("nav-rim-width", "Navigation rim width", 10, 0, 14, "px"),
                new("panel-zoom", "Panel zoom", 100, 100, 200),
                new("panel-rim-width", "Panel rim width", 10, 0, 24, "px"),
                new("rim", "Rim strength", 35, Night: 32),
                new("rim-light", "Rim light", 140, 0, 200, "ratio"),
                new("edge-contrast", "Boost edge contrast", 1, 0, 1, "", Night: 1),
                new("adaptive-contrast", "Adaptive contrast", 0, 0, 1, "")),
            new("Contrast limits", "contrast",
                new("contrast-tint", "Minimum tint", 52, Night: 80),
                new("contrast-highlight", "Maximum highlight", 100, Night: 16)),
            new("Track & thumb", "sliders-horizontal",
                new("drag-tint", "Raised tint", 2),
                new("thumb-zoom", "Thumb zoom", 120, 100, 160),
                new("thumb-rim-width", "Thumb rim width", 8, 1, 14, "px"),
                new("switch-stretch", "Switch stretch", 21, 0, 32, "px"),
                new("switch-snap", "Snap speed", 100, 40, 180),
                new("switch-damping", "Switch damping", 85, 45, 140),
                new("color-on", "On transition", 380, 0, 800, "ms"),
                new("color-off", "Off transition", 250, 0, 800, "ms"),
                new("slider-lift", "Slider lift", 14, 0, 22, "px"),
                new("slider-stretch", "Slider stretch", 12, 0, 20, "px"),
                new("slider-ticks", "Tick opacity", 46),
                new("show-value", "Show value", 0, 0, 1, ""),
                new("value-zoom", "Value zoom", 120, 100, 150),
                new("thumb-flex", "Flex strength", 100, 0, 200),
                new("thumb-bounce", "Size bounce", 38, 0, 60),
                new("thumb-optics", "Optical speed", 100, 50, 200),
                new("thumb-hold", "Minimum lift", 220, 0, 500, "ms")),
            new("Tabs & choices", "list-checks",
                new("tab-glass-scale", "Tab glass scale", 120, 100, 150),
                new("tab-content-scale", "Tab content scale", 229, 200, 260, "half-percent"),
                new("group-radius", "Group radius", 16, 0, 30, "px"),
                new("choice-size", "Choice size", 22, 16, 32, "px"),
                new("check-radius", "Checkbox radius", 7, 0, 16, "px")),
            new("Panel motion", "panels-top-left",
                new("panel-radius", "Corner radius", 19, 0, 36, "px"),
                OverlayTint with { Key = "panel-tint", Label = "Panel tint" },
                new("panel-open", "Open duration", 240, 0, 500, "ms"),
                new("panel-close", "Close duration", 180, 0, 500, "ms")),
            Selection, Editor, Optics, Lift, Lighting(false, liquid: true), Press],
        MaterialPreset.Frosted => [
            new("Surface", "layers",
                new("tint", "Tint", 76, Night: 82),
                new("accent-tint", "Selected tint", 88),
                new("frost", "Frost", 14, 0, 30, "px"),
                new("saturation", "Saturation", 120, 50, 180),
                new("rim", "Rim strength", 40),
                new("hover-tint", "Hover tint", 88),
                new("pressed-tint", "Pressed tint", 96),
                new("fade", "Fade", 140, 0, 400, "ms")),
            Editor, Lighting(false)],
        MaterialPreset.Sculpted => [Lighting(true), Editor,
            new("Press", "pointer", new StudioSetting("pressed", "Brightness", 94, 50, 110, "ratio"))],
        _ => []
    };

    private readonly Dictionary<string, int> _day = new();
    // A missing override follows the live light value, including after a light edit.
    private readonly Dictionary<string, int> _night = new();
    public bool Overrides(StudioSetting field) => _night.ContainsKey(field.Key);
    public int Read(StudioSetting field, bool dark) => dark && _night.TryGetValue(field.Key, out var value)
        ? value : _day.GetValueOrDefault(field.Key, field.Initial);

    public void Set(StudioSetting field, bool dark, int value) =>
        (dark ? _night : _day)[field.Key] = value;

    public void Inherit(StudioSetting field) => _night.Remove(field.Key);
    public void UseLight() => _night.Clear();

    public void Reset(bool dark)
    {
        if (!dark) { _day.Clear(); return; }
        _night.Clear();
        foreach (var field in Groups.SelectMany(g => g.Fields))
            if (field.Night is int value) _night[field.Key] = value;
    }

    public string Variables(bool dark, bool overridesOnly = false)
    {
        var prefix = _surface switch
        {
            StudioSurface.Card or StudioSurface.Notification => "liquid-card",
            StudioSurface.CompactPopup or StudioSurface.ContainerPopup => "liquid-panel",
            StudioSurface.Dialog or StudioSurface.Backdrop => "liquid-dialog",
            StudioSurface.Alert => "liquid-alert",
            StudioSurface.Sheet or StudioSurface.SheetBackdrop => "liquid-sheet",
            StudioSurface.Drawer or StudioSurface.DrawerBackdrop => "liquid-drawer",
            StudioSurface.SheetControls => "liquid-sheet-control",
            StudioSurface.DrawerControls => "liquid-drawer-control",
            StudioSurface.DialogControls => "liquid-dialog-control",
            _ => _preset.ToString().ToLowerInvariant()
        };
        var flat = _surface is StudioSurface.Translucent or StudioSurface.Recessed;
        var baseline = flat && !overridesOnly
            ? "--neo-liquid-renderer:css;--neo-liquid-embedded-backdrop:none;--neo-liquid-lighting:0;--neo-liquid-crystal-rim:0;"
            : "";
        return baseline + string.Join("", Groups.SelectMany(g => g.Fields)
            .Where(f => !overridesOnly || Overrides(f))
            // A theme color resolves at the field, including inside a dark subtree.
            .Where(f => !f.Color || Read(f, dark) >= 0 || (dark && Overrides(f)))
            .Select(f => $"--neo-{prefix}-{f.Key}:{f.Value(Read(f, dark))};"));
    }
}
