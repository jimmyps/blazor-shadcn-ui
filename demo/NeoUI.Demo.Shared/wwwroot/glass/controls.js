import { mountField } from '../../NeoUI.Blazor/glass/field.js';

export function mount(root) {
    const grid = root.querySelector('.grid-switch');
    const rail = root.querySelector('.exposure-rail');
    root.dataset.controlsReady = '';
    const stopSwitch = mountField(root, {
        studio:true, owner:grid, button:grid.querySelector('button'),
        track:grid.querySelector('.switch-track'), thumb:grid.querySelector('[data-neo-field-state]')
    });
    const stopSlider = mountField(root, {
        studio:true, owner:root.querySelector('.camera'), range:rail.querySelector('input'),
        track:rail.querySelector('.exposure-track'), thumb:rail.querySelector('.exposure-thumb')
    });
    return { destroy() {
        stopSwitch();
        stopSlider();
        delete root.dataset.controlsReady;
    }};
}
