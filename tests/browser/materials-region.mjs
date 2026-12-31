// Exercise the same scene attachment as the Component Lab.
export async function attachRegion(view) {
    const {attachStoreRegion} = await import('/_content/NeoUI.Demo.Shared/glass/regional.js');
    const capture = attachStoreRegion(view);
    // The Lab loads its painter lazily on the first non-native request.
    const start = performance.now();
    while (!capture.scene) {
        if (performance.now()-start>15000) {
            capture.dispose();
            throw Error('WebGL store scene did not start');
        }
        await new Promise(requestAnimationFrame);
    }
    window.storeTrial = {
        get scene() {return capture.scene;},
        get faces() {return capture.faces;},
        dispose() {capture.dispose();delete window.storeTrial;}
    };
}
