// Snap points are fractions of the visible viewport. Only committed index
// changes cross the Blazor boundary, including releases outside the handle.
const instances = new Map();

export function init(instanceId, dotNetRef, element, snapPoints, initialIndex = 0) {
    dispose(instanceId);
    if (!snapPoints?.length) return;

    const handle = element.querySelector('[data-drawer-handle]');
    const liquid = element.dataset.neoModal === 'drawer';
    const viewport = () => liquid ? window.visualViewport?.height || innerHeight : innerHeight;
    let current = Math.min(snapPoints.length - 1, Math.max(initialIndex, 0));
    let drag, animation;
    const events = new AbortController();
    const options = {signal:events.signal};
    const touchAction = handle?.style.touchAction;

    function settled() {
        animation = null;
        element.removeAttribute('data-neo-resizing');
        element.querySelector(':scope > [data-neo-chrome=card] > neo-material-face')?.binding?.refresh();
    }

    function snap(index) {
        if (index < 0 || index >= snapPoints.length) return;
        const from = element.getBoundingClientRect().height;
        animation?.cancel();
        current = index;
        const point = snapPoints[index];
        if (liquid) {
            element.style.setProperty('--neo-snap', point * 100);
            element.style.removeProperty('--neo-drag-height');
        } else {
            element.style.height = element.style.maxHeight = point * 100 + 'vh';
        }
        const to = element.getBoundingClientRect().height;
        const css = getComputedStyle(element);
        const time = liquid && css.getPropertyValue('--neo-liquid-drawer-snap').trim();
        const duration = time ? parseFloat(time) * (time.endsWith('ms') ? 1 : 1000) : 300;
        if (Math.abs(to - from) < 1 || !(duration > 0) || matchMedia('(prefers-reduced-motion:reduce)').matches) {
            settled();
            return;
        }
        element.setAttribute('data-neo-resizing','');
        const frame = height => liquid ? {height:height+'px'} : {height:height+'px',maxHeight:height+'px'};
        animation = element.animate([frame(from),frame(to)],{duration,easing:'cubic-bezier(.32,.72,0,1)'});
        animation.onfinish = settled;
    }

    function start(event) {
        if (drag || !event.isPrimary || event.button !== 0) return;
        event.preventDefault();
        handle.setPointerCapture(event.pointerId);
        drag = {id:event.pointerId, y:event.clientY, height:element.getBoundingClientRect().height};
        element.setAttribute('data-neo-resizing','');
        animation?.cancel();
        move(event);
    }

    function move(event) {
        if (drag?.id !== event.pointerId) return;
        const height = Math.max(50, drag.height + drag.y - event.clientY) + 'px';
        if (liquid) element.style.setProperty('--neo-drag-height', height);
        else element.style.height = element.style.maxHeight = height;
    }

    function release() {
        const id = drag.id;
        drag = null;
        if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id);
    }

    function cancel(event) {
        if (!drag || (event.pointerId != null && event.pointerId !== drag.id)) return;
        release();
        snap(current);
    }

    function end(event) {
        if (drag?.id !== event.pointerId) return;
        move(event);
        const fraction = (drag.height + drag.y - event.clientY) / viewport();
        release();
        const nearest = snapPoints.reduce((best, point, i) =>
            Math.abs(point - fraction) < Math.abs(snapPoints[best] - fraction) ? i : best, 0);
        const changed = current !== nearest;
        snap(nearest);
        if (changed) dotNetRef.invokeMethodAsync('OnSnapIndexChangedFromJs', nearest);
    }

    if (handle) {
        handle.style.touchAction = 'none';
        handle.addEventListener('pointerdown', start, options);
        handle.addEventListener('pointermove', move, options);
        handle.addEventListener('pointerup', end, options);
        handle.addEventListener('pointercancel', cancel, options);
        handle.addEventListener('lostpointercapture', cancel, options);
        window.addEventListener('blur', cancel, options);
    }
    instances.set(instanceId, {
        snap(index) {
            if (drag) release();
            snap(index);
        },
        dispose() {
            events.abort();
            if (drag) release();
            animation?.cancel();
            if (handle) handle.style.touchAction = touchAction;
            element.removeAttribute('data-neo-resizing');
            element.style.removeProperty('--neo-drag-height');
        }
    });
}

export function snapTo(instanceId, index) {
    instances.get(instanceId)?.snap(index);
}

export function dispose(instanceId) {
    instances.get(instanceId)?.dispose();
    instances.delete(instanceId);
}
