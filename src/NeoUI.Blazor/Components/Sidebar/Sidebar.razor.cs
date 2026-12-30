using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Routing;
using System;

using NeoUI.Blazor.Primitives;
using NeoUI.Blazor.Primitives.Services;
namespace NeoUI.Blazor;

/// <summary>
/// Represents the main sidebar navigation component with responsive behavior and state management.
/// </summary>
public partial class Sidebar : ComponentBase, IDisposable
{
    /// <summary>
    /// Gets the cascaded sidebar context from the parent SidebarProvider.
    /// </summary>
    [CascadingParameter]
    private SidebarContext? Context { get; set; }
    [CascadingParameter(Name = "StyleVariant")] private StyleVariant _styleVariant { get; set; } = StyleVariant.Default;

    /// <summary>
    /// Gets or sets the navigation manager for routing operations.
    /// </summary>
    [Inject]
    private NavigationManager NavigationManager { get; set; } = default!;

    private SidebarContext? _subscribedContext;

    [CascadingParameter] private MaterialPreset Material { get; set; }

    /// <summary>Surface under a Liquid provider. Layout and collapse behavior remain with SidebarProvider.</summary>
    [Parameter] public SidebarTreatment? Treatment { get; set; }

    /// <summary>Scoped Sidebar custom properties, including for the mobile sheet.</summary>
    [Parameter] public string? Style { get; set; }

    private SidebarTreatment? Surface => Material == MaterialPreset.Liquid
        ? Treatment ?? SidebarTreatment.Liquid : null;
    private string? SidebarLabel => AdditionalAttributes?.GetValueOrDefault("aria-label")?.ToString();
    private bool Glass => Surface is SidebarTreatment.Liquid or SidebarTreatment.Floating;

    /// <summary>
    /// The content to render inside the sidebar.
    /// </summary>
    [Parameter]
    public RenderFragment? ChildContent { get; set; }

    /// <summary>
    /// Additional CSS classes to apply to the sidebar.
    /// </summary>
    [Parameter]
    public string? Class { get; set; }

    /// <summary>
    /// Collapsible behavior: icon-only when collapsed, full width when expanded.
    /// Default is true.
    /// </summary>
    [Parameter]
    public bool Collapsible { get; set; } = true;

    /// <summary>
    /// Whether menu items should automatically detect their active state based on current URL.
    /// When enabled, all SidebarMenuButton and SidebarMenuSubButton components will automatically
    /// highlight based on whether their Href matches the current route.
    /// Default is false.
    /// </summary>
    [Parameter]
    public bool AutoDetectActive { get; set; } = false;

    /// <summary>
    /// Whether the mobile sheet closes itself when navigation occurs.
    /// On mobile the sidebar is a modal sheet covering the page, so staying open after a menu item
    /// navigates would leave it hiding the very page it just opened.
    /// Default is true.
    /// </summary>
    [Parameter]
    public bool CloseMobileOnNavigate { get; set; } = true;

    /// <summary>
    /// Additional attributes to apply to the sidebar element.
    /// </summary>
    [Parameter(CaptureUnmatchedValues = true)]
    public Dictionary<string, object>? AdditionalAttributes { get; set; }

    private bool _isNavigationListenerActive = false;

    /// <summary>
    /// Gets or sets whether the sidebar is open on mobile devices.
    /// </summary>
    private bool MobileOpen
    {
        get => Context?.OpenMobile ?? false;
        set
        {
            if (Context != null)
            {
                Context.SetOpenMobile(value);
            }
        }
    }

    /// <summary>
    /// Gets the sheet side based on sidebar configuration.
    /// </summary>
    private SheetSide GetSheetSide()
    {
        return Context?.Side == SidebarSide.Right
            ? SheetSide.Right
            : SheetSide.Left;
    }

    /// <summary>
    /// Gets the CSS classes for desktop sidebar rendering.
    /// </summary>
    private string GetDesktopClasses()
    {
        var baseClasses = "group peer hidden md:flex flex-col text-sidebar-foreground shrink-0";

        // Variant-specific classes
        var variantClasses = Context?.Variant switch
        {
            SidebarVariant.Floating => "bg-sidebar border border-sidebar-border rounded-lg shadow-lg data-[state=closed]:border-0 data-[state=closed]:shadow-none",
            SidebarVariant.Inset => "bg-sidebar",
            _ => "bg-sidebar border-r border-sidebar-border data-[state=closed]:border-0"
        };

        // Side-specific positioning
        var sideClasses = Context?.Side == SidebarSide.Right
            ? "border-r-0 border-l data-[state=closed]:border-0"
            : "";

        // Width and transition classes
        // Pill mode: fade+shrink to zero on close (sidebar hands off to SidebarPillNav), 500 ms to match pill animation
        var widthClasses = Context?.CollapsedMode == SidebarCollapsedMode.Pill
            ? "w-[var(--sidebar-width)] transition-[width,opacity] duration-500 ease-in-out data-[state=closed]:w-0 data-[state=closed]:opacity-0 overflow-hidden"
            : Collapsible
                ? "w-[var(--sidebar-width)] transition-[width] duration-200 ease-linear data-[state=collapsed]:w-[var(--sidebar-width-icon)]"
                : "w-[var(--sidebar-width)] transition-[width,opacity] duration-200 ease-linear data-[state=closed]:w-0 data-[state=closed]:opacity-0 overflow-hidden";

        // Variant-specific layout classes with independent scrolling
        var layoutClasses = Context?.Variant switch
        {
            SidebarVariant.Floating => "fixed top-2 bottom-2 z-10 h-[calc(100vh-1rem)]",
            SidebarVariant.Inset => "relative h-full",
            _ => "sticky top-0 h-screen"
        };

        // Add left/right positioning for floating/default variants
        if (Context?.Variant != SidebarVariant.Inset)
        {
            if (Context?.Variant == SidebarVariant.Floating)
            {
                layoutClasses += Context?.Side == SidebarSide.Right ? " right-2" : " left-2";
            }
            else
            {
                layoutClasses += Context?.Side == SidebarSide.Right ? " right-0" : " left-0";
            }
        }

        return ClassNames.cn(
            baseClasses,
            variantClasses,
            sideClasses,
            widthClasses,
            layoutClasses,
            Class
        );
    }

    /// <summary>
    /// Gets the CSS classes for mobile sidebar rendering.
    /// </summary>
    private string GetMobileClasses()
    {
        return ClassNames.cn(
            "w-[var(--sidebar-width)] bg-sidebar p-0 flex flex-col overflow-y-auto",
            "[&>button]:hidden", // Hide the default Sheet close button
            Class
        );
    }

    /// <summary>
    /// Gets the data-state attribute value based on sidebar state.
    /// </summary>
    private string GetDataState()
    {
        if (Context == null) return "collapsed";

        if (Context.Open) return "expanded";

        // Pill mode always goes to "closed" — no icon rail, sidebar fully hides and SidebarPillNav takes over
        if (Context.CollapsedMode == SidebarCollapsedMode.Pill) return "closed";

        // When not open: return "collapsed" if Collapsible (shows icons), "closed" if not Collapsible (fully hidden)
        return Collapsible ? "collapsed" : "closed";
    }

    /// <summary>
    /// Gets the data-collapsible attribute value. Used by child components for CSS selector hooks.
    /// </summary>
    private string GetDataCollapsible()
    {
        if (Context?.CollapsedMode == SidebarCollapsedMode.Pill)
            return Context.Open ? "none" : "pill";

        return Collapsible && Context?.Open == false ? "icon" : "none";
    }

    /// <inheritdoc/>
    protected override void OnParametersSet()
    {
        base.OnParametersSet();

        // Only resubscribe if context reference changed
        if (Context != _subscribedContext)
        {
            // Unsubscribe from old context
            if (_subscribedContext != null)
            {
                _subscribedContext.StateChanged -= OnContextStateChanged;
            }

            // Subscribe to new context
            if (Context != null)
            {
                Context.StateChanged += OnContextStateChanged;

                // Update the context with AutoDetectActive setting
                Context.SetAutoDetectActive(AutoDetectActive);
            }

            _subscribedContext = Context;
        }

        // Outside the context-changed branch on purpose: the listener depends on parameters, not on the
        // context reference, and SidebarProvider creates its context once — so leaving this inside meant
        // a later AutoDetectActive/CloseMobileOnNavigate change was silently ignored for the component's
        // lifetime. _isNavigationListenerActive makes this idempotent to call on every parameter set.
        SetupNavigationListener();
    }

    /// <summary>
    /// Sets up or tears down the navigation listener.
    /// Two independent features need it — active-state detection and closing the mobile sheet on
    /// navigation — so it is attached whenever either is enabled, and each is re-checked when the
    /// event fires rather than being baked into whether we subscribe.
    /// </summary>
    private void SetupNavigationListener()
    {
        var needsListener = AutoDetectActive || CloseMobileOnNavigate;

        if (needsListener && !_isNavigationListenerActive)
        {
            NavigationManager.LocationChanged += OnLocationChanged;
            _isNavigationListenerActive = true;

            // Set initial path
            if (AutoDetectActive) UpdateCurrentPath();
        }
        else if (!needsListener && _isNavigationListenerActive)
        {
            NavigationManager.LocationChanged -= OnLocationChanged;
            _isNavigationListenerActive = false;
        }
        else if (AutoDetectActive && _isNavigationListenerActive)
        {
            // Already listening, just update the current path
            UpdateCurrentPath();
        }
    }

    /// <summary>
    /// Handles navigation location changes: updates the current path for active-state detection, and
    /// dismisses the mobile sheet so it does not sit on top of the page that was just navigated to.
    /// </summary>
    private void OnLocationChanged(object? sender, LocationChangedEventArgs e)
    {
        if (AutoDetectActive) UpdateCurrentPath();

        // Deliberately not gated on IsMobile. SetIsMobile never clears OpenMobile, so widening past the
        // mobile breakpoint with the sheet open leaves OpenMobile stuck true (the Sheet just stops being
        // rendered) — and narrowing back would pop it open unprompted. Clearing it on any navigation
        // tidies that up too. On desktop it is a no-op: SetOpenMobile returns early when unchanged,
        // and desktop open/closed is the separate Open field.
        // SetOpenMobile raises StateChanged, which this component already re-renders on.
        if (CloseMobileOnNavigate && Context is { OpenMobile: true })
            Context.SetOpenMobile(false);
    }

    /// <summary>
    /// Updates the current path in the context for active state detection.
    /// </summary>
    private void UpdateCurrentPath()
    {
        if (Context == null) return;

        var uri = NavigationManager.ToAbsoluteUri(NavigationManager.Uri);
        Context.SetCurrentPath(uri.AbsolutePath);
    }

    /// <summary>
    /// Handles context state changes and triggers re-rendering.
    /// </summary>
    private void OnContextStateChanged(object? sender, EventArgs e)
    {
        // Force re-render when sidebar state changes
        StateHasChanged();
    }

    /// <inheritdoc/>
    public void Dispose()
    {
        if (_subscribedContext != null)
        {
            _subscribedContext.StateChanged -= OnContextStateChanged;
            _subscribedContext = null;
        }

        if (_isNavigationListenerActive)
        {
            NavigationManager.LocationChanged -= OnLocationChanged;
        }
    }
}
