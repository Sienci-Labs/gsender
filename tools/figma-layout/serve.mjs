#!/usr/bin/env node
/**
 * Serves ./figma-captures to the Figma plugin's Live panel
 * (http://localhost:7777), on its own: for captures made with `yarn figma`,
 * `yarn figma:storybook` or capture/cli.mjs, which exit when they finish.
 * The launcher (`yarn figma:ui`) and live mode serve the folder themselves.
 *
 *   yarn figma:serve [--port 7777] [--dir figma-captures]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { listCaptures, serveCaptures } from './capture/lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');

const { values: opts } = parseArgs({
    options: {
        port: { type: 'string', default: '7777' },
        dir: { type: 'string', default: 'figma-captures' },
        help: { type: 'boolean', default: false },
    },
});

if (opts.help) {
    console.log(`Usage: yarn figma:serve [--port 7777] [--dir figma-captures]

Serves the captures folder to the Figma plugin's Live panel until you press
Ctrl+C. Not needed while yarn figma:ui or yarn figma:live is running.`);
    process.exit(0);
}

const dir = path.resolve(ROOT, opts.dir);
fs.mkdirSync(dir, { recursive: true });

try {
    await serveCaptures(dir, opts.port);
} catch (e) {
    console.error(
        `${e.message.replace('Is live capture already running?', 'Is yarn figma:ui or yarn figma:live already running? They serve captures too.')}`,
    );
    process.exit(1);
}

const count = listCaptures(dir).length;
console.log(`Serving ${dir} to the Figma plugin at http://localhost:${opts.port}
${count} capture(s) there now; new ones show up as they're written.
In Figma, open Layout Importer: they're listed under Live. Ctrl+C to stop.`);
