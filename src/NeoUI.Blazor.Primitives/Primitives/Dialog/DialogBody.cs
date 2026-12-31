using System.ComponentModel;
using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Rendering;

namespace NeoUI.Blazor.Primitives;

/// <summary>
/// Holds the last open render of the dialog's content while its exit animation plays.
/// Callers often clear the model that opened the dialog as they close it, so their
/// content must not be evaluated again once closed.
/// </summary>
// Public only because Razor does not discover internal components.
[EditorBrowsable(EditorBrowsableState.Never)]
public sealed class DialogBody : ComponentBase
{
    /// <summary>Context shared with the dialog's title, description and close buttons.</summary>
    [Parameter, EditorRequired] public DialogContext Context { get; set; } = null!;
    /// <summary>The dialog's content.</summary>
    [Parameter] public RenderFragment? ChildContent { get; set; }

    /// <inheritdoc />
    protected override bool ShouldRender() => Context.Browser.Enabled || Context.IsOpen;

    /// <inheritdoc />
    protected override void BuildRenderTree(RenderTreeBuilder builder)
    {
        // The portal's own cascade notifies its subscribers on every render, bypassing
        // ShouldRender. Titles and close buttons subscribe to this one instead.
        builder.OpenComponent<CascadingValue<DialogContext>>(0);
        builder.AddComponentParameter(1, nameof(CascadingValue<DialogContext>.Value), Context);
        builder.AddComponentParameter(2, nameof(CascadingValue<DialogContext>.ChildContent), ChildContent);
        builder.CloseComponent();
    }
}
