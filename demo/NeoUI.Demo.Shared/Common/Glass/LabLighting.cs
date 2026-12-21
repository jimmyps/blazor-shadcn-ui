namespace NeoUI.Demo.Shared.Common.Glass;

public sealed record LabLighting(bool Enabled = false, int Direction = 315, int Intensity = 70,
    int BevelSize = 4, int ShadowOffset = 4, int ShadowDepth = 4, int ShadowIntensity = 100)
{
    internal string EnabledAttribute => Enabled ? "true" : "false";

    internal string CssVariables
    {
        get
        {
            var bearing = ((Direction % 360) + 360) % 360;
            var radians = bearing * Math.PI / 180;
            // The cast shadow and the inset highlight offsets point away from the lamp.
            return FormattableString.Invariant($"--neo-angle:{bearing}deg;--neo-away-x:{-Math.Sin(radians):F5};--neo-away-y:{Math.Cos(radians):F5};--neo-power:{Math.Clamp(Intensity, 0, 100) / 100.0:F2};--neo-bevel:{Math.Clamp(BevelSize, 0, 24)}px;--neo-offset:{Math.Clamp(ShadowOffset, 0, 24)}px;--neo-depth:{Math.Clamp(ShadowDepth, 0, 16)}px;--neo-shadow-intensity:{Math.Clamp(ShadowIntensity, 0, 200) / 100.0:F2};");
        }
    }
}
