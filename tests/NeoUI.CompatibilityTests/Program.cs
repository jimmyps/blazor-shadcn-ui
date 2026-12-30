using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Web;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.JSInterop;
using NeoUI.Blazor;
using NeoUI.Blazor.Extensions;
using NeoUI.Blazor.Primitives;
using NeoUI.Blazor.Primitives.Extensions;
using NeoUI.Blazor.Services;

if (ThemePreset.Liquid != (ThemePreset.Luma with
    { Name = "Liquid", StyleVariant = StyleVariant.Liquid, Material = MaterialPreset.Liquid }))
    throw new Exception("Liquid must inherit Luma's theme defaults.");

foreach (var key in new[] { "SelectContent.Inner", "SelectItem.Root", "Menu.Inner", "Menu.SubTrigger",
    "DropdownMenu.Item", "Menubar.Item", "ContextMenu.Item", "Command.Item", "NavigationMenu.Link" })
{
    var baseline = StyleVariant.Luma.GetClasses(key);
    if (baseline is null || StyleVariant.Liquid.GetClasses(key) != baseline)
        throw new Exception($"Liquid must inherit Luma spacing for {key}.");
}

foreach (var key in new[] { "Menu.CheckboxItem", "Menu.RadioItem" })
{
    var classes = StyleVariant.Liquid.GetClasses(key);
    if (classes == StyleVariant.Luma.GetClasses(key) ||
        !ClassNames.cn("py-1.5 pl-8 pr-2", classes).Contains("py-2") ||
        ClassNames.cn("py-1.5 pl-8 pr-2", classes, "py-1").Contains("py-2"))
        throw new Exception($"Liquid must override {key} spacing and respect custom classes.");
}

if (typeof(IAsyncDisposable).IsAssignableFrom(typeof(CheckboxPrimitive))) throw new Exception("Checkbox must not expose a per-instance asynchronous disposal contract.");

foreach (var initial in new[] { InteractionMode.Blazor, InteractionMode.Browser }) {
    var sidebar = new SidebarPolicyProbe();
    typeof(SidebarProvider).GetProperty("InteractionDefaults", System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic)!
        .SetValue(sidebar, Microsoft.Extensions.Options.Options.Create(new InteractionOptions()));
    sidebar.Apply(initial); sidebar.Apply(initial);
    var rejected = false;
    try { sidebar.Apply(initial == InteractionMode.Browser ? InteractionMode.Blazor : InteractionMode.Browser); }
    catch (InvalidOperationException ex) when (ex.Message.Contains("@key")) { rejected = true; }
    if (!rejected) throw new Exception("SidebarProvider must reject runtime interaction-mode changes.");
}
var services = new ServiceCollection().AddLogging();
services.AddNeoUIPrimitives();
services.AddNeoUIComponents();
services.AddSingleton<IJSRuntime, NoInterop>();
await using var provider = services.BuildServiceProvider();
await using var renderer = new HtmlRenderer(provider, provider.GetRequiredService<ILoggerFactory>());
await renderer.Dispatcher.InvokeAsync(async () => {
    RenderFragment menu = b =>
    {
        b.OpenComponent<Menubar>(0);
        b.AddAttribute(1, "ChildContent", (RenderFragment)(item =>
        {
            item.OpenComponent<MenubarItem>(0);
            item.AddAttribute(1, "Inset", true);
            item.AddAttribute(2, "Class", "py-3");
            item.CloseComponent();
        }));
        b.CloseComponent();
    };
    var liquid = await renderer.RenderComponentAsync<AppProvider>(ParameterView.FromDictionary(new Dictionary<string, object?>
    {
        ["Material"] = MaterialPreset.Liquid, ["ChildContent"] = menu
    }));
    var markup = liquid.ToHtmlString();
    if (!markup.Contains("px-3") || !markup.Contains("pl-8") || !markup.Contains("py-3") || markup.Contains("py-2"))
        throw new Exception("A Liquid menu must retain both its explicit inset and caller padding.");

    var cycle = new CyclicValue();
    RenderFragment child = b => { b.OpenComponent<RadioGroupItemPrimitive<CyclicValue>>(0); b.AddAttribute(1,"Value",cycle); b.CloseComponent(); };
    var radio = await renderer.RenderComponentAsync<RadioGroupPrimitive<CyclicValue>>(ParameterView.FromDictionary(new Dictionary<string,object?> { ["Value"] = cycle, ["ChildContent"] = child }));
    if (!radio.ToHtmlString().Contains("radiogroup")) throw new Exception("Default radio did not render.");
    var host = await renderer.RenderComponentAsync<BrowserStateHost>(ParameterView.FromDictionary(new Dictionary<string,object?> { ["Enabled"] = false, ["Values"] = new[]{"one"}, ["FieldOptions"] = cycle, ["ChildContent"] = (RenderFragment)(b=>b.AddContent(0,"Legacy content")) }));
    foreach (var type in new[]{typeof(CheckboxPrimitive),typeof(SwitchPrimitive)}) {
        var rendered = await renderer.RenderComponentAsync(type, ParameterView.FromDictionary(new Dictionary<string,object?> { ["Name"] = "legacy-field", ["Required"] = true }));
        var html = rendered.ToHtmlString();
        if (!html.Contains("name=\"legacy-field\"") || !html.Contains("required")) throw new Exception("Legacy Name/Required attributes were lost.");
    }
    var currency = await renderer.RenderComponentAsync<CurrencyInput<decimal?>>(ParameterView.FromDictionary(new Dictionary<string,object?>
    {
        ["Value"] = 98.76543m, ["Currency"] = "EUR", ["Culture"] = "de-DE"
    }));
    var currencyHtml = currency.ToHtmlString();
    if (!currencyHtml.Contains("data-neo-currency-edit") || !currencyHtml.Contains("data-neo-number-decimal=\",\""))
        throw new Exception("Default CurrencyInput did not render localized editing attributes.");
    if (host.ToHtmlString() != "Legacy content") throw new Exception("Disabled host must remain a transparent render wrapper.");
});
Console.WriteLine("Passed: Liquid menu defaults and overrides, default RadioGroup, CurrencyInput and disabled shared host with JSON reflection disabled.");
public sealed class CyclicValue { public CyclicValue Self => this; }
public sealed class NoInterop : IJSRuntime {
    public ValueTask<T> InvokeAsync<T>(string identifier, object?[]? args) => throw new Exception("Static rendering must not invoke JavaScript.");
    public ValueTask<T> InvokeAsync<T>(string identifier, CancellationToken cancellationToken, object?[]? args) => InvokeAsync<T>(identifier,args);
}

public sealed class SidebarPolicyProbe : SidebarProvider {
    public void Apply(InteractionMode mode) { InteractionMode = mode; base.OnParametersSet(); }
}
