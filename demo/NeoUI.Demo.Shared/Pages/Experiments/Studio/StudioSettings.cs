using System.Globalization;
using NeoUI.Blazor;
using static NeoUI.Demo.Shared.Pages.Experiments.Studio.MaterialDefaults;

namespace NeoUI.Demo.Shared.Pages.Experiments.Studio;

// MaterialDefaults.g.cs is projected from the provider stylesheet at build time.
internal readonly record struct StudioToken(string Key, int Initial, int? Night = null);

// Slider values use the editor's display units. The provider consumes ordinary CSS tokens.
internal sealed record StudioSetting(string Key, string Label, int Initial, int Min = 0, int Max = 100,
    string Unit = "%", int? Night = null, string[]? Options = null)
{
    public StudioSetting(StudioToken token, string label, int Min = 0, int Max = 100,
        string Unit = "%", string[]? Options = null)
        : this(token.Key, label, token.Initial, Min, Max, Unit, token.Night, Options) { }

    public StudioSetting WithDefaults(StudioToken token) =>
        this with { Initial = token.Initial, Night = token.Night };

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

internal enum CardLightingPreset { Regular, Small, Unshaded }
internal enum FocusPreset { Natural, Accent, Ring }
internal enum ButtonTreatment { Adaptive, Clear, Muted }
internal enum StudioSurface { Standalone, SearchIntegrated, SearchFloating, NavPill, FloatingTools, Tooltip, HoverCard, Toast, BarStandard, BarLiquid, BarFloating, SideStandard, SideLiquid, SideFloating, Card, Solid, Elevated, Notification, CompactPopup, ContainerPopup, OverlayTriggers, EmbeddedTriggers, EmbeddedEditors, FormFields, Dialog, Alert, DialogControls, Backdrop, Sheet, SheetControls, SheetBackdrop, Drawer, DrawerControls, DrawerBackdrop, Full, Subtle, Translucent, Recessed }

internal sealed class StudioSettings
{
    private static StudioGroup Lighting(MaterialPreset preset = MaterialPreset.Liquid)
    {
        var lamp = preset switch
        {
            MaterialPreset.Frosted => Frosted.Lighting,
            MaterialPreset.Sculpted => Sculpted.Lighting,
            _ => Liquid.Lighting
        };
        var (bevel, power, shadow) = preset switch
        {
            MaterialPreset.Frosted => (Frosted.LightBevel, Frosted.LightIntensity, Frosted.ShadowIntensity),
            MaterialPreset.Sculpted => (Sculpted.LightBevel, Sculpted.LightIntensity, Sculpted.ShadowIntensity),
            _ => (Liquid.LightBevel, Liquid.LightIntensity, Liquid.ShadowIntensity)
        };
        return new("Lighting", "sun",
            new(lamp, "Lighting enabled", 0, 1, ""),
            new(Liquid.LightDirection, "Direction", 0, 360, "°"),
            new(power, "Light intensity", Unit: "ratio"),
            new(bevel, "Bevel size", 0, 24, "px"),
            new(Liquid.LightBevelDarkIntensity, "Dark bevel intensity", Unit: "ratio"),
            new(Liquid.LightBevelDarkColor, "Dark bevel color", Unit: "color"),
            new(Liquid.ShadowOffset, "Shadow offset", 0, 24, "px"),
            new(Liquid.ShadowDepth, "Shadow depth", 0, 16, "px"),
            new(shadow, "Shadow intensity", 0, 200, "ratio"));
    }

    private static readonly StudioGroup Optics = new("Refraction", "scan",
        new(Liquid.Renderer, "Renderer", Options: ["auto","webgl","css"]),
        new(Liquid.FallbackFrost, "CSS fallback frost", 0, 30, "px"),
        new(Liquid.Quality, "Quality", Options: ["auto","standard","advanced"]),
        new(Liquid.Bend, "Bend", -100, 300),
        new(Liquid.Depth, "Depth", 5, 100),
        new(Liquid.Zoom, "Resting zoom", 100, 200),
        new(Liquid.Dispersion, "Dispersion", 0, 300),
        new(Liquid.Saturation, "Saturation", 50, 180),
        new(Liquid.Squircle, "Squircle"));

    private static readonly StudioGroup Press = new("Press & stretch", "pointer",
        new(Liquid.PressStyle, "Press style", Options: ["auto","elastic","recessed"]),
        new(Liquid.PressDepth, "Recessed depth", 0, 10, "px"),
        new(Liquid.PressShadowIntensity, "Recessed shadow intensity", 0, 200, "ratio"),
        new(Liquid.PressCompression, "Compression ratio", 0, 24, "half-percent"),
        new(Liquid.PressProfile, "Input profile", Options: ["auto","mouse","touch"]),
        new(Liquid.PressTrack, "Track pointer", 0, 1, ""),
        new(Liquid.PressStretch, "Stretch", 0, 1, ""),
        new(Liquid.PressMouseGrow, "Mouse growth", 0, 24, ""),
        new(Liquid.PressTouchGrow, "Touch growth", 0, 24, ""),
        new(Liquid.PressElasticity, "Elasticity", 0, 200, ""),
        new(Liquid.PressExtension, "Extension", 0, 14, ""),
        new(Liquid.PressTravel, "Travel", 0, 16, ""),
        new(Liquid.PressRadius, "Highlight radius", 12, 120, "px"),
        new(Liquid.PressIntensity, "Highlight"),
        new(Liquid.HighlightRise, "Highlight fade in", 0, 400, "ms"),
        new(Liquid.HighlightFade, "Highlight fade out", 0, 600, "ms"),
        new(Liquid.PressHold, "Minimum hold", 0, 350, "ms"));

    private static readonly StudioGroup Lift = new("Lifted glass", "scan",
        new(Liquid.PressLens, "Change lens on elastic press", 0, 1, ""),
        new(Liquid.LiftZoom, "Lifted zoom", 100, 160),
        new(Liquid.LiftRimWidth, "Lifted rim width", 1, 18, "px"));

    private static readonly StudioGroup Selection = new("Selection motion", "move-horizontal",
        new(Liquid.NavGlassScale, "Nav glass scale", 100, 150),
        new(Liquid.NavContentScale, "Nav content scale", 200, 260, "half-percent"),
        new(Liquid.SegmentGlassScale, "Segment glass scale", 100, 150),
        new(Liquid.SegmentContentScale, "Segment content scale", 200, 260, "half-percent"),
        new(Liquid.SelectionTint, "Drag tint"),
        new(Liquid.SelectionStretch, "Maximum stretch", 0, 60, "px"),
        new(Liquid.SelectionFlex, "Flex sensitivity", 0, 200),
        new(Liquid.SelectionSpeed, "Travel speed", 40, 160),
        new(Liquid.SelectionDamping, "Damping", 50, 150),
        new(Liquid.SelectionEdge, "Edge resistance travel", 0, 32, "px"),
        new(Liquid.SelectionBounce, "Bounce"),
        new(Liquid.SelectionHold, "Minimum lift", 0, 500, "ms"));

    private static StudioGroup Editor(StudioToken radius) => new("Field shape", "rectangle-horizontal",
        new StudioSetting(radius, "Field radius", 0, 30, "px"));

    private static readonly StudioGroup Badges = new("Embedded badges", "tag",
        new(Liquid.BadgeInk with { Key = "tag-badge-ink" }, "TagInput foreground mix"),
        new(Liquid.BadgeBorder with { Key = "tag-badge-border" }, "TagInput border opacity"),
        new(Liquid.BadgeInk with { Key = "multiselect-badge-ink" }, "MultiSelect foreground mix"),
        new(Liquid.BadgeBorder with { Key = "multiselect-badge-border" }, "MultiSelect border opacity"));

    private static readonly StudioGroup Focus = new("Focus style", "scan",
        new(Liquid.EditorFocusEnabled, "Focus style enabled", 0, 1, ""),
        new("editor-focus", "Focus color", -1, Unit: "color"),
        new(Liquid.EditorFocusCaret, "Tint caret", 0, 1, ""),
        new(Liquid.EditorFocusLine, "Lower reflection", 0, 1, ""),
        new(Liquid.EditorFocusLength, "Reflection length", 10, 100),
        new(Liquid.EditorFocusThickness, "Reflection thickness", 1, 6, "px"),
        new(Liquid.EditorFocusStrength, "Reflection intensity"),
        new(Liquid.EditorFocusBloom, "Inner glow"),
        new(Liquid.EditorFocusRing, "Focus ring", 0, 1, ""),
        new(Liquid.EditorFocusWidth, "Ring width", 1, 6, "px"),
        new(Liquid.EditorFocusOffset, "Ring offset", -4, 6, "px"),
        new(Liquid.EditorFocusOpacity, "Ring opacity"),
        new(Liquid.EditorFocusGlow, "Outer glow"),
        new(Liquid.EditorFocusBlur, "Glow blur", 0, 32, "px"),
        new(Liquid.EditorFocusTint, "Surface tint"),
        new(Liquid.EditorFocusLight, "Top highlight"),
        new(Liquid.EditorFocusRise, "Focus fade in", 0, 600, "ms"),
        new(Liquid.EditorFocusFade, "Focus fade out", 0, 800, "ms"));

    // Only alternative lab treatments have sample-specific values. Full glass
    // and the Card face use the provider's own defaults independently.
    private static readonly StudioSetting FieldContrast = new(Liquid.FieldTintContrast, "Field backdrop contrast");
    private static readonly StudioSetting FieldShade = new(Liquid.FieldShade, "Field shade on near-white", 0, 20);

    private static StudioGroup[] ContainerGroups(StudioSurface surface)
    {
        var card = surface is StudioSurface.Card or StudioSurface.Notification;
        var flat = surface is StudioSurface.Translucent or StudioSurface.Recessed;
        var inset = surface == StudioSurface.Recessed;
        var fields = new List<StudioSetting> { new(Liquid.Tint, "Tint") };
        if (card) fields.Add(new(CardDefaults.Radius, "Card radius", 0, 52, "px"));
        else
        {
            fields.Add(new(Liquid.AccentTint, "Selected tint"));
            if (!flat)
            {
                fields.AddRange([FieldContrast, FieldShade]);
                fields.Add(new(Embedded.ButtonTintContrast, "Neutral button backdrop contrast"));
                fields.Add(new(Embedded.ButtonShade, "Shade on near-white backgrounds"));
            }
            fields.Add(new(Embedded.ButtonInk, "Neutral button foreground mix"));
            fields.Add(new(Liquid.EditorRadius, "Field radius", 0, 26, "px"));
            fields.Add(new(Liquid.ButtonRadius, "Button radius", 0, 24, "px"));
        }
        if (flat)
        {
            fields[0] = fields[0] with { Initial = inset ? 18 : 32, Night = inset ? 32 : 42 };
            fields.Add(new("embedded-depth", "Inset depth", inset ? 4 : 0, 0, 12, "px"));
            fields.Add(new("embedded-shadow", "Inset shadow", inset ? 24 : 0));
            fields.Add(new("embedded-highlight", "Lower highlight", inset ? 48 : 0));
            return [new("Surface", "layers", fields.ToArray()), Press];
        }
        fields.Insert(1, new(Embedded.TintContrast with { Night = null }, "Pale backdrop contrast"));
        fields.AddRange([
            new(Liquid.Frost, "Frost", 0, 12, "px"),
            new(Liquid.CrystalRim, "Crystal rim", 0, 1, ""),
            new(Liquid.RimTaper, "Taper highlights", 0, 1, ""),
            new(Liquid.RimReach, "Highlight reach", 20, 90, "°"),
            new(Liquid.RimBottomReduction, "Bottom rim reduction", 0, 75),
            new(Liquid.AdaptiveRim, "Adaptive rim", 0, 1, ""),
            new(Liquid.RimChroma, "Refracted color", 0, 200),
            new(Liquid.RimWhite, "White highlight", 0, 100, "ratio"),
            new(Liquid.RimWidth, "Rim width", 0, card ? 32 : 14, "px"),
            new(Liquid.Rim, "Rim strength"),
            new(Liquid.RimLight, "Rim light", 0, 200, "ratio"),
            new(Liquid.EdgeContrast with { Night = null }, "Boost edge contrast", 0, 1, "")
        ]);
        var group = new StudioGroup("Surface", "layers", fields.ToArray());
        StudioGroup[] groups = card ? [group, Optics, Lighting()] : [group, Optics, Lift, Lighting(), Press];
        if (card) groups = Apply(groups, CardDefaults.Apply);
        return surface switch
        {
            StudioSurface.Notification => Apply(groups, f => f.Key switch
            {
                "tint" => f with { Initial = 52, Night = 64 },
                "tint-contrast" => f with { Initial = Embedded.TintContrast.Night ?? Embedded.TintContrast.Initial },
                "rim-width" => f with { Initial = 16 },
                "lighting" => f.WithDefaults(Liquid.Lighting),
                "light-intensity" => f.WithDefaults(Liquid.LightIntensity),
                "light-bevel" or "shadow-offset" => f with { Initial = 8 },
                "shadow-intensity" => f with { Initial = 90 },
                _ => f
            }),
            StudioSurface.Subtle => Apply(groups, f =>
            {
                // The optional daytime Subtle treatment starts from the dark
                // embedded profile, with its own tint, rim and lamp power.
                var embedded = Embedded.Find(f.Key);
                return f.Key switch
                {
                    "tint" => f with { Initial = 27, Night = Embedded.Tint.Night },
                    "rim" => f with { Initial = 18, Night = Embedded.Rim.Night },
                    "light-intensity" => f with { Initial = 38 },
                    "button-ink" or "button-shade" or "button-tint-contrast" => f,
                    _ => embedded?.Night is int value ? f with { Initial = value, Night = null } : f
                };
            }),
            _ => groups
        };
    }

    private static StudioGroup[] Apply(StudioGroup[] groups, Func<StudioSetting, StudioSetting> apply) =>
        groups.Select(g => g with { Fields = g.Fields.Select(apply).ToArray() }).ToArray();

    private static StudioGroup[] OverlayGroups(StudioSurface surface)
    {
        var standard = CreateGroups(MaterialPreset.Liquid);
        if (surface is StudioSurface.OverlayTriggers or StudioSurface.EmbeddedTriggers)
        {
            var triggers = standard.Where(g => g.Name is "Surface" or "Contrast limits" or "Refraction" or "Lifted glass" or "Lighting" or "Press & stretch")
                .Select(g => g with { Fields = g.Fields.Where(f => !f.Key.StartsWith("panel-") && !f.Key.StartsWith("nav-")).ToArray() })
                .ToArray();
            if (surface == StudioSurface.EmbeddedTriggers)
                triggers[0] = triggers[0] with
                {
                    Fields = [..triggers[0].Fields.Select(f => f.Key == "tint-contrast"
                        ? new StudioSetting(Embedded.ButtonTintContrast, "Neutral button backdrop contrast") : f),
                        FieldContrast, FieldShade,
                        new(Embedded.ButtonShade, "Shade on near-white backgrounds"),
                        new(Embedded.ButtonInk, "Neutral button foreground mix")]
                };
            return triggers;
        }

        // Each popup starts with its own copy of the optics. Never bind a
        // popup to the live Card values or export the trigger's panel keys.
        var container = surface == StudioSurface.ContainerPopup;
        var card = ContainerGroups(StudioSurface.Card).ToDictionary(g => g.Name);
        var surfaceFields = card["Surface"].Fields;
        var defaults = standard.SelectMany(g => g.Fields).ToDictionary(f => f.Key);
        StudioSetting Panel(string key) => defaults["panel-" + key] with { Key = key };
        var fields = surfaceFields.Where(f => f.Key != "radius").Select(f => f.Key switch
        {
            "tint" => Panel("tint") with { Label = "Tint" },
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
            container ? card["Lighting"] : Lighting()
        ];
    }

    private static StudioGroup[] EmbeddedGroups(StudioGroup[] groups) =>
        Apply(groups, f => f.Key == "edge-contrast" ? f with { Night = null } : Embedded.Apply(f));

    private static StudioGroup[] EditorGroups(MaterialPreset preset) =>
        EmbeddedGroups(CreateGroups(preset)).Select(group => group.Name == "Surface"
            ? group with { Fields = [..group.Fields.SelectMany(f => f.Key == "tint-contrast"
                ? new[] { FieldContrast, FieldShade } : new[] { f })] }
            : group).ToArray();

    private static StudioGroup[] DialogControlGroups()
    {
        var groups = Apply(EmbeddedGroups(ContainerGroups(StudioSurface.Full)), ModalControls.Apply);
        var fields = groups[0].Fields.Select(field => field.Key switch
        {
            "field-shade" => field with { Label = "Field shade" },
            "button-shade" => field with { Label = "Neutral button shade" },
            _ => field
        }).ToList();
        fields.InsertRange(1, [
            new(ModalControls.ButtonWhite, "Neutral button white mix"),
            new(ModalControls.EditorWhite, "Field white mix")
        ]);
        groups[0] = groups[0] with { Fields = fields.ToArray() };
        var focus = Focus.Fields.ToList();
        focus.Insert(focus.FindIndex(f => f.Key == "editor-focus-tint") + 1,
            new(ModalControls.EditorFocusWhite, "Focused field white mix"));
        return [..groups, Focus with { Fields = focus.ToArray() }];
    }

    private static StudioGroup[] DialogGroups(StudioSurface surface)
    {
        var groups = ContainerGroups(StudioSurface.Card);
        groups[0] = groups[0] with { Fields = groups[0].Fields.Select(f => f.Key switch
        {
            "tint" => f.WithDefaults(Liquid.DialogTint with { Night = Liquid.DialogTint.Night ?? Liquid.DialogTint.Initial }),
            "radius" => f.WithDefaults(Liquid.DialogRadius) with { Label = "Corner radius" },
            _ => f
        }).ToArray() };
        if (surface is StudioSurface.Sheet or StudioSurface.Drawer)
        {
            var motion = new List<StudioSetting> {
                new(Liquid.DialogInset with { Key = "inset" }, "Edge inset", 0, 32, "px"),
                new(Liquid.EdgeOpen with { Key = "open" }, "Slide duration", 0, 600, "ms")
            };
            if (surface == StudioSurface.Drawer)
            {
                motion.Add(new(Liquid.DrawerSnap with { Key = "snap" }, "Snap duration", 0, 600, "ms"));
                motion.Add(new(Liquid.DrawerHandleWidth with { Key = "handle-width" }, "Handle width", 16, 120, "px"));
                motion.Add(new(Liquid.DrawerHandleHeight with { Key = "handle-height" }, "Handle thickness", 2, 10, "px"));
            }
            return [new("Layout & motion", "panels-top-left", motion.ToArray()), ..groups];
        }
        var scale = surface == StudioSurface.Alert ? Liquid.AlertScale : Liquid.DialogScale;
        return [..groups, new("Dialog motion", "panels-top-left",
            new(Liquid.DialogOpen with { Key = "open" }, "Open duration", 0, 500, "ms"),
            new(Liquid.DialogClose with { Key = "close" }, "Close duration", 0, 500, "ms"),
            new(scale with { Key = "scale" }, "Starting scale", 50, 100))];
    }

    private readonly MaterialPreset _preset;
    private readonly StudioSurface _surface;
    private readonly CardLightingPreset? _defaultLighting;
    public StudioGroup[] Groups { get; }

    public StudioSettings(MaterialPreset preset, StudioSurface surface = StudioSurface.Standalone,
        CardLightingPreset? defaultLighting = null)
    {
        _preset = preset;
        _surface = surface;
        _defaultLighting = defaultLighting;
        Groups = surface switch
        {
            StudioSurface.Standalone => CreateGroups(preset),
            StudioSurface.SearchIntegrated => [SearchMotion],
            StudioSurface.SearchFloating => [SearchMotion, .. AppBarGroups(StudioSurface.BarFloating)],
            StudioSurface.NavPill => AppBarGroups(StudioSurface.BarFloating),
            StudioSurface.FloatingTools => AppBarGroups(surface),
            StudioSurface.Tooltip => Compact(Liquid.TooltipTint, Liquid.TooltipFrost, Liquid.TooltipRadius, Liquid.TooltipRimWidth),
            StudioSurface.HoverCard => Compact(Liquid.HovercardTint, Liquid.HovercardFrost, Liquid.HovercardRadius, Liquid.HovercardRimWidth),
            StudioSurface.Toast => Compact(Liquid.ToastTint, Liquid.ToastFrost, Liquid.ToastRadius, Liquid.ToastRimWidth),
            StudioSurface.BarStandard or StudioSurface.BarLiquid or StudioSurface.BarFloating => AppBarGroups(surface),
            StudioSurface.SideStandard or StudioSurface.SideLiquid or StudioSurface.SideFloating => SidebarGroups(surface),
            StudioSurface.Solid or StudioSurface.Elevated => OpaqueCardGroups(surface == StudioSurface.Elevated),
            StudioSurface.Dialog or StudioSurface.Alert or StudioSurface.Sheet or StudioSurface.Drawer => DialogGroups(surface),
            StudioSurface.DialogControls or StudioSurface.SheetControls or StudioSurface.DrawerControls => DialogControlGroups(),
            StudioSurface.EmbeddedEditors => EditorGroups(preset),
            StudioSurface.FormFields => [Badges, ..EditorGroups(preset)],
            StudioSurface.Full or StudioSurface.Subtle or StudioSurface.Translucent or StudioSurface.Recessed =>
                [..ContainerGroups(surface), Focus],
            StudioSurface.EmbeddedTriggers => EmbeddedGroups(OverlayGroups(surface)),
            StudioSurface.Backdrop or StudioSurface.SheetBackdrop or StudioSurface.DrawerBackdrop => [new("Backdrop", "layers",
                new(Liquid.DialogScrim with { Key = "scrim" }, "Dimming", 0, 90),
                new(Liquid.DialogBlur with { Key = "blur" }, "Backdrop blur", 0, 20, "px"))],
            StudioSurface.CompactPopup or StudioSurface.ContainerPopup or StudioSurface.OverlayTriggers => OverlayGroups(surface),
            _ => ContainerGroups(surface)
        };
        _buttonFields = HasButtonFields
            ? Groups.SelectMany(g => g.Fields).Where(f => f.Key.StartsWith("button-")).ToDictionary(f => f.Key)
            : [];
        Reset(false);
        Reset(true);
    }

    private static StudioGroup SearchMotion => new("Search motion", "search",
        new(SearchDefaults.SearchOpen, "Open duration", 0, 600, "ms"),
        new(SearchDefaults.SearchClose, "Close duration", 0, 600, "ms"));

    private static StudioGroup[] Compact(StudioToken tint, StudioToken frost, StudioToken radius, StudioToken width) =>
        [new("Surface", "layers", new(tint, "Tint"), new(frost, "Frost", 0, 20, "px"),
            new(radius, "Corner radius", 0, 28, "px"), new(width, "Rim width", 0, 16, "px"))];

    private static StudioGroup[] AppBarGroups(StudioSurface surface)
    {
        if (surface == StudioSurface.BarStandard)
            return [new("Surface", "layers",
                new(BarStandard.Height, "Bar height", 48, 84, "px"),
                new("fill", "Surface color", -1, Unit: "color"),
                new(BarStandard.Tone, "Accent mix", 0, 30),
                new(BarStandard.BorderWidth, "Border width", 0, 4, "px"))];

        var toolbar = surface == StudioSurface.FloatingTools;
        var floating = toolbar || surface == StudioSurface.BarFloating;
        var fields = new List<StudioSetting> { new(floating ? BarFloating.Height : BarLiquid.Height, "Bar height", toolbar ? 44 : 48, 84, "px") };
        if (toolbar)
        {
            fields.Add(new(ToolbarFloating.ItemGap, "Action spacing", 0, 28, "px"));
            fields.Add(new(ToolbarFloating.GroupPadding, "Group side padding", 0, 20, "px"));
            fields.Add(new(ToolbarFloating.HighlightInset, "Highlight inset", 0, 8, "px"));
        }
        if (floating)
        {
            fields.Add(new(BarFloating.Inset, "Edge inset", 0, 28, "px"));
            fields.Add(new(BarFloating.Radius, "Corner radius", 0, 42, "px"));
        }
        if (toolbar) return NavigationGlass(fields, field => ToolbarFloating.Apply(BarFloating.Apply(field)));
        return NavigationGlass(fields, floating ? BarFloating.Apply : BarLiquid.Apply);
    }

    private static StudioGroup[] SidebarGroups(StudioSurface surface)
    {
        var fields = new List<StudioSetting>
        {
            new(SidebarDefaults.Width, "Sidebar width", 168, 280, "px"),
            new(SidebarDefaults.Rail, "Icon rail width", 52, 84, "px"),
            new(SidebarDefaults.ItemRadius, "Item radius", 0, 22, "px"),
            new(SidebarDefaults.Selection, "Selected item tint", 0, 45)
        };
        if (surface == StudioSurface.SideStandard)
        {
            fields.Add(new("fill", "Surface color", -1, Unit: "color"));
            fields.Add(new(SidebarStandard.Tone, "Accent mix", 0, 30));
            fields.Add(new(SidebarStandard.BorderWidth, "Border width", 0, 4, "px"));
            return [new("Surface", "layers", fields.ToArray())];
        }
        var floating = surface == StudioSurface.SideFloating;
        if (floating)
        {
            fields.Add(new(SidebarFloating.Inset, "Edge inset", 0, 24, "px"));
            fields.Add(new(SidebarFloating.Radius, "Corner radius", 0, 36, "px"));
        }
        return NavigationGlass(fields, floating ? SidebarFloating.Apply : SidebarLiquid.Apply);
    }

    private static StudioGroup[] NavigationGlass(List<StudioSetting> fields, Func<StudioSetting, StudioSetting> defaults)
    {
        var controls = CreateGroups(MaterialPreset.Liquid).Single(g => g.Name == "Surface");
        fields.AddRange(controls.Fields.Where(f => f.Key is not ("accent-tint" or "adaptive-contrast")
            && !f.Key.StartsWith("nav-") && !f.Key.StartsWith("panel-")));
        return Apply([new("Surface", "layers", fields.ToArray()), Optics, Lighting()], defaults);
    }

    // Lab-only comparisons use ordinary Card CSS. No optical renderer or
    // additional material preset is needed for these opaque treatments.
    private static StudioGroup[] OpaqueCardGroups(bool raised)
    {
        var surface = new StudioGroup("Surface", "layers",
            new("fill", "Surface color", -1, Unit: "color"),
            new("radius", "Card radius", raised ? 20 : 14, 0, 40, "px"),
            new("tone", "Accent mix", raised ? 2 : 0, 0, 25, Night: raised ? 5 : null),
            new("border-width", "Border width", 1, 0, 4, "px"),
            new("border-strength", "Border contrast", raised ? 5 : 14, Night: raised ? 9 : 18));
        if (!raised) return [surface];
        return [surface, new("Elevation", "sun",
            new("edge-light", "Top highlight", 90, Night: 12),
            new("offset", "Shadow offset", 7, 0, 24, "px"),
            new("blur", "Shadow blur", 18, 0, 48, "px"),
            new("strength", "Shadow strength", 12, Night: 35))];
    }

    // The preview and the exported class consume the same declarations.
    public string CardStyle(bool dark)
    {
        var values = Groups.SelectMany(g => g.Fields).ToDictionary(f => f.Key, f => f.Value(Read(f, dark)));
        var fill = values["fill"] == "initial" ? "var(--card)" : values["fill"];
        var shadow = _surface == StudioSurface.Elevated
            ? $"inset 0 1px rgb(255 255 255 / {values["edge-light"]}), 0 {values["offset"]} {values["blur"]} rgb(0 0 0 / {values["strength"]})"
            : "none";
        return $"background:color-mix(in srgb,var(--primary) {values["tone"]},{fill});" +
            $"border:{values["border-width"]} solid color-mix(in srgb,var(--card-foreground) {values["border-strength"]},transparent);" +
            $"border-radius:{values["radius"]};box-shadow:{shadow};";
    }

    private static StudioGroup[] CreateGroups(MaterialPreset preset) => preset switch
    {
        MaterialPreset.Liquid => [
            Focus, new("Surface", "layers",
                new(Liquid.Tint, "Tint"),
                new(Liquid.TintContrast, "Pale backdrop contrast"),
                new(Liquid.AccentTint, "Selected tint"),
                new(Liquid.Frost, "Frost", 0, 12, "px"),
                new(Liquid.CrystalRim, "Crystal rim", 0, 1, ""),
                new(Liquid.RimTaper, "Taper highlights", 0, 1, ""),
                new(Liquid.RimReach, "Highlight reach", 20, 90, "°"),
                new(Liquid.RimBottomReduction, "Bottom rim reduction", 0, 75),
                new(Liquid.AdaptiveRim, "Adaptive rim", 0, 1, ""),
                new(Liquid.RimChroma, "Refracted color", 0, 200),
                new(Liquid.RimWhite, "White highlight", 0, 100, "ratio"),
                new(Liquid.RimWidth, "Rim width", 0, 14, "px"),
                new(Liquid.NavZoom, "Navigation zoom", 100, 200),
                new(Liquid.NavRimWidth, "Navigation rim width", 0, 14, "px"),
                new(Liquid.PanelZoom, "Panel zoom", 100, 200),
                new(Liquid.PanelRimWidth, "Panel rim width", 0, 24, "px"),
                new(Liquid.Rim, "Rim strength"),
                new(Liquid.RimLight, "Rim light", 0, 200, "ratio"),
                new(Liquid.EdgeContrast, "Boost edge contrast", 0, 1, ""),
                new(Liquid.AdaptiveContrast, "Adaptive contrast", 0, 1, "")),
            new("Contrast limits", "contrast",
                new(Liquid.ContrastTint, "Minimum tint"),
                new(Liquid.ContrastHighlight, "Maximum highlight")),
            new("Track & thumb", "sliders-horizontal",
                new(Liquid.DragTint, "Raised tint"),
                new(Liquid.ThumbZoom, "Thumb zoom", 100, 160),
                new(Liquid.ThumbRimWidth, "Thumb rim width", 1, 14, "px"),
                new(Liquid.SwitchStretch, "Switch stretch", 0, 32, "px"),
                new(Liquid.SwitchSnap, "Snap speed", 40, 180),
                new(Liquid.SwitchDamping, "Switch damping", 45, 140),
                new(Liquid.ColorOn, "On transition", 0, 800, "ms"),
                new(Liquid.ColorOff, "Off transition", 0, 800, "ms"),
                new(Liquid.SliderLift, "Slider lift", 0, 22, "px"),
                new(Liquid.SliderStretch, "Slider stretch", 0, 20, "px"),
                new(Liquid.SliderTicks, "Tick opacity"),
                new(Liquid.ShowValue, "Show value", 0, 1, ""),
                new(Liquid.ValueZoom, "Value zoom", 100, 150),
                new(Liquid.ThumbFlex, "Flex strength", 0, 200),
                new(Liquid.ThumbBounce, "Size bounce", 0, 60),
                new(Liquid.ThumbOptics, "Optical speed", 50, 200),
                new(Liquid.ThumbHold, "Minimum lift", 0, 500, "ms")),
            new("Tabs & choices", "list-checks",
                new(Liquid.TabGlassScale, "Tab glass scale", 100, 150),
                new(Liquid.TabContentScale, "Tab content scale", 200, 260, "half-percent"),
                new(Liquid.GroupRadius, "Group radius", 0, 30, "px"),
                new(Liquid.ChoiceSize, "Choice size", 16, 32, "px"),
                new(Liquid.CheckRadius, "Checkbox radius", 0, 16, "px")),
            new("Panel motion", "panels-top-left",
                new(Liquid.PanelRadius, "Corner radius", 0, 36, "px"),
                new(Liquid.PanelTint with { Night = Liquid.PanelTint.Night ?? Liquid.PanelTint.Initial }, "Panel tint"),
                new(Liquid.PanelOpen, "Open duration", 0, 500, "ms"),
                new(Liquid.PanelClose, "Close duration", 0, 500, "ms")),
            Selection, Editor(Liquid.EditorRadius), Optics, Lift, Lighting(), Press],
        // Preserve the experimental Frosted night tint unique to this sample.
        MaterialPreset.Frosted => [
            new("Surface", "layers",
                new(Frosted.Tint with { Night = 82 }, "Tint"),
                new(Frosted.AccentTint, "Selected tint"),
                new(Frosted.Frost, "Frost", 0, 30, "px"),
                new(Frosted.Saturation, "Saturation", 50, 180),
                new(Frosted.Rim, "Rim strength"),
                new(Frosted.HoverTint, "Hover tint"),
                new(Frosted.PressedTint, "Pressed tint"),
                new(Frosted.Fade, "Fade", 0, 400, "ms")),
            Editor(Frosted.EditorRadius), Lighting(preset)],
        MaterialPreset.Sculpted => [Lighting(preset), Editor(Sculpted.EditorRadius),
            new("Press", "pointer", new StudioSetting(Sculpted.Pressed, "Brightness", 50, 110, "ratio"))],
        _ => []
    };

    // Lighting size is independent of tint, lamp power and direction. Compare
    // the live values so a manual adjustment never leaves a stale selection.
    private static readonly (StudioToken Regular, StudioToken Small)[] LightingSizes =
    [
        (CardDefaults.LightBevel, SmallCardLighting.LightBevel),
        (Liquid.LightBevelDarkIntensity, SmallCardLighting.LightBevelDarkIntensity),
        (CardDefaults.ShadowDepth, SmallCardLighting.ShadowDepth),
        (CardDefaults.ShadowIntensity, SmallCardLighting.ShadowIntensity)
    ];

    private static readonly HashSet<string> LightingSizeKeys = LightingSizes.Select(pair => pair.Regular.Key).ToHashSet();

    public CardLightingPreset? CardLighting(bool dark)
    {
        if (_surface != StudioSurface.Card) return null;
        var shade = Liquid.LightBevelDarkIntensity;
        if (Read(shade.Key, shade.Initial, dark) == UnshadedCardBevel.LightBevelDarkIntensity.Initial)
            return CardLightingPreset.Unshaded;
        bool regular = true, small = true;
        foreach (var (standard, compact) in LightingSizes)
        {
            var value = Read(standard.Key, standard.Initial, dark);
            regular &= value == standard.Initial;
            small &= value == compact.Initial;
        }
        if (regular) return CardLightingPreset.Regular;
        if (small) return CardLightingPreset.Small;
        return null;
    }

    public void ChooseCardLighting(CardLightingPreset preset, bool dark)
    {
        var values = dark ? _night : _day;
        if (preset == CardLightingPreset.Unshaded)
        {
            var shade = UnshadedCardBevel.LightBevelDarkIntensity;
            values[shade.Key] = shade.Initial;
            return;
        }
        foreach (var (standard, compact) in LightingSizes)
            values[standard.Key] = preset == CardLightingPreset.Small ? compact.Initial : standard.Initial;
    }

    // Presets change the focus cues only. Keep individually tuned colors,
    // surface lighting, reflection geometry and timing in the active profile.
    public FocusPreset? CurrentFocus(bool dark)
    {
        bool On(StudioToken token) => Read(token.Key, token.Initial, dark) != 0;
        if (!On(Liquid.EditorFocusEnabled) || !On(Liquid.EditorFocusCaret)) return null;
        return (On(Liquid.EditorFocusLine), On(Liquid.EditorFocusRing)) switch
        {
            (false, false) => FocusPreset.Natural,
            (true, false) => FocusPreset.Accent,
            (false, true) => FocusPreset.Ring,
            _ => null
        };
    }

    public void ChooseFocus(FocusPreset preset, bool dark)
    {
        var values = dark ? _night : _day;
        values[Liquid.EditorFocusEnabled.Key] = 1;
        values[Liquid.EditorFocusCaret.Key] = 1;
        values[Liquid.EditorFocusLine.Key] = preset == FocusPreset.Accent ? 1 : 0;
        values[Liquid.EditorFocusRing.Key] = preset == FocusPreset.Ring ? 1 : 0;
    }

    // Embedded profiles expose individual sliders. Treat the choices as
    // presets for just those three tokens, leaving all other edits intact.
    public static readonly ButtonTreatment[] ButtonTreatments = Enum.GetValues<ButtonTreatment>();
    // Adaptive follows this surface's initial slider values, including the
    // stronger resting shade inherited by dialogs and edge panels.
    private static readonly StudioToken[] Adaptive = [Embedded.ButtonInk, Embedded.ButtonShade, Embedded.ButtonTintContrast];
    private static readonly StudioToken[] ModalAdaptive = [Embedded.ButtonInk, ModalControls.ButtonShade, Embedded.ButtonTintContrast];
    private static readonly StudioToken[] Clear = [ClearButtons.ButtonInk, ClearButtons.ButtonShade, ClearButtons.ButtonTintContrast];
    private static readonly StudioToken[] Muted = [MutedButtons.ButtonInk, MutedButtons.ButtonShade, MutedButtons.ButtonTintContrast];
    private StudioToken[] Tokens(ButtonTreatment treatment) => treatment switch
    {
        ButtonTreatment.Clear => Clear,
        ButtonTreatment.Muted => Muted,
        _ when _surface is StudioSurface.DialogControls or StudioSurface.SheetControls or StudioSurface.DrawerControls => ModalAdaptive,
        _ => Adaptive
    };

    private bool HasButtonFields => _surface is StudioSurface.Full or StudioSurface.Subtle or StudioSurface.EmbeddedTriggers
        or StudioSurface.DialogControls or StudioSurface.SheetControls or StudioSurface.DrawerControls;
    private ButtonTreatment _standaloneButtons;
    public ButtonTreatment? Buttons
    {
        get
        {
            if (!HasButtonFields) return _standaloneButtons;
            foreach (var choice in ButtonTreatments)
                if (Tokens(choice).All(token => Read(_buttonFields[token.Key], false) == token.Initial))
                    return choice;
            return null;
        }
    }

    public void ChooseButtons(ButtonTreatment treatment)
    {
        if (!HasButtonFields)
        {
            _standaloneButtons = treatment;
            return;
        }
        foreach (var token in Tokens(treatment)) _day[token.Key] = token.Initial;
    }

    private readonly Dictionary<string, StudioSetting> _buttonFields;
    private readonly Dictionary<string, int> _day = new();
    // A missing override follows the live light value, including after a light edit.
    private readonly Dictionary<string, int> _night = new();
    public bool Overrides(StudioSetting field) => _night.ContainsKey(field.Key);
    private int Read(string key, int initial, bool dark) => dark && _night.TryGetValue(key, out var value)
        ? value : _day.GetValueOrDefault(key, initial);
    public int Read(StudioSetting field, bool dark) => Read(field.Key, field.Initial, dark);

    public void Set(StudioSetting field, bool dark, int value) =>
        (dark ? _night : _day)[field.Key] = value;

    public void Inherit(StudioSetting field) => _night.Remove(field.Key);
    public void UseLight() => _night.Clear();

    public void Reset(bool dark)
    {
        if (!dark)
        {
            _day.Clear();
            _standaloneButtons = ButtonTreatment.Adaptive;
            if (_defaultLighting is { } lighting) ChooseCardLighting(lighting, false);
            return;
        }
        _night.Clear();
        foreach (var field in Groups.SelectMany(g => g.Fields))
            if (field.Night is int value) _night[field.Key] = value;
    }

    public string Variables(bool dark, bool overridesOnly = false, CardLightingPreset? lightingClass = null)
    {
        var prefix = _surface switch
        {
            StudioSurface.BarStandard or StudioSurface.BarLiquid or StudioSurface.BarFloating
                or StudioSurface.SearchIntegrated or StudioSurface.SearchFloating or StudioSurface.NavPill or StudioSurface.FloatingTools => "appbar",
            StudioSurface.SideStandard or StudioSurface.SideLiquid or StudioSurface.SideFloating => "sidebar",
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
        return baseline + string.Join("", Groups.Where(g => !dark || g != Badges).SelectMany(g => g.Fields)
            // Preview the provider class directly. CSS export always includes the resolved numbers.
            .Where(f => !overridesOnly || Overrides(f))
            .Where(f => lightingClass switch
            {
                null => true,
                CardLightingPreset.Unshaded => f.Key != UnshadedCardBevel.LightBevelDarkIntensity.Key,
                _ => !LightingSizeKeys.Contains(f.Key)
            })
            // A theme color resolves at the field, including inside a dark subtree.
            .Where(f => !f.Color || Read(f, dark) >= 0 || (dark && Overrides(f)))
            .Select(f => $"--neo-{prefix}-{f.Key}:{f.Value(Read(f, dark))};"));
    }
}
