// Shared visual response for the control and selection lenses. The real field and its
// pointer position never wait for any of these springs.
import { createSpring } from './spring.js';

// Read only on configuration changes. Each control keeps its own travel
// distance and flex sensitivity, while the response and defaults are shared.
export function motionSettings(style, refined, slow, flexDivisor = 100) {
    function read(name, fallback) {
        const value = parseFloat(style.getPropertyValue('--thumb-' + name));
        return Number.isFinite(value) ? value : fallback;
    }
    const acceleration = refined && !!read('acceleration', 1);
    return {
        slow, refined, acceleration,
        flex: acceleration && flexDivisor ? read('flex', 100) / flexDivisor : 0,
        separate: refined && !!read('separate', 1),
        bounce: read('bounce', 38) / 100,
        optics: read('optics', 100) / 100,
        hold: read('hold', 220)
    };
}

export function motionModeChanged(previous, next) {
    return previous && (previous.refined !== next.refined || previous.separate !== next.separate ||
        previous.acceleration !== next.acceleration || (previous.flex > 0) !== (next.flex > 0));
}

export function thumbMotion(draw, linked = { stiffness:625, damping:42 }) {
    let size = 0, light = 0, fast = 0, slow = 0;
    let settings, pressedAt = -Infinity, timer, lowering = false;
    const geometry = createSpring(0,625,42,v=>size=v,draw);
    const optics = createSpring(0,625,50,v=>light=v,draw);

    // Compare speed over two time scales. Both observers converge to the same
    // speed on a steady sweep. The faster one leads at takeoff and falls below
    // the slower one on braking. Neither observer drives the actual position.
    function measureSpeed(update) {
        // Compare distance per frame. Instantaneous end-of-frame velocities
        // differ even at constant pointer speed on a sampled input stream.
        let previous = 0;
        return (x, velocity, dt) => {
            update(dt && velocity ? Math.abs(x-previous)/dt : 0);
            previous = x;
        };
    }
    const recent = createSpring(0,3600,120,measureSpeed(v=>fast=v),draw);
    const history = createSpring(0,400,40,measureSpeed(v=>slow=v),draw);
    // Selection can bounce on pickup, but its return should follow the
    // critically damped optical fade all the way to the resting silhouette.
    function tuneGeometry() {
        const rate = 1/settings.slow;
        if (lowering && settings.settleWithOptics && settings.separate) {
            const opticalRate = 25*settings.optics*rate;
            geometry.tune(opticalRate*opticalRate,2*opticalRate);
        } else {
            geometry.tune((settings.separate ? 625 : linked.stiffness)*rate*rate,
                (settings.separate ? 50*(1-settings.bounce) : linked.damping)*rate);
        }
    }
    function lower() {
        lowering = true;
        tuneGeometry();
        geometry.set(0,false,settings.settleWithOptics && settings.separate ? 0 : undefined);
        if (settings.separate) optics.set(0);
    }
    function press() {
        clearTimeout(timer);
        pressedAt = performance.now();
        lowering = false;
        tuneGeometry();
        geometry.set(1);
        if (settings.separate) optics.set(1);
    }
    return {
        configure(next) {
            const rate = 1/next.slow;
            const opticalRate = 25*next.optics*rate;
            settings = next;
            tuneGeometry();
            optics.tune(opticalRate*opticalRate,2*opticalRate);
            recent.tune(3600*rate*rate,120*rate);
            history.tune(400*rate*rate,40*rate);
        },
        get amount() {
            return Math.max(0, Math.min(1,settings.separate ? light : size));
        },
        get expansion() {
            return settings.separate ? Math.max(0,Math.min(1.3,size)) : this.amount;
        },
        get flex() {
            const delta = (fast-slow)*settings.slow;
            return settings.flex > 0 ? Math.max(-.55,Math.tanh(delta*settings.flex/240)) : 0;
        },
        track(px, reset = false) {
            if (settings.flex <= 0) return;
            recent.set(px,reset);
            history.set(px,reset);
        },
        press,
        release(cancelled = false) {
            clearTimeout(timer);
            const remaining = settings.hold*settings.slow - (performance.now()-pressedAt);
            if (!cancelled && settings.separate && remaining > 0) timer = setTimeout(lower,remaining);
            else lower();
        },
        pulse(ms) {
            press();
            timer = setTimeout(lower,ms*settings.slow);
        },
        reset() {
            this.stop();
            geometry.set(0,true);
            optics.set(0,true);
            fast = slow = 0;
        },
        stop() {
            clearTimeout(timer);
            for (const spring of [geometry,optics,recent,history]) spring.stop();
        }
    };
}
