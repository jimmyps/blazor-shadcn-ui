// Animate only a decorative shell between the two rectangles. NeoUI retains
// focus, hit testing, selection and the floating portal's position transform.
const motion = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active), (prefers-reduced-transparency: reduce), (prefers-contrast: more)');
function stop(state) {
    state.flight?.cancel();
    for (const fade of state.fades ?? []) fade.cancel();
    if (state.sheet) {
        state.sheet.closest('.material-popup')?.removeAttribute('data-opening');
        state.sheet.removeAttribute('style');
    }
    state.ghost?.remove();
    state.sheet = state.ghost = state.flight = state.fades = null;
}

// Reversing a close must resume the visible ink, including the early
// fade-out keyframe. Animation progress alone is not its opacity.
function labelOpacity(state, open) {
    const label=state.fades?.[0]?.effect.target;
    return label ? Number(getComputedStyle(label).opacity) : open ? 0 : 1;
}

// Animate the glass and its labels on one browser timeline. Real portal
// content keeps its final layout and hit targets throughout the opening.
function animatePopup(state, {open,target,box,start,end,radius,labels,textOpacity}) {
    const timing = {duration:state.duration ?? (open ? 240 : 180), fill:'both'};
    const shape = (rect,radius) => {
        const x=rect.width/box.width, y=rect.height/box.height;
        return {
            transform:`translate(${rect.left-box.left}px,${rect.top-box.top}px) scale(${x},${y})`,
            borderRadius:`${radius/x}px / ${radius/y}px`
        };
    };
    state.fades = labels.map(label=>open
        ? label.animate([{opacity:textOpacity},{opacity:1}],{...timing,easing:'cubic-bezier(.45,0,.35,1)'})
        : label.animate([{opacity:textOpacity,easing:'ease-out'},{offset:.6,opacity:0},{opacity:0}],timing));
    const from = shape(start,open ? Math.min(start.width,start.height)/2 : radius);
    const to = shape(end,open ? radius : Math.min(end.width,end.height)/2);
    // Retrace the opening path. Keep the shrinking glass visible until
    // the labels have receded, then dissolve at the adjoining edge.
    const frames = open ? [from,to] : [
        {...from,opacity:1},
        {offset:.45,opacity:1,easing:'ease-in'},
        {...to,opacity:0}
    ];
    const easing=open ? 'cubic-bezier(.15,.9,.28,1)' : 'cubic-bezier(.36,.04,.54,1)';
    const flight = state.flight = target.animate(frames,{...timing,easing});
    if (open && labels[0]?.classList.contains('note-rows')) {
        // Tall panels can reveal text well outside the growing glass. A paint
        // mask follows the sheet without clipping any live pointer targets.
        const mask=rect=>({
            maskImage:'linear-gradient(black,black)',maskRepeat:'no-repeat',
            maskPosition:`${rect.left-box.left}px ${rect.top-box.top}px`,
            maskSize:`${rect.width}px ${rect.height}px`
        });
        state.fades.push(labels[0].animate([mask(start),mask(end)],{...timing,easing}));
    }
    flight.onfinish = () => { if(state.flight===flight) stop(state); };
}

function popupOrigin(button,box,child=false) {
    if (!child) return {width:button.width,height:button.height,left:button.left,
        top:box.top<button.top ? button.top-button.height : button.bottom};
    const size=Math.min(button.height,box.width,box.height);
    return {width:size,height:size,top:button.top+(button.height-size)/2,
        left:box.left<button.left ? button.left-size : button.right};
}

export {motion, stop, labelOpacity, animatePopup, popupOrigin};
