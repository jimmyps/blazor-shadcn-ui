// Use the same local Tailwind CLI and entry points for builds and live reload.
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {dirname, resolve} from 'node:path';

const require = createRequire(import.meta.url);
const manifest = require.resolve('@tailwindcss/cli/package.json');
const cli = resolve(dirname(manifest), require(manifest).bin.tailwindcss);
const inputs = [
    ['wwwroot/css/components-input.css', 'wwwroot/components.css'],
    ['wwwroot/css/material-input.css', 'wwwroot/glass/material.css'],
];

const mode = process.argv.includes('--watch') ? '--watch' : '--minify';
const builds = inputs.map(([input, output]) =>
    spawn(process.execPath, [cli, '-i', input, '-o', output, mode], {stdio: 'inherit'}));

function stop() {
    for (const child of builds) child.kill();
}
for (const child of builds) {
    child.on('exit', code => {
        if (code !== 0) process.exitCode = code ?? 1;
        if (mode === '--watch') stop();
    });
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
