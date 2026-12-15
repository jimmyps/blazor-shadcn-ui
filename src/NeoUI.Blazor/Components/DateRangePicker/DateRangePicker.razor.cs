using Microsoft.AspNetCore.Components;
using Microsoft.JSInterop;

namespace NeoUI.Blazor;

public partial class DateRangePicker : IAsyncDisposable
{
    private const int MonthBatchSize = 3;
    private const string MobileSheetClass = "flex h-[85dvh] max-h-[85dvh] flex-col gap-0 overflow-hidden rounded-t-xl p-0";
    private NeoUI.Blazor.Primitives.InteractionMode EffectiveInteractionMode =>
        InteractionDefaults.Value.Resolve(InteractionMode, InteractionPolicy, NeoUI.Blazor.Primitives.InteractionFamily.Selection);
    private bool _isMobile;
    private bool _mobileOpen;
    private bool _disposed;
    private DateOnly? _mobileStart;
    private DateOnly? _mobileEnd;
    private DateOnly? _desktopStartOnOpen;
    private DateOnly? _desktopEndOnOpen;
    private DateOnly _mobileFirstMonth;
    private DateOnly _mobileLastMonth;
    private Task? _viewportInitialization;
    private IJSObjectReference? _viewportModule;
    private IJSObjectReference? _viewportObserver;
    private DotNetObjectReference<DateRangePicker>? _viewportReference;

    [Inject] private IJSRuntime JS { get; set; } = default!;

    private string FromLabel => StartDateLabel ?? Localizer["DateRangePicker.From"];
    private string ToLabel => EndDateLabel ?? Localizer["DateRangePicker.To"];
    private DateOnly FirstSelectableMonth => StartOfMonth(MinDate ?? DateOnly.MinValue);
    private DateOnly LastSelectableMonth => StartOfMonth(MaxDate ?? DateOnly.MaxValue);
    private bool CanApplyMobile => _mobileStart is { } start && _mobileEnd is { } end &&
        start <= end && IsSelectable(start) && IsSelectable(end);

    private async Task ObserveViewportAsync()
    {
        try
        {
            _viewportModule = await JS.InvokeAsync<IJSObjectReference>("import",
                "./_content/NeoUI.Blazor/js/date-range-viewport.js");
            _viewportReference = DotNetObjectReference.Create(this);
            _viewportObserver = await _viewportModule.InvokeAsync<IJSObjectReference>("observe", _viewportReference);
        }
        catch (Exception ex) when (ex is JSException or OperationCanceledException or ObjectDisposedException)
        {
            // The desktop picker remains usable when JS interop is unavailable.
        }
    }

    /// <summary>Synchronizes the picker presentation with the viewport.</summary>
    [JSInvokable]
    public Task SetDateRangeMobileViewport(bool mobile) => InvokeAsync(() =>
    {
        if (_disposed || _isMobile == mobile) return;

        if (_isOpen && ShowButtons)
        {
            _startDate = _desktopStartOnOpen;
            _endDate = _desktopEndOnOpen;
            UpdateCalendarMonths();
        }

        _isMobile = mobile;
        _isOpen = false;
        _mobileOpen = false;
        if (mobile) ResetMobileDraft();
        StateHasChanged();
    });

    private void SetDesktopOpen(bool open)
    {
        if (open && !_isOpen)
        {
            _desktopStartOnOpen = _startDate;
            _desktopEndOnOpen = _endDate;
        }

        _isOpen = open;
    }

    private void SetMobileOpen(bool open)
    {
        _mobileOpen = open;
        if (open) ResetMobileDraft();
    }

    private void ResetMobileDraft()
    {
        _mobileStart = _startDate;
        _mobileEnd = _endDate;
        ResetMobileMonths(_mobileStart ?? _mobileEnd ?? DateOnly.FromDateTime(DateTime.Today));
    }

    private void ResetMobileMonths(DateOnly date)
    {
        _mobileFirstMonth = ShiftMonth(StartOfMonth(date), 0);
        _mobileLastMonth = ShiftMonth(_mobileFirstMonth, MonthBatchSize - 1);
    }

    private void ShowEarlierMonths() => _mobileFirstMonth = ShiftMonth(_mobileFirstMonth, -MonthBatchSize);
    private void ShowLaterMonths() => _mobileLastMonth = ShiftMonth(_mobileLastMonth, MonthBatchSize);

    private IEnumerable<DateOnly> GetMobileMonths()
    {
        for (var month = _mobileFirstMonth; month <= _mobileLastMonth; month = month.AddMonths(1))
        {
            yield return month;
            if (month == _mobileLastMonth) yield break;
        }
    }

    private DateOnly ShiftMonth(DateOnly month, int count)
    {
        var first = FirstSelectableMonth;
        var last = LastSelectableMonth;
        var offset = month.Year * 12 + month.Month + count;
        if (offset <= first.Year * 12 + first.Month) return first;
        if (offset >= last.Year * 12 + last.Month) return last;
        return month.AddMonths(count);
    }

    private static DateOnly StartOfMonth(DateOnly date) => new(date.Year, date.Month, 1);

    private DateOnly? GetMobileMonthSelection(DateOnly month)
    {
        if (_mobileEnd is { } end && StartOfMonth(end) == month) return end;
        if (_mobileStart is { } start && StartOfMonth(start) == month) return start;
        return null;
    }

    private bool IsSelectable(DateOnly date) =>
        (MinDate is null || date >= MinDate) && (MaxDate is null || date <= MaxDate) &&
        IsDateDisabled?.Invoke(date) != true;

    private string FormatMobileDate(DateOnly? date) => date?.ToString(DateFormat ?? "d", EffectiveCulture) ?? "—";

    private string GetMobileCalendarClass() => ClassNames.cn(
        "block w-full border-0 bg-transparent !shadow-none p-0 [&>div>div]:w-full [&_th]:flex-1 [&_td]:min-w-0 [&_td]:flex-1 [&_td>button]:h-11 [&_td>button]:w-full",
        CalendarClass);

    private async Task SelectMobileDateAsync(DateOnly? value)
    {
        if (value is not { } date || !IsSelectable(date)) return;

        if (_mobileStart is not { } start || _mobileEnd.HasValue)
        {
            _mobileStart = date;
            _mobileEnd = null;
            return;
        }

        (_mobileStart, _mobileEnd) = date < start ? (date, start) : (start, date);
        if (!ShowButtons) await ApplyMobileAsync();
    }

    private async Task SelectMobilePresetAsync(DateOnly start, DateOnly end)
    {
        if (!IsSelectable(start) || !IsSelectable(end)) return;
        (_mobileStart, _mobileEnd) = (start, end);
        ResetMobileMonths(start);
        if (!ShowButtons) await ApplyMobileAsync();
    }

    private Task ClearMobileAsync()
    {
        _mobileStart = _mobileEnd = null;
        return ClearSelection();
    }

    private async Task ApplyMobileAsync()
    {
        if (!CanApplyMobile) return;
        await PublishDatesAsync(_mobileStart, _mobileEnd);
        _mobileOpen = false;
    }

    public async ValueTask DisposeAsync()
    {
        _disposed = true;
        if (_viewportInitialization is not null) await _viewportInitialization;

        try
        {
            if (_viewportObserver is not null)
            {
                await _viewportObserver.InvokeVoidAsync("dispose");
                await _viewportObserver.DisposeAsync();
            }

            if (_viewportModule is not null) await _viewportModule.DisposeAsync();
        }
        catch (Exception ex) when (ex is JSException or OperationCanceledException or ObjectDisposedException)
        {
        }
        finally
        {
            _viewportReference?.Dispose();
        }
    }
}
