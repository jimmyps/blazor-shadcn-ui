export function observe(dotNet) {
    const desktop = window.matchMedia('(min-width: 768px)');
    const notify = () => {
        dotNet.invokeMethodAsync('SetDateRangeMobileViewport', !desktop.matches).catch(() => {
            // The component can be disposed while a viewport notification is in flight.
        });
    };

    desktop.addEventListener('change', notify);
    notify();

    return { dispose: () => desktop.removeEventListener('change', notify) };
}
