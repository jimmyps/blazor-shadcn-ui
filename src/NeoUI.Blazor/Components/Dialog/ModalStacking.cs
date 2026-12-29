using NeoUI.Blazor.Primitives.Services;

namespace NeoUI.Blazor;

internal static class ModalStacking
{
    // Keep each dimmer above the preceding container, one level below its own content.
    internal static int ModalOverlayZIndex(this IPortalService portals, string portalId)
    {
        var depth = Math.Max(0, portals.GetPortalDepth(portalId));
        var previous = ZIndexLevels.DialogContent + (depth - 1) * 2;
        return Math.Max(ZIndexLevels.DialogOverlay, previous) + depth * 2;
    }
}
