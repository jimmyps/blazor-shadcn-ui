// Opt-in Component Lab diagnostics. Only observe the two sample bars and
// keep three gestures in this page. No storage, network, or Blazor calls.
customElements.define('neo-selection-trace', class extends HTMLElement {
    connectedCallback() {
        const preview = this.closest('.studio-preview');
        const history = [];
        this.textContent = 'Local drag trace · Drag a selection to start';
        this.events = new AbortController();
        const options = {capture:true, signal:this.events.signal};
        const name = button => button?.textContent.trim() || '–';
        const coords = e => Math.round(e.clientX) + ',' + Math.round(e.clientY);
        let drag;
        const paint = () => {
            const selected = drag.bar.querySelector(':scope > :is([aria-current=page],[aria-checked=true])');
            history[0] = drag.start + ' → ' + (drag.move || '–') + ' → ' + drag.end +
                (drag.lost ? (drag.zero ? ' (capture lost, buttons=0)' : ' (capture lost)') : '') + '\nClick ' + (drag.clicks.join(', ') || '–') +
                ' · Selected ' + name(selected);
            this.textContent = history.join('\n');
        };
        preview.addEventListener('pointerdown', e => {
            const bar = e.target.closest('[data-neo-selection]');
            if (!bar || !e.isPrimary) return;
            drag = {bar, id:e.pointerId, start:e.pointerType+' '+coords(e), clicks:[], end:''};
            history.unshift('');
            history.length = Math.min(history.length,3);
        },options);
        window.addEventListener('pointermove', e => {
            if (!drag || drag.end || e.pointerId!==drag.id) return;
            drag.move=coords(e);
            if (drag.lost && e.buttons===0) drag.zero=true;
        },options);
        window.addEventListener('lostpointercapture', e => {
            if (drag && !drag.end && e.target===drag.bar && e.pointerId===drag.id) drag.lost=true;
        },options);
        for (const type of ['pointerup','pointercancel','blur']) {
            window.addEventListener(type,e=>{
                if (!drag || drag.end || (type==='blur' ? e.target!==window : e.pointerId!==drag.id)) return;
                drag.end = type==='pointerup' ? coords(e) : type;
                paint();
            },options);
        }
        preview.addEventListener('click', e=>{
            const button = e.target.closest('button');
            if (!drag || !button || !drag.bar.contains(button)) return;
            drag.clicks.push(name(button)+(e.isTrusted ? ' (native)' : ''));
            paint();
        },options);
        this.changes = new MutationObserver(()=>{ if (drag?.end) paint(); });
        this.changes.observe(preview,{subtree:true,attributeFilter:['aria-checked','aria-current']});
    }
    disconnectedCallback() {
        this.events.abort();
        this.changes.disconnect();
    }
});
