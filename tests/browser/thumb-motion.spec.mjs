import {test} from 'node:test';
import assert from 'node:assert/strict';
import {thumbMotion, motionModeChanged, motionSettings} from '../../demo/NeoUI.Demo.Shared/wwwroot/glass/thumb-motion.js';

// Advance the real spring scheduler at a fixed cadence without wall-clock
// timing assertions. This test runs isolated from the browser suite.
for (const hz of [60,120]) test('lens response at '+hz+' Hz',t=>{
    const timeline={currentTime:0};
    let frame;
    const host={
        document:{timeline},matchMedia:()=>({matches:false}),
        requestAnimationFrame:fn=>{frame=fn;return 1;},
        cancelAnimationFrame:()=>frame=null
    };
    Object.assign(globalThis,host);
    const lens=thumbMotion(()=>{});
    t.after(()=>{
        lens.stop();
        for(const key of Object.keys(host)) delete globalThis[key];
    });
    function step() {
        const callback=frame;
        frame=null;
        timeline.currentTime+=1000/hz;
        callback?.(timeline.currentTime);
    }
    lens.configure({slow:1,separate:true,bounce:.38,flex:1,optics:1,hold:220});
    lens.press();
    const sweep=[];
    for(let i=1;i<=hz;i++) {
        lens.track(i*360/hz);
        step();
        sweep.push(lens.flex);
        assert.ok(lens.amount>=0 && lens.amount<=1);
    }
    assert.ok(Math.max(...sweep)>.4,'stretches on acceleration');
    assert.ok(Math.abs(sweep.at(-1))<.05,'recovers at constant speed');
    const stop=[];
    for(let i=0;i<hz;i++) {
        step();
        stop.push(lens.flex);
    }
    assert.ok(Math.min(...stop)<-.3,'compresses on braking');
    assert.equal(lens.flex,0);
    lens.release(true);
    for(let i=0;i<hz;i++) step();
    assert.equal(lens.amount,0);
    assert.equal(lens.expansion,0);
    assert.ok(!frame,'no idle frames');
});

test('motion options keep the longer selection travel and the original response independent',()=>{
    const values = new Map();
    const style = {getPropertyValue:key=>values.get(key) ?? ''};
    const defaults = motionSettings(style,true,1);
    assert.deepEqual(defaults,{slow:1,refined:true,acceleration:true,flex:1,
        separate:true,bounce:.38,optics:1,hold:220});
    assert.equal(motionSettings(style,true,1,250).flex,.4);
    assert.equal(motionSettings(style,true,1,0).flex,0);
    const original = motionSettings(style,false,1);
    assert.equal(original.separate,false);
    assert.equal(original.flex,0);
    assert.ok(motionModeChanged(defaults,original));
    values.set('--thumb-bounce','0');
    values.set('--thumb-hold','0');
    const tuned = motionSettings(style,true,4);
    assert.equal(tuned.bounce,0);
    assert.equal(tuned.hold,0);
    assert.equal(motionModeChanged(defaults,tuned),false);
    values.set('--thumb-flex','0');
    assert.ok(motionModeChanged(tuned,motionSettings(style,true,4)));
});
