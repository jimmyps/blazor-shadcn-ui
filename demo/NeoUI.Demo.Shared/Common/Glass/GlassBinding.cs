using Microsoft.JSInterop;

namespace NeoUI.Demo.Shared.Common.Glass;

// One binding per stable host (or group of hosts) on Blazor's renderer context.
// The browser owns the animation loop. Only rendered settings cross this boundary.
internal sealed class GlassBinding(string module, string factory, bool applyOnMount = false) : IAsyncDisposable
{
    private IJSObjectReference? _module;
    private IJSObjectReference? _controller;
    private Task _pending = Task.CompletedTask;
    private int _revision;
    private bool _disposed;

    public Task RenderAsync(IJSRuntime js, object host, object? settings = null)
    {
        if (_disposed) return Task.CompletedTask;
        return _pending = ApplyAsync(_pending, ++_revision, js, host, settings);
    }

    private async Task ApplyAsync(Task previous, int revision, IJSRuntime js, object host, object? settings)
    {
        await previous;
        if (_disposed || revision != _revision) return;
        try
        {
            _module ??= await js.InvokeAsync<IJSObjectReference>("import", $"./_content/NeoUI.Demo.Shared/glass/{module}.js");
            if (_disposed || revision != _revision) return;
            if (_controller is null)
            {
                _controller = await _module.InvokeAsync<IJSObjectReference>(factory, host, settings);
                if (!applyOnMount || _disposed || revision != _revision) return;
            }
            if (settings is not null) await _controller.InvokeVoidAsync("apply", settings);
        }
        catch (JSDisconnectedException) { }
        catch (TaskCanceledException) { }
        catch (JSException) { /* Optional enhancement failed. Keep the native control and CSS fallback. */ }
    }

    public async ValueTask DisposeAsync()
    {
        if (_disposed) return;
        _disposed = true;
        await _pending;
        if (_controller is not null)
        {
            try { await _controller.InvokeVoidAsync("destroy"); }
            catch (JSDisconnectedException) { }
            catch (TaskCanceledException) { }
            catch (JSException) { /* Still release both interop references. */ }
            await ReleaseAsync(_controller);
        }
        if (_module is not null) await ReleaseAsync(_module);
    }

    private static async ValueTask ReleaseAsync(IJSObjectReference reference)
    {
        try { await reference.DisposeAsync(); }
        catch (JSDisconnectedException) { }
        catch (TaskCanceledException) { }
    }
}
