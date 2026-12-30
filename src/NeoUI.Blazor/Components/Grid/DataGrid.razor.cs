using NeoUI.Blazor.Services.Grid;
using Microsoft.AspNetCore.Components;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using System.Reflection;
using System.Collections.Specialized;

namespace NeoUI.Blazor;

/// <summary>
/// A renderer-agnostic data grid component with support for sorting, filtering,
/// pagination, virtualization, and state persistence.
/// </summary>
/// <typeparam name="TItem">The type of items in the grid.</typeparam>
/// <remarks>
/// The DataGrid component provides a flexible, high-performance data grid with support for:
/// - Client-side and server-side data loading
/// - Sorting, filtering, and pagination
/// - Row selection (single/multiple)
/// - Column pinning and resizing
/// - State persistence and restoration
/// - Observable collections with automatic updates
/// - Custom cell templates and actions
/// </remarks>
public partial class DataGrid<TItem> : ComponentBase, IAsyncDisposable
{
    /// <summary>
    /// Reference to the grid container element.
    /// </summary>
    private ElementReference _gridContainer;
    
    /// <summary>
    /// DataGrid configuration definition passed to the renderer.
    /// </summary>
    private DataGridDefinition<TItem> _gridDefinition = new();
    
    /// <summary>
    /// List of registered column definitions.
    /// </summary>
    private List<DataGridColumn<TItem>> _columns = new();
    
    /// <summary>
    /// DataGrid renderer implementation (e.g., AG Grid).
    /// </summary>
    private IDataGridRenderer<TItem>? _gridRenderer;
    
    /// <summary>
    /// Indicates whether the grid has been initialized.
    /// </summary>
    private bool _initialized = false;

    /// <summary>
    /// Guards against concurrent re-entrant initialization calls that can occur when
    /// Blazor triggers additional renders while the async initialization is awaiting.
    /// </summary>
    private bool _isInitializing = false;
    
    /// <summary>
    /// Indicates whether columns have been registered.
    /// </summary>
    private bool _columnsRegistered = false;
    
    /// <summary>
    /// Indicates whether actions have been auto-registered.
    /// </summary>
    private bool _actionsRegistered = false;
    
    /// <summary>
    /// Custom theme parameters provided by DataGridThemeParameters component.
    /// </summary>
    private DataGridThemeParameters? _themeParameters;
    
    /// <summary>
    /// Tracks previously selected items to detect selection changes.
    /// </summary>
    private IReadOnlyCollection<TItem> _previousSelectedItems = Array.Empty<TItem>();
    
    /// <summary>
    /// Flag indicating selection update originated from the grid.
    /// </summary>
    private bool _isUpdatingSelectionFromGrid = false;
    
    /// <summary>
    /// Previously applied theme for change detection.
    /// </summary>
    private DataGridTheme _previousTheme;
    
    /// <summary>
    /// Previously applied density for change detection.
    /// </summary>
    private DataGridDensity _previousDensity;
    
    /// <summary>
    /// Previously applied visual style for change detection.
    /// </summary>
    private DataGridStyle _previousVisualStyle;
    
    /// <summary>
    /// Hash of previous state for mutation detection.
    /// </summary>
    private int _previousStateHash;
    
    /// <summary>
    /// Current items collection reference for change detection.
    /// </summary>
    private IEnumerable<TItem> _currentItems = Array.Empty<TItem>();

    /// <summary>
    /// IDs of items on the currently loaded page (BlazorServerSide mode only).
    /// Used to identify which items in SelectedItems are on other pages so they
    /// are preserved when the user selects or deselects on the current page.
    /// </summary>
    private HashSet<string> _currentPageItemIds = new();
    
    /// <summary>
    /// Subscription to collection change notifications.
    /// </summary>
    private IDisposable? _collectionSubscription;
    
    /// <summary>
    /// Queue of pending collection change events for batching.
    /// </summary>
    private readonly List<NotifyCollectionChangedEventArgs> _pendingChanges = new();
    
    /// <summary>
    /// Cancellation token for batch processing.
    /// </summary>
    private CancellationTokenSource? _batchCts;
    
    /// <summary>
    /// Hash of previous items count for non-observable collections.
    /// </summary>
    private int _previousItemsHash = 0;
    
    /// <summary>
    /// Dictionary tracking items by ID for delta detection.
    /// </summary>
    private Dictionary<object, TItem>? _previousItemsById;

    /// <summary>
    /// Pagination state for BlazorServerSide mode.
    /// Drives the custom Blazor pagination bar rendered below the grid.
    /// </summary>
    private readonly NeoUI.Blazor.Primitives.PaginationState _blazorPaginationState = new();

    /// <summary>
    /// Gets or sets the service provider for dependency injection.
    /// </summary>
    [Inject]
    private IServiceProvider ServiceProvider { get; set; } = default!;

    [Inject]
    private ILocalizer Localizer { get; set; } = default!;

    [Inject]
    private ILogger<DataGrid<TItem>> Logger { get; set; } = default!;

    private static readonly Action<ILogger, string, string, Exception?> LogIdFieldNotFound =
        LoggerMessage.Define<string, string>(LogLevel.Warning, new EventId(1, nameof(LogIdFieldNotFound)),
            "[Grid] WARNING: IdField '{IdField}' not found on type {TypeName}");

    private static readonly Action<ILogger, string, Exception?> LogSyncSelectionFailed =
        LoggerMessage.Define<string>(LogLevel.Error, new EventId(2, nameof(LogSyncSelectionFailed)),
            "[Grid] ERROR: Failed to sync selection - {Message}");

    private static readonly Action<ILogger, Exception?> LogNoColumnsRegistered =
        LoggerMessage.Define(LogLevel.Error, new EventId(3, nameof(LogNoColumnsRegistered)),
            "[Grid] ERROR: No columns registered");

    private static readonly Action<ILogger, string, Exception?> LogInitializationFailed =
        LoggerMessage.Define<string>(LogLevel.Error, new EventId(4, nameof(LogInitializationFailed)),
            "[Grid] ERROR: Initialization failed - {Message}");

    private static readonly Action<ILogger, string, string, Exception?> LogRegisterActionFailed =
        LoggerMessage.Define<string, string>(LogLevel.Warning, new EventId(5, nameof(LogRegisterActionFailed)),
            "[Grid] WARNING: Failed to register action '{Action}' - {Message}");

    private static readonly Action<ILogger, string, Exception?> LogCouldNotResolveId =
        LoggerMessage.Define<string>(LogLevel.Warning, new EventId(6, nameof(LogCouldNotResolveId)),
            "[Grid] WARNING: Could not resolve ID '{Id}' to an item");

    /// <summary>
    /// Gets or sets the host component that contains grid action methods.
    /// Set this to 'this' to enable auto-discovery of methods marked with [DataGridAction].
    /// </summary>
    [Parameter]
    public object? ActionHost { get; set; }

    /// <summary>
    /// Gets or sets the collection of items to display in the grid.
    /// </summary>
    [Parameter]
    public IEnumerable<TItem> Items { get; set; } = Array.Empty<TItem>();

    /// <summary>
    /// Gets or sets the selection mode for the grid.
    /// </summary>
    [Parameter]
    public DataGridSelectionMode SelectionMode { get; set; } = DataGridSelectionMode.None;

    /// <summary>
    /// Gets or sets the paging mode for the grid.
    /// </summary>
    [Parameter]
    public DataGridPagingMode PagingMode { get; set; } = DataGridPagingMode.None;

    /// <summary>
    /// Gets or sets the number of items per page.
    /// Must be greater than 0. Default is 25.
    /// </summary>
    [Parameter]
    public int PageSize { get; set; } = 25;

    /// <summary>
    /// Gets or sets the property name to use as the unique row identifier.
    /// This is critical for row selection persistence across data updates and pagination.
    /// Examples: "Id" (C# convention), "ProductId", "OrderId", "id" (JavaScript convention), "_id" (MongoDB).
    /// Default is "Id".
    /// </summary>
    [Parameter]
    public string IdField { get; set; } = "Id";

    /// <summary>
    /// Gets or sets the virtualization mode for the grid.
    /// </summary>
    [Parameter]
    public DataGridVirtualizationMode VirtualizationMode { get; set; } = DataGridVirtualizationMode.Auto;

    /// <summary>
    /// Gets or sets the AG DataGrid theme to use (Shadcn, Alpine, Balham, Material, Quartz).
    /// Default is Shadcn.
    /// </summary>
    [Parameter]
    public DataGridTheme Theme { get; set; } = DataGridTheme.Shadcn;

    /// <summary>
    /// Gets or sets the visual style modifiers for the grid (Default, Striped, Bordered, Minimal).
    /// These modifiers work with any AG DataGrid theme.
    /// </summary>
    [Parameter]
    public DataGridStyle VisualStyle { get; set; } = DataGridStyle.Default;

    /// <summary>
    /// Gets or sets the spacing density for the grid.
    /// </summary>
    [Parameter]
    public DataGridDensity Density { get; set; } = DataGridDensity.Compact;

    /// <summary>
    /// Gets or sets whether columns without an explicit Width should automatically fill
    /// available horizontal space using AG Grid's flex layout.
    /// When true, columns with no Width get flex: 1; columns with explicit Width keep their fixed size.
    /// </summary>
    [Parameter]
    public bool FillWidth { get; set; }

    /// <summary>
    /// Gets or sets whether to automatically size all columns to fit their rendered content
    /// after each data load, using AG Grid's native autoSizeAllColumns() API.
    /// </summary>
    [Parameter]
    public bool AutoSizeColumns { get; set; }

    /// <summary>
    /// Gets or sets whether to suppress the header menus (filter/column menu).
    /// When true, columns will not show the menu icon even if filterable/sortable.
    /// This is useful for controlled filtering scenarios where you provide external filter UI.
    /// Default is false.
    /// </summary>
    [Parameter]
    public bool SuppressHeaderMenus { get; set; } = false;

    /// <summary>
    /// Gets or sets the current state of the grid.
    /// Supports two-way binding via @bind-State for automatic state synchronization.
    /// </summary>
    [Parameter]
    public DataGridState? State { get; set; }
    
    /// <summary>
    /// Gets or sets the callback invoked when the grid state changes.
    /// Used for two-way binding support (@bind-State).
    /// </summary>
    [Parameter]
    public EventCallback<DataGridState> StateChanged { get; set; }

    /// <summary>
    /// Gets or sets whether the grid is in a loading state.
    /// </summary>
    [Parameter]
    public bool IsLoading { get; set; }

    /// <summary>
    /// Gets or sets the child content containing DataGridColumn definitions.
    /// </summary>
    [Parameter]
    public RenderFragment? Columns { get; set; }

    /// <summary>
    /// Gets or sets the template to display while the grid is loading data.
    /// This is shown when IsLoading is true (e.g., during data fetch operations).
    /// </summary>
    [Parameter]
    public RenderFragment? LoadingTemplate { get; set; }

    /// <summary>
    /// Gets or sets the template to display while the grid is initializing.
    /// This is shown during first-time setup (downloading scripts, building grid options).
    /// If not provided, a default "Initializing grid..." message is displayed.
    /// </summary>
    [Parameter]
    public RenderFragment? InitializingTemplate { get; set; }

    /// <summary>
    /// Gets or sets the callback invoked when the grid is ready (initialized and rendered).
    /// This is called after grid initialization completes, useful for performing actions that depend on the grid being fully loaded.
    /// </summary>
    [Parameter]
    public Action? OnGridReady { get; set; }

    /// <summary>
    /// Gets or sets additional CSS classes to apply to the grid container.
    /// </summary>
    [Parameter]
    public string? Class { get; set; }

    /// <summary>
    /// Gets or sets the height of the grid.
    /// Can be a fixed value (e.g., "500px") or a percentage (e.g., "100%").
    /// If not specified, defaults to "300px".
    /// </summary>
    [Parameter]
    public string? Height { get; set; }

    /// <summary>
    /// Gets or sets the width of the grid.
    /// Can be a fixed value (e.g., "800px") or a percentage (e.g., "100%").
    /// Defaults to "100%".
    /// </summary>
    [Parameter]
    public string? Width { get; set; }

    /// <summary>
    /// Gets or sets inline styles to apply to the grid container.
    /// </summary>
    [Parameter]
    public string? InlineStyle { get; set; }

    /// <summary>
    /// Gets or sets the localization key prefix passed to AG Grid's own localization API.
    /// </summary>
    /// <remarks>
    /// This parameter is wired to AG Grid's built-in <c>localeText</c> mechanism and is
    /// distinct from the NeoUI <see cref="ILocalizer"/> service which handles NeoUI component
    /// chrome strings (loading overlays, empty states, etc.). Both systems can coexist:
    /// use <see cref="LocalizationKeyPrefix"/> to customise AG Grid's internal cell/header
    /// strings, and configure <see cref="ILocalizer"/> (via <c>AddNeoUIComponents()</c>) for
    /// NeoUI-level strings.
    /// </remarks>
    [Parameter]
    public string? LocalizationKeyPrefix { get; set; }

    /// <summary>
    /// Gets or sets the callback invoked when the grid state changes.
    /// </summary>
    [Parameter]
    public EventCallback<DataGridState> OnStateChanged { get; set; }

    /// <summary>
    /// Gets or sets the row model type for the grid.
    /// Default is ClientSide. Use ServerSide for server-side data fetching with sorting/filtering/pagination.
    /// </summary>
    [Parameter]
    public DataGridRowModelType RowModelType { get; set; } = DataGridRowModelType.ClientSide;

    /// <summary>
    /// Gets or sets the callback invoked when server-side data is requested.
    /// Required when RowModelType is ServerSide or Infinite.
    /// This callback receives a DataGridDataRequest and should return a DataGridDataResponse.
    /// </summary>
    [Parameter]
    public Func<DataGridDataRequest<TItem>, Task<DataGridDataResponse<TItem>>>? OnServerDataRequest { get; set; }

    /// <summary>
    /// Gets or sets an external server data provider for BlazorServerSide mode.
    /// When set, overrides OnServerDataRequest. Implement IDataGridServerDataProvider{TItem}
    /// (or subclass HttpDataGridProvider{TItem}) to target any data source.
    /// If neither ServerDataProvider nor OnServerDataRequest is set, the virtual
    /// OnFetchServerDataAsync method is called (override in a subclass for code-behind style).
    /// </summary>
    [Parameter]
    public NeoUI.Blazor.Services.Grid.IDataGridServerDataProvider<TItem>? ServerDataProvider { get; set; }
    
    /// <summary>
    /// Gets or sets the callback invoked when server-side data is requested (legacy EventCallback version).
    /// For new code, use OnServerDataRequest (Func) instead.
    /// </summary>
    [Parameter]
    public EventCallback<DataGridDataRequest<TItem>> OnDataRequest { get; set; }

    /// <summary>
    /// Gets or sets the callback invoked when the selection changes.
    /// </summary>
    [Parameter]
    public EventCallback<IReadOnlyCollection<TItem>> OnSelectionChanged { get; set; }

    /// <summary>
    /// Gets or sets the selected items in the grid.
    /// </summary>
    [Parameter]
    public IReadOnlyCollection<TItem> SelectedItems { get; set; } = Array.Empty<TItem>();

    /// <summary>
    /// Gets or sets the callback invoked when the selected items change (for two-way binding).
    /// </summary>
    [Parameter]
    public EventCallback<IReadOnlyCollection<TItem>> SelectedItemsChanged { get; set; }

    /// <summary>
    /// Gets or sets the total number of server-side rows (for external paginator display).
    /// Automatically updated after each BlazorServerSide data fetch.
    /// </summary>
    [Parameter]
    public int TotalServerRowCount { get; set; }

    /// <summary>
    /// Gets or sets the callback invoked when TotalServerRowCount changes (for two-way binding).
    /// </summary>
    [Parameter]
    public EventCallback<int> TotalServerRowCountChanged { get; set; }

    /// <summary>
    /// Gets the computed CSS classes for the grid container.
    /// </summary>
    private string ContainerCssClass => ClassNames.cn(
        "grid-container w-full h-full",
        Class
    );

    /// <summary>
    /// Gets the CSS classes for the grid content area.
    /// </summary>
    private string GetGridCssClass()
    {
        // Combine AG DataGrid theme with our custom style modifiers
        return ClassNames.cn(
            "grid-content"
        );
    }

    /// <summary>
    /// Initializes the component and resolves the grid renderer.
    /// </summary>
    protected override void OnInitialized()
    {
        // Validate PageSize
        if (PageSize <= 0)
        {
            throw new ArgumentException("PageSize must be greater than 0.", nameof(PageSize));
        }

        // Initialise BlazorServerSide pagination state with the configured page size
        _blazorPaginationState.PageSize = PageSize;

        // Resolve generic grid renderer
        _gridRenderer = ServiceProvider.GetRequiredService<IDataGridRenderer<TItem>>();
    }

    /// <summary>
    /// Detects parameter changes and updates the grid accordingly.
    /// </summary>
    protected override async Task OnParametersSetAsync()
    {
        if (!_initialized || _gridRenderer == null)
            return;

        // Detect theme changes and apply them without grid recreation
        bool themeChanged = _previousTheme != Theme;
        bool densityChanged = _previousDensity != Density;
        bool styleChanged = _previousVisualStyle != VisualStyle;

        if (themeChanged || densityChanged || styleChanged)
        {
            _previousTheme = Theme;
            _previousDensity = Density;
            _previousVisualStyle = VisualStyle;
            
            var mergedParams = GetMergedThemeParams();
            await _gridRenderer.UpdateThemeAsync(Theme, mergedParams);
        }
        
        // ✅ Detect State mutations using hash-based change detection
        // This enables controlled sort/filter scenarios with natural object mutations
        if (State != null)
        {
            var currentHash = ComputeStateHash(State);
            if (currentHash != _previousStateHash)
            {
                _previousStateHash = currentHash;
                await _gridRenderer.UpdateStateAsync(State);
            }
        }

        // Check if Items collection instance changed (reference comparison)
        bool collectionReplaced = !ReferenceEquals(_currentItems, Items);
        bool isObservable = Items is INotifyCollectionChanged;

        if (collectionReplaced)
        {
            // Unsubscribe from old collection
            UnsubscribeFromCollection();
            
            // Subscribe to new collection if it's observable
            _currentItems = Items;
            SubscribeToCollection();
            
            // Full refresh on collection replacement
            _previousItemsHash = Items?.Count() ?? 0;
            await _gridRenderer.UpdateDataAsync(Items);
        }
        else if (!isObservable)
        {
            // Collection reference is the same, but check count as fallback
            // (for non-observable collections like List<T> without INotifyCollectionChanged)
            int currentCount = Items?.Count() ?? 0;
            bool countChanged = currentCount != _previousItemsHash;
            
            if (countChanged)
            {
                _previousItemsHash = currentCount;
                await _gridRenderer.UpdateDataAsync(Items);
            }
        }
        
        // Sync selection state from parent to grid when SelectedItems changes
        // This is a UI STATE change, NOT a data change - no UpdateDataAsync needed!
        if (SelectionMode != DataGridSelectionMode.None && 
            SelectedItems != null && 
            !SelectedItems.SequenceEqual(_previousSelectedItems) &&
            !_isUpdatingSelectionFromGrid)
        {
            _previousSelectedItems = SelectedItems;
            await SyncSelectionToGrid();
        }
        else if (_isUpdatingSelectionFromGrid)
        {
            // Just update the tracking reference without syncing
            _previousSelectedItems = SelectedItems;
        }
    }
    
    /// <summary>
    /// Synchronizes the SelectedItems from the parent component to the grid's internal selection state.
    /// This ensures that programmatic changes to SelectedItems are reflected in the grid UI.
    /// </summary>
    private async Task SyncSelectionToGrid()
    {
        if (_gridRenderer == null || SelectedItems == null)
            return;
            
        try
        {
            // Build a DataGridState with the current selection
            var state = new DataGridState
            {
                SelectedRowIds = SelectedItems
                    .Select(item =>
                    {
                        // Extract the ID using reflection based on IdField
                        // Use case-insensitive lookup to handle both PascalCase (C#) and camelCase (JSON)
                        var idProperty = typeof(TItem).GetProperty(
                            IdField, 
                            BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase
                        );
                        
                        if (idProperty == null)
                        {
                            LogIdFieldNotFound(Logger, IdField, typeof(TItem).Name, null);
                            return (object)string.Empty;
                        }
                        
                        var idValue = idProperty.GetValue(item);
                        return (object)(idValue?.ToString() ?? string.Empty);
                    })
                    .Where(id => !string.IsNullOrEmpty((string)id))
                    .ToList()
            };
            
            // Apply the selection state to the grid
            await _gridRenderer.UpdateStateAsync(state);
        }
        catch (Exception ex)
        {
            LogSyncSelectionFailed(Logger, ex.Message, ex);
        }
    }

    /// <summary>
    /// Handles rendering lifecycle, allowing columns to register before initializing the grid.
    /// </summary>
    protected override async Task OnAfterRenderAsync(bool firstRender)
    {
        if (firstRender)
        {
            // First render: columns haven't registered yet
            // Force a second render to allow child DataGridColumn components to register
            if (!_columnsRegistered)
            {
                _columnsRegistered = true;
                StateHasChanged(); // This is needed to render the second time after columns register
                return;
            }
        }
        
        // Second render (or later): columns are now registered
        // _isInitializing is set synchronously before the first await, preventing a second
        // concurrent render from entering this block while initialization is in-flight.
        if (!_initialized && !_isInitializing && _columnsRegistered && _gridRenderer != null)
        {
            if (_columns.Count == 0)
            {
                LogNoColumnsRegistered(Logger, null);
                return;
            }

            if (IsLoading)
            {
                return;
            }

            // Set the guard synchronously before any await so re-entrant calls are blocked.
            _isInitializing = true;

            BuildDataGridDefinition();

            // Auto-discover and register grid actions AFTER BuildDataGridDefinition
            // This ensures _gridDefinition.Metadata is initialized
            if (!_actionsRegistered && ActionHost != null)
            {
                AutoRegisterActions();
                _actionsRegistered = true;
            }

            // Small delay to ensure DOM element is fully ready
            await Task.Delay(100);

            try
            {
                await InitializeGridAsync();
                // Do NOT set _initialized = true here - let JavaScript control it via OnGridReadyInternal
            }
            catch (Exception ex)
            {
                LogInitializationFailed(Logger, ex.Message, ex);
                _isInitializing = false;
                throw;
            }
        }
    }

    /// <summary>
    /// Registers a column with the grid (called by DataGridColumn components).
    /// </summary>
    internal void RegisterColumn(DataGridColumn<TItem> column)
    {
        _columns.Add(column);
    }

    /// <summary>
    /// Registers custom theme parameters (called by DataGridThemeParameters component).
    /// </summary>
    internal void RegisterThemeParameters(DataGridThemeParameters parameters)
    {
        _themeParameters = parameters;
    }
    
    /// <summary>
    /// Registers a cell action handler that can be invoked from templates via data-action attributes.
    /// </summary>
    /// <param name="actionName">The name of the action (used in data-action attribute).</param>
    /// <param name="handler">The handler to invoke when the action is triggered.</param>
    public void RegisterCellAction(string actionName, Action<TItem> handler)
    {
        var actionKey = $"CellAction_{actionName}";
        _gridDefinition.Metadata ??= new Dictionary<string, object?>();
        _gridDefinition.Metadata[actionKey] = handler;
    }
    
    /// <summary>
    /// Registers an async cell action handler that can be invoked from templates via data-action attributes.
    /// </summary>
    /// <param name="actionName">The name of the action (used in data-action attribute).</param>
    /// <param name="handler">The async handler to invoke when the action is triggered.</param>
    public void RegisterCellAction(string actionName, Func<TItem, Task> handler)
    {
        var actionKey = $"CellAction_{actionName}";
        _gridDefinition.Metadata ??= new Dictionary<string, object?>();
        _gridDefinition.Metadata[actionKey] = handler;
    }
    
    /// <summary>
    /// Auto-discovers and registers methods marked with [DataGridAction] attribute from the ActionHost.
    /// </summary>
    private void AutoRegisterActions()
    {
        if (ActionHost == null)
        {
            return;
        }
        
        var hostType = ActionHost.GetType();
        
        // Find all methods with [DataGridAction] attribute
        var methods = hostType.GetMethods(BindingFlags.Instance | 
                                         BindingFlags.Public | 
                                         BindingFlags.NonPublic)
            .Where(m => m.GetCustomAttribute<Attributes.DataGridActionAttribute>() != null);
        
        foreach (var method in methods)
        {
            var attr = method.GetCustomAttribute<Attributes.DataGridActionAttribute>()!;
            var actionName = attr.Name ?? method.Name;
            
            // Validate method signature
            var parameters = method.GetParameters();
            if (parameters.Length != 1 || !parameters[0].ParameterType.IsAssignableFrom(typeof(TItem)))
            {
                continue;
            }
            
            try
            {
                // Create delegate based on return type
                if (method.ReturnType == typeof(Task))
                {
                    var handler = (Func<TItem, Task>)Delegate.CreateDelegate(typeof(Func<TItem, Task>), ActionHost, method);
                    RegisterCellAction(actionName, handler);
                }
                else if (method.ReturnType == typeof(void))
                {
                    var handler = (Action<TItem>)Delegate.CreateDelegate(typeof(Action<TItem>), ActionHost, method);
                    RegisterCellAction(actionName, handler);
                }
            }
            catch (Exception ex)
            {
                LogRegisterActionFailed(Logger, actionName, ex.Message, ex);
            }
        }
    }

    /// <summary>
    /// Gets the default theme parameters for a specific AG DataGrid theme.
    /// </summary>
    private Dictionary<string, object> GetThemeDefaults(DataGridTheme theme)
    {
        if (theme == DataGridTheme.Shadcn)
        {
            return new Dictionary<string, object>
            {
                { "accentColor", "var(--primary)" },
                { "backgroundColor", "var(--neo-grid-background, var(--background))" },
                { "foregroundColor", "var(--foreground)" },
                { "borderColor", "var(--neo-grid-border, var(--border))" },
                { "headerBackgroundColor", "var(--neo-grid-header, var(--muted))" },
                { "headerForegroundColor", "var(--foreground)" },
                { "rowHoverColor", "var(--neo-grid-hover, color-mix(in srgb, var(--accent) 50%, transparent))" },
                { "selectedRowBackgroundColor", "var(--neo-grid-selection, color-mix(in srgb, var(--accent) 70%, transparent))" },
                { "invalidColor", "var(--destructive)" },
                { "fontFamily", "var(--font-sans)" },
                { "borderRadius", 4 },
                { "tooltipBackgroundColor", "var(--popover)" },
                { "tooltipTextColor", "var(--popover-foreground)" },
            };
        }
        return new Dictionary<string, object>();
    }

    /// <summary>
    /// Gets the spacing and sizing parameters for a density preset.
    /// </summary>
    private Dictionary<string, object> GetDensityPreset(DataGridDensity density)
    {
        return density switch
        {
            DataGridDensity.Compact => new Dictionary<string, object>
            {
                { "spacing", 6 },
                { "rowHeight", 36 },
                { "headerHeight", 36 },
                { "fontSize", 13 },
                { "iconSize", 14 },
                { "inputHeight", 30 },
            },
            DataGridDensity.Spacious => new Dictionary<string, object>
            {
                { "spacing", 12 },
                { "rowHeight", 56 },
                { "headerHeight", 64 },
                { "fontSize", 16 },
                { "iconSize", 20 },
                { "inputHeight", 40 },
            },
            DataGridDensity.Medium or _ => new Dictionary<string, object>
            {
                { "spacing", 8 },
                { "rowHeight", 42 },
                { "headerHeight", 48 },
                { "fontSize", 14 },
                { "iconSize", 16 },
                { "inputHeight", 32 },
            },
        };
    }

    /// <summary>
    /// Gets the visual style parameters for a style preset.
    /// </summary>
    private Dictionary<string, object> GetVisualStylePreset(DataGridStyle style)
    {
        return style switch
        {
            DataGridStyle.Striped => new Dictionary<string, object>
            {
                { "wrapperBorder", true },
                { "oddRowBackgroundColor", "color-mix(in srgb, var(--muted) 30%, transparent)" },
            },
            DataGridStyle.Bordered => new Dictionary<string, object>
            {
                { "wrapperBorder", true },
            },
            DataGridStyle.Minimal => new Dictionary<string, object>
            {
                { "wrapperBorder", false },
                { "borderWidth", 0 },
            },
            DataGridStyle.Default or _ => new Dictionary<string, object>
            {
                { "wrapperBorder", true },
            },
        };
    }

    /// <summary>
    /// Merges theme parameters with precedence: ThemeDefaults &lt; Density &lt; VisualStyle &lt; DataGridThemeParameters.
    /// </summary>
    private Dictionary<string, object> GetMergedThemeParams()
    {
        // Merge theme parameters with precedence: ThemeDefaults < Density < VisualStyle < DataGridThemeParameters
        var themeParams = GetThemeDefaults(Theme);
        
        // Apply density preset
        foreach (var kvp in GetDensityPreset(Density))
        {
            themeParams[kvp.Key] = kvp.Value;
        }
        
        // Apply visual style preset
        foreach (var kvp in GetVisualStylePreset(VisualStyle))
        {
            themeParams[kvp.Key] = kvp.Value;
        }
        
        // Apply user's DataGridThemeParameters (highest priority)
        if (_themeParameters != null)
        {
            foreach (var kvp in _themeParameters.ToDictionary())
            {
                themeParams[kvp.Key] = kvp.Value;
            }
        }
        
        return themeParams;
    }

    /// <summary>
    /// Builds the grid definition from columns and parameters.
    /// </summary>
    private void BuildDataGridDefinition()
    {
        _gridDefinition.Columns = _columns.Select(c => c.ToDefinition()).ToList();
        _gridDefinition.SelectionMode = SelectionMode;
        _gridDefinition.PagingMode = PagingMode;
        _gridDefinition.VirtualizationMode = VirtualizationMode;
        _gridDefinition.Theme = Theme;                      // AG DataGrid theme (Alpine, Balham, etc.)
        _gridDefinition.VisualStyle = VisualStyle;          // Visual modifiers (Striped, Bordered, etc.)
        _gridDefinition.Density = Density;
        _gridDefinition.PageSize = PageSize;
        _gridDefinition.IdField = IdField;                  // Row ID field for selection persistence
        _gridDefinition.State = State;
        _gridDefinition.SuppressHeaderMenus = SuppressHeaderMenus; // Hide filter/menu UI
        _gridDefinition.FillWidth = FillWidth;
        _gridDefinition.AutoSizeColumns = AutoSizeColumns;
        _gridDefinition.OnStateChanged = OnStateChanged;
        _gridDefinition.OnDataRequest = OnDataRequest;
        // Wrap OnSelectionChanged so cross-page selected items are merged in before the
        // consumer's callback fires, keeping the full accumulated selection visible.
        _gridDefinition.OnSelectionChanged = EventCallback.Factory.Create<IReadOnlyCollection<TItem>>(
            this,
            async (items) =>
            {
                var merged = MergeWithCrossPageSelection(items);
                if (OnSelectionChanged.HasDelegate)
                    await OnSelectionChanged.InvokeAsync(merged);
            }
        );
        
        // Wrap SelectedItemsChanged to track when selection is coming from grid and to
        // merge cross-page selected items so navigating pages doesn't wipe prior selections.
        _gridDefinition.SelectedItemsChanged = EventCallback.Factory.Create<IReadOnlyCollection<TItem>>(
            this, 
            async (items) =>
            {
                _isUpdatingSelectionFromGrid = true;
                try
                {
                    var merged = MergeWithCrossPageSelection(items);
                    if (SelectedItemsChanged.HasDelegate)
                        await SelectedItemsChanged.InvokeAsync(merged);
                }
                finally
                {
                    // Clear flag after a delay to ensure OnParametersSetAsync completes
                    await Task.Delay(10);
                    _isUpdatingSelectionFromGrid = false;
                }
            }
        );
        
        _gridDefinition.Class = Class;
        _gridDefinition.InlineStyle = InlineStyle;          // CSS inline style
        _gridDefinition.LocalizationKeyPrefix = LocalizationKeyPrefix;

        // Use the helper method to merge theme parameters
        _gridDefinition.ThemeParams = GetMergedThemeParams();
        
        // ✅ Server-side row model configuration
        if (RowModelType == DataGridRowModelType.ServerSide)
        {
            _gridDefinition.RowModelType = "serverSide";
            _gridDefinition.ServerDataRequestHandler = OnServerDataRequest;
        }
        else if (RowModelType == DataGridRowModelType.Infinite)
        {
            _gridDefinition.RowModelType = "infinite";
            _gridDefinition.ServerDataRequestHandler = OnServerDataRequest;
        }
        else if (RowModelType == DataGridRowModelType.BlazorServerSide)
        {
            // Use clientSide row model — no Enterprise module needed
            _gridDefinition.RowModelType = "clientSide";

            // Wire the single-trip fetch handler (priority: ServerDataProvider > OnServerDataRequest > virtual method)
            _gridDefinition.BlazorServerSideFetchHandler = async (state) =>
            {
                var request = MapStateToDataRequest(state);

                DataGridDataResponse<TItem> response;
                if (ServerDataProvider != null)
                    response = await ServerDataProvider.GetDataAsync(request);
                else if (OnServerDataRequest != null)
                    response = await OnServerDataRequest(request);
                else
                    response = await OnFetchServerDataAsync(request);

                // Update total count for two-way binding and internal state
                if (response.TotalCount != TotalServerRowCount)
                {
                    TotalServerRowCount = response.TotalCount;
                    if (TotalServerRowCountChanged.HasDelegate)
                    {
                        await TotalServerRowCountChanged.InvokeAsync(response.TotalCount);
                    }
                }

                // Track which item IDs are on this page so cross-page selections can be
                // preserved when the user selects or deselects on a different page.
                var idProp = typeof(TItem).GetProperty(
                    IdField,
                    BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase);
                _currentPageItemIds = idProp != null && response.Items != null
                    ? response.Items
                          .Select(item => idProp.GetValue(item)?.ToString())
                          .Where(id => id != null)
                          .ToHashSet()!
                    : new HashSet<string>();

                // Keep the Blazor pagination bar in sync with real server data
                _blazorPaginationState.TotalItems = response.TotalCount;
                _blazorPaginationState.CurrentPage = state.PageNumber;
                await InvokeAsync(StateHasChanged);

                return response;
            };

            // Provide selected IDs so JS can restore selection after each page fetch
            _gridDefinition.GetSelectedIdsForRestore = GetSelectedItemIds;
        }
        else
        {
            _gridDefinition.RowModelType = "clientSide";
        }
        
        // ✅ Provide a callback for the renderer to resolve IDs back to original instances
        _gridDefinition.ResolveItemsByIds = (ids) => ResolveItemsByIds(ids);

        // Wire up OnGridReady callback so JS can signal when initialization is complete
        _gridDefinition.OnGridReady = () =>
        {
            _initialized = true;
            StateHasChanged();
            OnGridReady?.Invoke();
        };
    }
    
    /// <summary>
    /// Called by the Blazor pagination bar when the user navigates to a different page.
    /// Updates JS-side page state and triggers a server fetch for BlazorServerSide mode.
    /// </summary>
    private async Task OnBlazorPageChangedAsync(int page)
    {
        _blazorPaginationState.CurrentPage = page;
        await _gridRenderer!.SetBlazorPageAsync(page, _blazorPaginationState.PageSize);
    }

    /// <summary>
    /// Called by the Blazor pagination bar when the user changes the page size.
    /// Resets to page 1 and triggers a server fetch for BlazorServerSide mode.
    /// </summary>
    private async Task OnBlazorPageSizeChangedAsync(int pageSize)
    {
        _blazorPaginationState.PageSize = pageSize; // also resets CurrentPage to 1
        await _gridRenderer!.SetBlazorPageAsync(1, pageSize);
    }

    /// <summary>
    /// Merges a selection received from the grid (current page only) with any items in
    /// SelectedItems that are on other pages (cross-page selection).
    /// Only active in BlazorServerSide mode — other modes load all data at once.
    /// </summary>
    private IReadOnlyCollection<TItem> MergeWithCrossPageSelection(IReadOnlyCollection<TItem> currentPageSelection)
    {
        // Only accumulate cross-page selection for Multiple mode.
        // Single selection must not retain items from other pages — selecting on a new page
        // should replace the previous selection entirely, just as it does on a single page.
        if (RowModelType != DataGridRowModelType.BlazorServerSide
            || SelectionMode != DataGridSelectionMode.Multiple
            || _currentPageItemIds.Count == 0)
            return currentPageSelection;

        var idProp = typeof(TItem).GetProperty(
            IdField,
            BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase);

        if (idProp == null) return currentPageSelection;

        // Guard against null SelectedItems — other methods in this component treat it as nullable.
        if (SelectedItems == null) return currentPageSelection;

        // Retain any previously selected items whose IDs are NOT on the current page.
        // Items that ARE on the current page are fully controlled by the grid's selection state,
        // so we replace them entirely with whatever the grid just reported.
        var crossPageItems = SelectedItems.Where(item =>
        {
            var id = idProp.GetValue(item)?.ToString();
            return id != null && !_currentPageItemIds.Contains(id);
        });

        return crossPageItems.Concat(currentPageSelection).ToList().AsReadOnly();
    }

    /// <summary>
    /// Returns the string IDs of the currently selected items.
    /// Used by the renderer to restore selection across page navigation in BlazorServerSide mode.
    /// </summary>
    private IReadOnlyCollection<string> GetSelectedItemIds()
    {
        if (SelectedItems == null || !SelectedItems.Any()) return Array.Empty<string>();

        var idProp = typeof(TItem).GetProperty(
            IdField,
            System.Reflection.BindingFlags.Public |
            System.Reflection.BindingFlags.Instance |
            System.Reflection.BindingFlags.IgnoreCase);

        if (idProp == null) return Array.Empty<string>();

        return SelectedItems
            .Select(item => idProp.GetValue(item)?.ToString())
            .Where(id => !string.IsNullOrEmpty(id))
            .Cast<string>()
            .ToArray();
    }

    /// <summary>
    /// Maps a DataGridState to a DataGridDataRequest for BlazorServerSide mode.
    /// </summary>
    private DataGridDataRequest<TItem> MapStateToDataRequest(DataGridState state)
    {
        var pageNumber = Math.Max(1, state.PageNumber);
        var pageSize   = Math.Max(1, state.PageSize);
        // Guard against integer overflow: compute in long and clamp to int.MaxValue.
        long startIndexLong = (long)(pageNumber - 1) * pageSize;
        var startIndex = startIndexLong > int.MaxValue ? int.MaxValue : (int)startIndexLong;
        return new()
        {
            StartIndex        = startIndex,
            Count             = pageSize,
            PageNumber        = pageNumber,
            PageSize          = pageSize,
            SortDescriptors   = state.SortDescriptors   ?? [],
            FilterDescriptors = state.FilterDescriptors ?? []
        };
    }

    /// <summary>
    /// Override in a subclass to provide server-side data without using OnServerDataRequest or ServerDataProvider.
    /// Called when RowModelType is BlazorServerSide and no other handler is configured.
    /// </summary>
    /// <param name="request">The data request from the grid.</param>
    protected virtual Task<DataGridDataResponse<TItem>> OnFetchServerDataAsync(DataGridDataRequest<TItem> request)
        => Task.FromResult(new DataGridDataResponse<TItem>());

    /// <summary>
    /// Resolves a collection of IDs to their corresponding original item instances.
    /// Used by the renderer to convert deserialized items back to original references.
    /// </summary>
    /// <param name="ids">The IDs to resolve.</param>
    /// <returns>Original item instances matching the provided IDs.</returns>
    private IEnumerable<TItem> ResolveItemsByIds(IEnumerable<object> ids)
    {
        if (!ids.Any())
        {
            return Enumerable.Empty<TItem>();
        }
        
        // Get the ID property
        var idProperty = typeof(TItem).GetProperty(
            IdField,
            System.Reflection.BindingFlags.Public | 
            System.Reflection.BindingFlags.Instance | 
            System.Reflection.BindingFlags.IgnoreCase
        );
        
        if (idProperty == null)
        {
            LogIdFieldNotFound(Logger, IdField, typeof(TItem).Name, null);
            return Enumerable.Empty<TItem>();
        }

        // Build lookup dictionary of items by ID
        var itemsById = Items
            .Select(item => new
            {
                Id = idProperty.GetValue(item),
                Item = item
            })
            .Where(x => x.Id != null)
            .ToDictionary(x => x.Id!, x => x.Item);
        
        // Resolve IDs to original items
        var resolvedItems = new List<TItem>();
        foreach (var id in ids)
        {
            if (itemsById.TryGetValue(id, out var item))
            {
                resolvedItems.Add(item);
            }
            else
            {
                LogCouldNotResolveId(Logger, id.ToString() ?? string.Empty, null);
            }
        }
        
        return resolvedItems;
    }

    /// <summary>
    /// Initializes the grid renderer with the grid definition and data.
    /// </summary>
    private async Task InitializeGridAsync()
    {
        if (_gridRenderer != null)
        {
            await _gridRenderer.InitializeAsync(_gridContainer, _gridDefinition);
            
            // Initialize theme tracking
            _previousTheme = Theme;
            _previousDensity = Density;
            _previousVisualStyle = VisualStyle;
            
            // ✅ Only set initial data for CLIENT-SIDE row models
            // Server-side and infinite row models fetch data via datasource callbacks
            if (_gridDefinition.RowModelType == "clientSide" && _gridDefinition.BlazorServerSideFetchHandler == null)
            {
                // Pure client-side: load all Items immediately
                _currentItems = Items;
                _previousItemsHash = Items?.Count() ?? 0;
                SubscribeToCollection();
                
                await _gridRenderer.UpdateDataAsync(Items);
            }
            else if (_gridDefinition.BlazorServerSideFetchHandler != null)
            {
                // BlazorServerSide: JS will trigger initial fetch via setTimeout after grid is ready
            }
            else
            {
                // Enterprise ServerSide / Infinite: datasource callback
            }
        }
    }
    
    /// <summary>
    /// Subscribes to collection change notifications for observable collections.
    /// </summary>
    private void SubscribeToCollection()
    {
        if (_currentItems is INotifyCollectionChanged observable)
        {
            observable.CollectionChanged += HandleCollectionChanged;
            _collectionSubscription = new CollectionChangedSubscription(observable, HandleCollectionChanged);
        }
        
        // ✅ NEW: Subscribe to ItemsChanged for TrackedObservableCollection
        if (_currentItems is TrackedObservableCollection<TItem> tracked)
        {
            tracked.ItemsChanged += HandleItemsChanged;
        }
    }

    /// <summary>
    /// Unsubscribes from collection change notifications.
    /// </summary>
    private void UnsubscribeFromCollection()
    {
        _collectionSubscription?.Dispose();
        _collectionSubscription = null;
        
        // Unsubscribe from TrackedObservableCollection
        if (_currentItems is TrackedObservableCollection<TItem> tracked)
        {
            tracked.ItemsChanged -= HandleItemsChanged;
        }
        
        // Cancel any pending batch operations
        _batchCts?.Cancel();
        _batchCts = null;
        _pendingChanges.Clear();
    }

    /// <summary>
    /// Handles collection change events and batches them for efficient processing.
    /// </summary>
    private void HandleCollectionChanged(object? sender, NotifyCollectionChangedEventArgs e)
    {
        // Synchronous collection of changes - no await here!
        _pendingChanges.Add(e);
        
        // Special case: Reset means full refresh - do it immediately
        if (e.Action == NotifyCollectionChangedAction.Reset)
        {
            _batchCts?.Cancel();
            _pendingChanges.Clear();
            _ = InvokeAsync(async () =>
            {
                _previousItemsHash = Items?.Count() ?? 0;
                await _gridRenderer!.UpdateDataAsync(Items);
                StateHasChanged();
            });
            return;
        }
        
        // Debounce: batch multiple rapid changes together
        _batchCts?.Cancel();
        _batchCts = new CancellationTokenSource();
        var token = _batchCts.Token;
        
        // 100ms batching window
        _ = Task.Delay(100, token).ContinueWith(async _ =>
        {
            if (!token.IsCancellationRequested)
            {
                await InvokeAsync(async () =>
                {
                    await ApplyBatchedChangesAsync();
                    StateHasChanged();
                });
            }
        }, TaskScheduler.Default);
    }
    
    /// <summary>
    /// Handles ItemsChanged events from TrackedObservableCollection.
    /// Applies update transactions to AG DataGrid for modified items.
    /// </summary>
    private async void HandleItemsChanged(object? sender, ItemsChangedEventArgs<TItem> e)
    {
        if (_gridRenderer == null || !_initialized)
            return;
        
        if (e.ChangedItems == null || e.ChangedItems.Count == 0)
            return;
        
        // Apply update transaction to AG DataGrid
        await InvokeAsync(async () =>
        {
            await _gridRenderer.ApplyTransactionAsync(new DataGridTransaction<TItem>
            {
                Update = e.ChangedItems.ToList()
            });
            StateHasChanged();
        });
    }

    /// <summary>
    /// Applies batched collection changes as a single transaction.
    /// </summary>
    private async Task ApplyBatchedChangesAsync()
    {
        var changes = _pendingChanges.ToList();
        _pendingChanges.Clear();
        
        if (changes.Count == 0)
            return;
        
        // Aggregate all changes into a single transaction
        var adds = new List<TItem>();
        var removes = new List<TItem>();
        var updates = new List<TItem>();
        
        foreach (var change in changes)
        {
            switch (change.Action)
            {
                case NotifyCollectionChangedAction.Add:
                    adds.AddRange(change.NewItems?.Cast<TItem>() ?? Enumerable.Empty<TItem>());
                    break;
                    
                case NotifyCollectionChangedAction.Remove:
                    removes.AddRange(change.OldItems?.Cast<TItem>() ?? Enumerable.Empty<TItem>());
                    break;
                    
                case NotifyCollectionChangedAction.Replace:
                    updates.AddRange(change.NewItems?.Cast<TItem>() ?? Enumerable.Empty<TItem>());
                    break;
                    
                case NotifyCollectionChangedAction.Move:
                    // Move is just a visual reorder - AG DataGrid handles this automatically
                    break;
            }
        }
        
        // Update count tracking
        _previousItemsHash = Items?.Count() ?? 0;
        
        // Single transaction with all batched changes
        if (adds.Any() || removes.Any() || updates.Any())
        {
            await ApplyTransactionAsync(adds, removes, updates);
        }
    }
    
    /// <summary>
    /// Extract IDs from items using the configured IdField.
    /// </summary>
    private IEnumerable<object> GetItemIds(IEnumerable<TItem> items)
    {
        var idProperty = typeof(TItem).GetProperty(
            IdField,
            BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase
        );
        
        if (idProperty == null)
        {
            LogIdFieldNotFound(Logger, IdField, typeof(TItem).Name, null);
            yield break;
        }

        foreach (var item in items)
        {
            var id = idProperty.GetValue(item);
            if (id != null)
            {
                yield return id;
            }
        }
    }
    
    /// <summary>
    /// Get items with their IDs for lookup.
    /// </summary>
    private IEnumerable<(object id, TItem item)> GetItemsWithIds(IEnumerable<TItem> items)
    {
        var idProperty = typeof(TItem).GetProperty(
            IdField,
            BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase
        );
        
        if (idProperty == null)
        {
            yield break;
        }
        
        foreach (var item in items)
        {
            var id = idProperty.GetValue(item);
            if (id != null)
            {
                yield return (id, item);
            }
        }
    }

    /// <summary>
    /// Applies a transaction with adds, removes, and updates to the grid.
    /// </summary>
    private async Task ApplyTransactionAsync(
        List<TItem> adds,
        List<TItem> removes,
        List<TItem> updates)
    {
        if (_gridRenderer == null)
            return;
        
        var transaction = new DataGridTransaction<TItem>
        {
            Add = adds.Any() ? adds : null,
            Remove = removes.Any() ? removes : null,
            Update = updates.Any() ? updates : null
        };
        
        await _gridRenderer.ApplyTransactionAsync(transaction);
    }
    
    /// <summary>
    /// Manually adds rows to the grid using transaction API.
    /// This is more efficient than replacing the entire Items collection.
    /// </summary>
    public async Task AddRowsAsync(params TItem[] rows)
    {
        if (_gridRenderer == null || !_initialized)
            throw new InvalidOperationException("DataGrid not initialized");
        
        await _gridRenderer.ApplyTransactionAsync(new DataGridTransaction<TItem>
        {
            Add = rows.ToList()
        });
        
        // Update count tracking
        _previousItemsHash = Items?.Count() ?? 0;
    }

    /// <summary>
    /// Manually updates rows in the grid using transaction API.
    /// This is more efficient than replacing the entire Items collection.
    /// </summary>
    public async Task UpdateRowsAsync(params TItem[] rows)
    {
        if (_gridRenderer == null || !_initialized)
            throw new InvalidOperationException("DataGrid not initialized");
        
        await _gridRenderer.ApplyTransactionAsync(new DataGridTransaction<TItem>
        {
            Update = rows.ToList()
        });
    }

    /// <summary>
    /// Manually removes rows from the grid using transaction API.
    /// This is more efficient than replacing the entire Items collection.
    /// </summary>
    public async Task RemoveRowsAsync(params TItem[] rows)
    {
        if (_gridRenderer == null || !_initialized)
            throw new InvalidOperationException("DataGrid not initialized");
        
        await _gridRenderer.ApplyTransactionAsync(new DataGridTransaction<TItem>
        {
            Remove = rows.ToList()
        });
        
        // Update count tracking
        _previousItemsHash = Items?.Count() ?? 0;
    }
    
    /// <summary>
    /// Sizes all columns to fit their rendered content using AG Grid's native autoSizeAllColumns().
    /// Useful for on-demand column resizing after data changes.
    /// </summary>
    /// <param name="skipHeader">When true, header text is excluded from width measurement.</param>
    public async Task AutoSizeColumnsAsync(bool skipHeader = false)
    {
        if (_gridRenderer == null || !_initialized)
            throw new InvalidOperationException("DataGrid not initialized");

        await _gridRenderer.AutoSizeColumnsAsync(skipHeader);
    }

    /// <summary>
    /// Manually refreshes the grid display to reflect changes in the underlying data.
    /// This forces a full grid refresh and is useful when:
    /// - Data properties have been modified in-place (without ObservableCollection events)
    /// - You want to ensure the grid reflects the current state of the data
    /// - Debugging or testing scenarios
    /// 
    /// For most scenarios, prefer using ObservableCollection or the transaction APIs
    /// (AddRowsAsync, UpdateRowsAsync, RemoveRowsAsync) which are more efficient.
    /// </summary>
    /// <example>
    /// <code>
    /// // Modify data in-place
    /// foreach (var product in products)
    /// {
    ///     product.Price *= 1.1m; // 10% price increase
    /// }
    /// 
    /// // Force grid to refresh and show updated prices
    /// await gridRef.RefreshAsync();
    /// </code>
    /// </example>
    public async Task RefreshAsync()
    {
        if (_gridRenderer == null || !_initialized)
            throw new InvalidOperationException("DataGrid not initialized");
        
        // For server-side grids, refresh the cache to re-fetch data
        if (RowModelType == DataGridRowModelType.ServerSide)
        {
            await _gridRenderer.RefreshServerSideCacheAsync();
        }
        else if (RowModelType == DataGridRowModelType.BlazorServerSide)
        {
            await _gridRenderer.TriggerBlazorServerSideFetchAsync();
        }
        else
        {
            // For client-side grids, update the data
            await _gridRenderer.UpdateDataAsync(Items);
        }
    }

    /// <summary>
    /// Refreshes the server-side cache, causing the grid to re-fetch data.
    /// This is useful when you need to force a data refresh without changing grid state.
    /// Only works with Server-Side Row Model.
    /// </summary>
    public async Task RefreshServerSideCacheAsync()
    {
        if (_gridRenderer == null || !_initialized)
            throw new InvalidOperationException("DataGrid not initialized");
            
        if (RowModelType != DataGridRowModelType.ServerSide)
            throw new InvalidOperationException("RefreshServerSideCacheAsync only works with Server-Side Row Model");
    
        await _gridRenderer.RefreshServerSideCacheAsync();
    }

    /// <summary>
    /// Gets the current state of the grid from AG Grid.
    /// This returns the actual grid state, not a cached copy.
    /// Useful for persisting grid state to localStorage or a database.
    /// </summary>
    /// <returns>The current grid state including sort, filter, column configuration, and selection.</returns>
    /// <exception cref="InvalidOperationException">Thrown when the grid is not initialized.</exception>
    public async Task<DataGridState> GetStateAsync()
    {
        if (_gridRenderer == null || !_initialized)
        {
            throw new InvalidOperationException("DataGrid not initialized. Ensure the grid has been rendered before calling GetStateAsync.");
        }
        
        return await _gridRenderer.GetStateAsync();
    }
    
    /// <summary>
    /// Computes a hash code for the given DataGridState to detect mutations.
    /// Uses HashCode struct for efficient, deterministic hashing of state properties.
    /// </summary>
    private static int ComputeStateHash(DataGridState state)
    {
        var hash = new HashCode();
        
        // Basic pagination state
        hash.Add(state.PageNumber);
        hash.Add(state.PageSize);
        
        // Sort descriptors
        foreach (var sort in state.SortDescriptors)
        {
            hash.Add(sort.Field);
            hash.Add(sort.Direction);
            hash.Add(sort.Order);
        }
        
        // Filter descriptors
        foreach (var filter in state.FilterDescriptors)
        {
            hash.Add(filter.Field);
            hash.Add(filter.Operator);
            hash.Add(filter.Value);
        }
        
        // Column states
        foreach (var col in state.ColumnStates)
        {
            hash.Add(col.Field);
            hash.Add(col.Visible);
            hash.Add(col.Width);
            hash.Add(col.Pinned);
            hash.Add(col.Order);
            hash.Add(col.Sort);
            hash.Add(col.SortIndex);
            hash.Add(col.AggFunc);
            hash.Add(col.RowGroup);
            hash.Add(col.RowGroupIndex);
            hash.Add(col.Pivot);
            hash.Add(col.PivotIndex);
            hash.Add(col.Flex);
        }
        
        // Selected row IDs
        foreach (var id in state.SelectedRowIds)
        {
            hash.Add(id);
        }
        
        // Row grouping
        foreach (var col in state.RowGroupColumns)
        {
            hash.Add(col);
        }
        
        // Pivot state
        hash.Add(state.PivotMode);
        foreach (var col in state.PivotColumns)
        {
            hash.Add(col);
        }
        
        // Focused cell
        if (state.FocusedCell != null)
        {
            hash.Add(state.FocusedCell.RowIndex);
            hash.Add(state.FocusedCell.ColumnId);
        }
        
        // Sidebar state
        if (state.SideBar != null)
        {
            hash.Add(state.SideBar.Visible);
            hash.Add(state.SideBar.ActivePanel);
        }
        
        // Scroll position
        if (state.Scroll != null)
        {
            hash.Add(state.Scroll.Top);
            hash.Add(state.Scroll.Left);
        }
        
        // Expanded row groups
        foreach (var group in state.ExpandedRowGroups)
        {
            hash.Add(group);
        }
        
        // Pinned rows
        foreach (var row in state.PinnedTopRows)
        {
            hash.Add(row);
        }
        
        foreach (var row in state.PinnedBottomRows)
        {
            hash.Add(row);
        }
        
        // Cell range selection
        foreach (var range in state.CellRangeSelection)
        {
            hash.Add(range.StartRow);
            hash.Add(range.EndRow);
            foreach (var col in range.Columns)
            {
                hash.Add(col);
            }
        }
        
        // Advanced filter model
        if (state.AdvancedFilterModel != null)
        {
            hash.Add(state.AdvancedFilterModel);
        }
        
        // Version
        hash.Add(state.Version);
        
        return hash.ToHashCode();
    }

    /// <summary>
    /// Disposes grid resources and unsubscribes from collections.
    /// </summary>
    public async ValueTask DisposeAsync()
    {
        UnsubscribeFromCollection();
        
        if (_initialized && _gridRenderer != null)
        {
            try
            {
                await _gridRenderer.DisposeAsync();
            }
            catch
            {
                // Ignore disposal errors
            }
        }
    }
    
    /// <summary>
    /// Gets the inline styles for the grid container element.
    /// </summary>
    private string GetGridContainerStyle()
    {
        // Build inline styles for the grid container
        // AG DataGrid requires explicit height to render properly
        var styles = new List<string>();

        if (!_initialized)
        {
            // Add height - default to 300px if not specified
            var height = !string.IsNullOrEmpty(Height) ? Height : "300px";
            styles.Add($"height: {height}");

            // Add width - default to 100% if not specified
            var width = !string.IsNullOrEmpty(Width) ? Width : "100%";
            styles.Add($"width: {width}");
        }

        if (!string.IsNullOrEmpty(InlineStyle))
            styles.Add(InlineStyle);

        return string.Join("; ", styles);
    }

    private string GetGridStyle()
    {
        // Build inline styles for the grid container
        // AG DataGrid requires explicit height to render properly
        var styles = new List<string>();

        // Add height - default to 300px if not specified
        var height = !string.IsNullOrEmpty(Height) ? Height : "300px";
        styles.Add($"height: {height}");

        // Add width - default to 100% if not specified
        var width = !string.IsNullOrEmpty(Width) ? Width : "100%";
        styles.Add($"width: {width}");

        return string.Join("; ", styles);
    }
}

/// <summary>
/// Helper class for proper disposal of collection change subscriptions.
/// </summary>
internal sealed class CollectionChangedSubscription : IDisposable
{
    private readonly INotifyCollectionChanged _observable;
    private readonly NotifyCollectionChangedEventHandler _handler;

    /// <summary>
    /// Initializes a new instance of the <see cref="CollectionChangedSubscription"/> class.
    /// </summary>
    public CollectionChangedSubscription(
        INotifyCollectionChanged observable,
        NotifyCollectionChangedEventHandler handler)
    {
        _observable = observable;
        _handler = handler;
    }

    /// <summary>
    /// Unsubscribes from collection change events.
    /// </summary>
    public void Dispose()
    {
        _observable.CollectionChanged -= _handler;
    }
}
