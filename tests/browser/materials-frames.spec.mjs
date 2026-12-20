import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// Load the browser ES module without imposing an npm module type on the demo.
const code = await readFile(new URL('../../demo/NeoUI.Demo.Shared/wwwroot/glass/frames.js', import.meta.url));
const {createFrameTask} = await import('data:text/javascript;base64,' + code.toString('base64'));

test('coalesces, reads before paint, wakes on demand and cancels the last frame', () => {
    const queue = new Map(), calls = [];
    let id = 0;
    globalThis.document = { hidden:false };
    globalThis.requestAnimationFrame = fn => {queue.set(++id,fn); return id};
    globalThis.cancelAnimationFrame = token => queue.delete(token);
    function tick() {
        const batch = [...queue.values()];
        queue.clear();
        batch.forEach(fn => fn());
    }
    const first = createFrameTask(() => {
        calls.push('read 1');
        return () => calls.push('paint 1');
    });
    const second = createFrameTask(() => {
        calls.push('read 2');
        return () => calls.push('paint 2');
    });
    first.wake();
    first.wake();
    second.wake();
    assert.equal(queue.size,1);
    tick();
    assert.deepEqual(calls,['read 1','read 2','paint 1','paint 2']);
    assert.equal(queue.size,0);
    first.wake();
    second.wake();
    first.destroy();
    tick();
    assert.deepEqual(calls.slice(4),['read 2','paint 2']);
    document.hidden=true;
    second.wake();
    assert.equal(queue.size,0);
    document.hidden=false;
    second.wake();
    assert.equal(queue.size,1);
    second.destroy();
    second.wake();
    assert.equal(queue.size,0);
});
