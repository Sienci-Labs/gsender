#!/usr/bin/env node
/*
 * Capture one or more pages of a running web app into .figma-layout.json
 * files for the Layout Importer Figma plugin.
 *
 * No dependencies: it drives Chrome (or any Chromium/Electron app started
 * with --remote-debugging-port) over the DevTools protocol using Node's
 * built-in WebSocket. Run with --help for options.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import {
    applyLayout,
    CDP,
    fileName,
    LAYOUTS,
    launchChrome,
    layoutSize,
    pageIsBlank,
    pageTarget,
    serializePage,
    sleep,
    stamp,
    waitFor,
    writeCapture,
    waitForStableDom,
} from './lib.mjs';
import {
    applyModeScript,
    MODES,
    parseModes,
    RESTORE_SCRIPT,
    SCREENS_SETUP,
    SCREENS_TEARDOWN,
} from './modes.mjs';

// A --setup script (connecting to the machine) must not hang the capture.
const SETUP_TIMEOUT = 60000;

const HELP = `
Usage: node tools/figma-layout/capture/cli.mjs [options] [url ...]

Captures each URL (default: the layout's dev server) at the given viewport and
writes <out>/<name>.figma-layout.json. Import the files with the Figma plugin
in tools/figma-layout/figma-plugin.

Options
  -o, --out <dir>          Output directory (default: ./figma-captures)
      --layout <desktop|pendant|android>
                           Which gSender layout this is (default: desktop).
                           Sets the viewport (1440×900, 800×1280, 1280×800)
                           and default URL; android also emulates the tablet:
                           touch input, the WebView's user agent and the
                           Android shell's JavaScript bridge.
      --portrait, --landscape
                           Turn the pendant/android screen
  -w, --width <px>         Viewport width (default: the layout's)
  -h, --height <px>        Viewport height (default: the layout's)
      --stamp              Put the time in the file name instead of
                           overwriting the previous capture of this screen
      --theme <light|dark|both>
                           Toggle the \`dark\` class on <html> before capture
                           (Tailwind darkMode: 'class'). "both" captures twice.
      --wait-for <css>     Wait until this selector exists (default: wait until
                           the DOM stops changing)
      --delay <ms>         Extra settle time after load (default: 1500)
      --eval <js>          JavaScript to run in the page before capturing, e.g.
                           to open a modal. May be async; repeatable (one per URL
                           in order, or a single one for all).
      --setup <js>         JavaScript to run on every page before --eval, e.g.
                           connecting to a machine. May be async.
      --full-page          Capture the full scroll height, not just the viewport
      --no-raster          Don't screenshot canvases/native widgets
      --no-states          Don't click through tabs or open menus/popovers to
                           capture their other states
      --no-screens         Don't open the screens a tab's menus lead to (the
                           pendant's tools, the accessory wizards). With
                           --modes they open in the first state only.
      --modes <list|all>   Capture the screen once per machine state instead
                           of as it is: idle, ready (file loaded), running, hold,
                           toolchange, alarm, disconnected (comma-separated,
                           or all). gSender is
                           put into each through its Redux store, as the
                           Storybook presets do; the plugin's playground
                           switches the whole screen between them.
      --states-in <css>    Only break out tabs/menus inside elements matching
                           this selector (e.g. "main")
      --states-skip <css>  Don't break out tabs/menus inside elements matching
                           this selector (e.g. "header")
      --connect <port>     Attach to an already-running Chrome/Electron started
                           with --remote-debugging-port=<port> instead of
                           launching Chrome. Captures the current page as-is
                           unless URLs are given.
      --target <text>      With --connect, pick the page whose URL/title contains
                           this text (default: first page)
      --chrome <path>      Chrome/Chromium executable (default: auto-detect)
      --headful            Show the browser window while capturing
      --help               Show this help

Examples
  # gSender dev server (yarn dev + yarn vite:dev), main screen and Config tab
  node tools/figma-layout/capture/cli.mjs http://localhost:5173/#/ http://localhost:5173/#/configuration

  # Both themes on a laptop-sized viewport
  node tools/figma-layout/capture/cli.mjs --theme both -w 1280 -h 800

  # The running Electron app, in whatever state you left it
  REMOTE_DEBUGGING_PORT=9222 yarn dev:electron     (then, separately)
  node tools/figma-layout/capture/cli.mjs --connect 9222
`;

const { values: opts, positionals: urls } = parseArgs({
    allowPositionals: true,
    options: {
        out: { type: 'string', short: 'o', default: 'figma-captures' },
        layout: { type: 'string', default: 'desktop' },
        portrait: { type: 'boolean', default: false },
        landscape: { type: 'boolean', default: false },
        width: { type: 'string', short: 'w' },
        height: { type: 'string', short: 'h' },
        stamp: { type: 'boolean', default: false },
        theme: { type: 'string' },
        'wait-for': { type: 'string' },
        delay: { type: 'string', default: '1500' },
        eval: { type: 'string', multiple: true, default: [] },
        setup: { type: 'string' },
        'full-page': { type: 'boolean', default: false },
        'no-raster': { type: 'boolean', default: false },
        'no-states': { type: 'boolean', default: false },
        'no-screens': { type: 'boolean', default: false },
        'states-in': { type: 'string' },
        'states-skip': { type: 'string' },
        modes: { type: 'string' },
        connect: { type: 'string' },
        target: { type: 'string' },
        chrome: { type: 'string' },
        headful: { type: 'boolean', default: false },
        help: { type: 'boolean', default: false },
    },
});

if (opts.help) {
    console.log(HELP);
    process.exit(0);
}
if (!LAYOUTS[opts.layout]) {
    console.error('--layout takes desktop, pendant or android.');
    process.exit(1);
}
let modes = [];
try {
    modes = parseModes(opts.modes);
} catch (e) {
    console.error(e.message);
    process.exit(1);
}
if (typeof WebSocket === 'undefined') {
    console.error(
        `Node ${process.version} has no built-in WebSocket; use Node 22 or newer.`,
    );
    process.exit(1);
}

async function capturePage(cdp, { url, setup, theme }) {
    if (url) {
        const loaded = cdp.once('Page.loadEventFired', 60000);
        loaded.catch(() => {});
        const nav = await cdp.send('Page.navigate', { url });
        if (nav.errorText) throw new Error(`${url}: ${nav.errorText}`);
        // Hash-route changes are same-document navigations with no load event.
        if (nav.loaderId) await loaded;
    }
    if (opts['wait-for']) await waitFor(cdp, opts['wait-for']);
    else await waitForStableDom(cdp);
    // A build error leaves an empty page; don't capture a blank frame.
    if (await pageIsBlank(cdp))
        throw new Error(
            `${url || 'page'} didn't render. Check the dev server's log for a build error.`,
        );
    if (theme) {
        await cdp.evaluate(
            `document.documentElement.classList.toggle('dark', ${theme === 'dark'})`,
        );
    }
    const scripts = [opts.setup, setup].filter(Boolean);
    for (const js of scripts) {
        let timer;
        try {
            await Promise.race([
                cdp.evaluate(`(async () => { ${js} })()`),
                new Promise((_, reject) => {
                    timer = setTimeout(
                        () =>
                            reject(
                                new Error(
                                    `setup script didn't finish within ${SETUP_TIMEOUT / 1000}s`,
                                ),
                            ),
                        SETUP_TIMEOUT,
                    );
                }),
            ]);
        } finally {
            // Otherwise the timer keeps the process alive, then rejects.
            clearTimeout(timer);
        }
    }
    // Whatever the scripts triggered (connecting, opening a dialog) renders
    // asynchronously; let it settle again.
    if (scripts.length) await waitForStableDom(cdp);
    await sleep(Number(opts.delay));
    const serialize = (screens = true) =>
        serializePage(cdp, {
            fullPage: opts['full-page'],
            raster: !opts['no-raster'],
            states: !opts['no-states'],
            screens: screens && !opts['no-screens'],
            // Only with --modes, where the app's store is in hand
            ...(modes.length && {
                screensSetup: SCREENS_SETUP,
                screensTeardown: SCREENS_TEARDOWN,
            }),
            statesIn: opts['states-in'],
            statesSkip: opts['states-skip'],
        });
    if (!modes.length) {
        const doc = await serialize();
        doc.layout = opts.layout;
        return doc;
    }
    // One file holding every machine state; root and states are the first's,
    // so tools that don't know about modes still get a normal screen.
    let doc = null;
    try {
        for (const mode of modes) {
            const ok = await cdp.evaluate(applyModeScript(mode));
            if (!ok)
                throw new Error(
                    "Couldn't find the app's Redux store, so machine states can't be set. --modes works with gSender's dev build.",
                );
            await waitForStableDom(cdp, 15000, 600);
            await sleep(600);
            // Tools and wizards open once, in the first state: seven copies
            // would be slow to capture and too big for Figma.
            const d = await serialize(!doc);
            process.stdout.write(`${MODES[mode].label} `);
            if (!doc) {
                doc = d;
                doc.modes = [];
            } else Object.assign(doc.tokens.colors, d.tokens.colors);
            doc.modes.push({ name: mode, label: MODES[mode].label, root: d.root, states: d.states || [] });
        }
    } finally {
        await cdp.evaluate(RESTORE_SCRIPT).catch(() => {});
    }
    doc.layout = opts.layout;
    return doc;
}

async function main() {
    const { width, height } = layoutSize(opts.layout, {
        width: opts.width,
        height: opts.height,
        orientation: opts.portrait
            ? 'portrait'
            : opts.landscape
              ? 'landscape'
              : undefined,
    });
    const themes =
        opts.theme === 'both' ? ['light', 'dark'] : [opts.theme || null];
    const targets = urls.length
        ? urls
        : opts.connect
          ? [null]
          : [LAYOUTS[opts.layout].url];

    let browser = null;
    let port = opts.connect;
    if (!port) {
        browser = await launchChrome({
            chrome: opts.chrome,
            width,
            height,
            headful: opts.headful,
        });
        port = browser.port;
    }
    const page = await pageTarget(port, opts.target);
    const cdp = await CDP.connect(page.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    if (!opts.connect) {
        await cdp.send('Emulation.setDeviceMetricsOverride', {
            width,
            height,
            deviceScaleFactor: 1,
            mobile: false,
        });
    }
    await applyLayout(cdp, opts.layout);

    fs.mkdirSync(opts.out, { recursive: true });
    const used = new Set();
    try {
        for (let i = 0; i < targets.length; i++) {
            for (const theme of themes) {
                const url = targets[i];
                const setup =
                    opts.eval[i] ??
                    (opts.eval.length === 1 ? opts.eval[0] : undefined);
                process.stdout.write(
                    `• ${url || page.url}${theme ? ` [${theme}]` : ''} … `,
                );
                const doc = await capturePage(cdp, { url, setup, theme });
                const file = path.join(
                    opts.out,
                    (opts.stamp ? `${stamp()}-` : '') + fileName(doc, used),
                );
                writeCapture(file, doc);
                const kb = Math.round(fs.statSync(file).size / 1024);
                console.log(
                    `${file} (${kb} KB, ${Object.keys(doc.tokens.colors).length} colour tokens)`,
                );
            }
        }
    } finally {
        cdp.close();
        if (browser) browser.close();
    }
}

main().catch((e) => {
    console.error(`\n${e.message}`);
    if (/ECONNREFUSED|ERR_CONNECTION_REFUSED|net::ERR/.test(e.message)) {
        console.error(
            'Is the app running? For gSender: `yarn dev` and `yarn vite:dev`.',
        );
    }
    process.exit(1);
});
