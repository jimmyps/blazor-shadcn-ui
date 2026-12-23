namespace NeoUI.Blazor;

/// <summary>Surface treatment, independent of the theme's palette, radius and density.</summary>
public enum MaterialPreset
{
    /// <summary>Use the original component styles and markup.</summary>
    Classic,
    /// <summary>Solid color with a directional bevel.</summary>
    Sculpted,
    /// <summary>Translucent CSS backdrop blur.</summary>
    Frosted,
    /// <summary>Interactive glass with progressive refraction and a CSS fallback.</summary>
    Liquid
}
