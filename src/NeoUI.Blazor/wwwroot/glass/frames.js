// One browser frame for all invalidated surfaces. Read geometry before painting.
const jobs = new Map();
let frame = 0;

function flush() {
    frame = 0;
    const work = [...jobs];
    jobs.clear();
    const paints = work.map(([owner, read]) => owner.live && read());
    paints.forEach((paint, i) => {
        if (paint && work[i][0].live) paint();
    });
}

export function createFrameTask(read) {
    const task = {
        live: true,
        wake() {
            if (!task.live || document.hidden) return;
            jobs.set(task, read);
            if (!frame) frame = requestAnimationFrame(flush);
        },
        destroy() {
            task.live = false;
            jobs.delete(task);
            if (!jobs.size && frame) {
                cancelAnimationFrame(frame);
                frame = 0;
            }
        }
    };
    return task;
}
