/*
 * Shared pieces of the capture CLI and live mode: a minimal Chrome DevTools
 * Protocol client, browser launching, and turning the current page into a
 * .figma-layout.json document.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// Read for every capture, so a long-running live session picks up edits.
function serializer() {
    return fs.readFileSync(path.join(HERE, 'serialize.js'), 'utf8');
}

/* -------------------------------------------------------------------- */
/* Minimal CDP client                                                   */
/* -------------------------------------------------------------------- */

export class CDP {
    static async connect(wsUrl) {
        const ws = new WebSocket(wsUrl);
        await new Promise((resolve, reject) => {
            ws.addEventListener('open', resolve, { once: true });
            ws.addEventListener(
                'error',
                () => reject(new Error(`Could not connect to ${wsUrl}`)),
                { once: true },
            );
        });
        return new CDP(ws);
    }

    constructor(ws) {
        this.ws = ws;
        this.nextId = 1;
        this.pending = new Map();
        this.listeners = new Map();
        ws.addEventListener('message', (e) => {
            const msg = JSON.parse(e.data);
            if (msg.id && this.pending.has(msg.id)) {
                const { resolve, reject } = this.pending.get(msg.id);
                this.pending.delete(msg.id);
                if (msg.error)
                    reject(
                        new Error(
                            `${msg.error.message} ${msg.error.data || ''}`,
                        ),
                    );
                else resolve(msg.result);
            } else if (msg.method) {
                (this.listeners.get(msg.method) || []).forEach((fn) =>
                    fn(msg.params),
                );
            }
        });
    }

    send(method, params = {}) {
        const id = this.nextId++;
        this.ws.send(JSON.stringify({ id, method, params }));
        return new Promise((resolve, reject) =>
            this.pending.set(id, { resolve, reject }),
        );
    }

    on(method, fn) {
        this.listeners.set(method, [...(this.listeners.get(method) || []), fn]);
    }

    once(method, timeout = 30000) {
        return new Promise((resolve, reject) => {
            const timer = setTimeout(
                () => reject(new Error(`Timed out waiting for ${method}`)),
                timeout,
            );
            const list = this.listeners.get(method) || [];
            const fn = (params) => {
                clearTimeout(timer);
                this.listeners.set(
                    method,
                    (this.listeners.get(method) || []).filter((f) => f !== fn),
                );
                resolve(params);
            };
            this.listeners.set(method, [...list, fn]);
        });
    }

    async evaluate(expression) {
        const res = await this.send('Runtime.evaluate', {
            expression,
            awaitPromise: true,
            returnByValue: true,
            userGesture: true,
        });
        if (res.exceptionDetails) {
            const d = res.exceptionDetails;
            throw new Error((d.exception && d.exception.description) || d.text);
        }
        return res.result.value;
    }

    close() {
        this.ws.close();
    }
}

/* -------------------------------------------------------------------- */
/* Browser                                                              */
/* -------------------------------------------------------------------- */

export function findChrome() {
    const candidates =
        {
            darwin: [
                '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
                '/Applications/Chromium.app/Contents/MacOS/Chromium',
                '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
                '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
            ],
            win32: [
                `${process.env['PROGRAMFILES']}\\Google\\Chrome\\Application\\chrome.exe`,
                `${process.env['PROGRAMFILES(X86)']}\\Google\\Chrome\\Application\\chrome.exe`,
                `${process.env['LOCALAPPDATA']}\\Google\\Chrome\\Application\\chrome.exe`,
                `${process.env['PROGRAMFILES(X86)']}\\Microsoft\\Edge\\Application\\msedge.exe`,
            ],
            linux: [
                '/usr/bin/google-chrome',
                '/usr/bin/google-chrome-stable',
                '/usr/bin/chromium',
                '/usr/bin/chromium-browser',
            ],
        }[process.platform] || [];
    return candidates.find((p) => p && fs.existsSync(p));
}

// Launches Chrome with a throwaway profile. `app` opens a chromeless window
// on that URL (used by live mode); otherwise the first tab is about:blank.
export async function launchChrome({
    chrome,
    width,
    height,
    headful,
    app,
} = {}) {
    const exe = chrome || findChrome();
    if (!exe) throw new Error('Chrome not found. Pass --chrome <path>.');
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'layout-to-figma-'));
    const args = [
        '--remote-debugging-port=0',
        `--user-data-dir=${profile}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--hide-scrollbars',
        '--force-color-profile=srgb',
        `--window-size=${width},${height}`,
        // Keep rendering and running timers while the window is covered
        // (e.g. by Figma) or minimized, or screenshots stall until it's
        // shown again.
        '--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding',
        '--disable-background-timer-throttling',
        app ? `--app=${app}` : 'about:blank',
    ];
    if (!headful) args.unshift('--headless=new');
    const proc = spawn(exe, args, { stdio: 'ignore' });
    const portFile = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await sleep(100);
    if (!fs.existsSync(portFile)) throw new Error('Chrome did not start');
    await sleep(100);
    const port = fs.readFileSync(portFile, 'utf8').split('\n')[0].trim();
    return {
        port,
        close: () => {
            proc.kill();
            setTimeout(
                () => fs.rmSync(profile, { recursive: true, force: true }),
                500,
            );
        },
    };
}

export async function pageTarget(port, match) {
    const list = await (
        await fetch(`http://127.0.0.1:${port}/json/list`)
    ).json();
    const pages = list.filter(
        (t) => t.type === 'page' && !t.url.startsWith('devtools://'),
    );
    const page = match
        ? pages.find((t) => t.url.includes(match) || t.title.includes(match))
        : pages[0];
    if (!page) {
        throw new Error(
            `No matching page on port ${port}. Pages:\n` +
                pages.map((p) => `  ${p.title} — ${p.url}`).join('\n'),
        );
    }
    return page;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* -------------------------------------------------------------------- */
/* Layouts                                                              */
/* -------------------------------------------------------------------- */

// The three shapes gSender ships in. `pendant` and `android` are the same
// app (src/pendant): the pendant build runs in an 800×1280 portrait Electron
// window, the Android build in a WebView filling a tablet's screen.
export const LAYOUTS = {
    desktop: {
        label: 'Desktop',
        width: 1440,
        height: 900,
        url: 'http://localhost:5173/',
    },
    pendant: {
        label: 'Pendant',
        width: 800,
        height: 1280,
        url: 'http://localhost:5174/',
    },
    android: {
        label: 'Android',
        // A 10" tablet in landscape, in CSS pixels. The Android shell doesn't
        // turn on the WebView's wide viewport, so the page's
        // <meta viewport width=768> is ignored and it lays out to the screen.
        width: 1280,
        height: 800,
        url: 'http://localhost:5174/',
    },
};

const ANDROID_UA =
    'Mozilla/5.0 (Linux; Android 14; SM-X210 Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Safari/537.36';

// What the Android shell (android/.../MainActivity.kt) adds to the page: its
// JavaScript bridge, and no Electron API. Runs before the app's own scripts.
const ANDROID_BRIDGE = `(() => {
    if (window.GSenderAndroid) return;
    window.GSenderAndroid = { restartServer() {} };
})();`;

// Resolves the viewport for a layout. `portrait`/`landscape` turn it; an
// explicit width or height wins.
export function layoutSize(layout, { width, height, orientation } = {}) {
    const preset = LAYOUTS[layout] || LAYOUTS.desktop;
    let w = preset.width;
    let h = preset.height;
    if (
        (orientation === 'portrait' && w > h) ||
        (orientation === 'landscape' && h > w)
    )
        [w, h] = [h, w];
    return { width: Number(width) || w, height: Number(height) || h };
}

// Makes the page behave as it does on the device for this layout. For
// Android that is a touch screen, the WebView's user agent and the shell's
// bridge; the other layouts need nothing. Call before navigating.
export async function applyLayout(cdp, layout) {
    if (layout !== 'android') return;
    await cdp.send('Emulation.setUserAgentOverride', {
        userAgent: ANDROID_UA,
        platform: 'Linux armv81',
    });
    await cdp.send('Emulation.setTouchEmulationEnabled', {
        enabled: true,
        maxTouchPoints: 5,
    });
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
        source: ANDROID_BRIDGE,
    });
    // An already-loaded page (live mode, --connect) gets the bridge too.
    await cdp.evaluate(ANDROID_BRIDGE).catch(() => {});
}

/* -------------------------------------------------------------------- */
/* Capture                                                              */
/* -------------------------------------------------------------------- */

export async function waitFor(cdp, selector, timeout = 30000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
        if (
            await cdp.evaluate(
                `!!document.querySelector(${JSON.stringify(selector)})`,
            )
        )
            return;
        await sleep(200);
    }
    throw new Error(`Timed out waiting for "${selector}"`);
}

// SPAs keep rendering after the load event; wait until the element count
// has been unchanged for a second.
// True when the body shows nothing: an app that failed to mount leaves only
// its empty root and scripts (the pendant's blank page has 21 elements in
// all, so counting them isn't enough).
export async function pageIsBlank(cdp) {
    return cdp.evaluate(`(() => {
        const skip = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'LINK', 'META']);
        let shown = 0;
        for (const e of document.body ? document.body.querySelectorAll('*') : []) {
            if (skip.has(e.tagName) || e.closest('[data-figma-ignore]')) continue;
            const r = e.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) shown++;
        }
        return shown < 3;
    })()`);
}

// Resolves with the element count once it stops changing, or with the last
// count when `timeout` runs out.
export async function waitForStableDom(cdp, timeout = 30000, stableMs = 1000) {
    const start = Date.now();
    let last = -1;
    let stableSince = Date.now();
    while (Date.now() - start < timeout) {
        const count = await cdp.evaluate(
            `document.getElementsByTagName('*').length`,
        );
        if (count !== last) {
            last = count;
            stableSince = Date.now();
        } else if (Date.now() - stableSince >= stableMs && count > 20) {
            return count;
        }
        await sleep(200);
    }
    return last;
}

export async function screenshotRasters(cdp, doc, fullPage) {
    if (!doc.rasters.length) return;
    const byId = new Map();
    (function index(n) {
        byId.set(n.id, n);
        (n.children || []).forEach(index);
    })(doc.root);
    await cdp.send('Emulation.setDefaultBackgroundColorOverride', {
        color: { r: 0, g: 0, b: 0, a: 0 },
    });
    for (const id of doc.rasters) {
        const node = byId.get(id);
        if (!node) continue;
        // Hide everything except the element so overlapping UI isn't baked in.
        await cdp.evaluate(`(() => {
            const s = document.createElement('style');
            s.id = '__l2f_iso';
            s.textContent = 'html, body { background: transparent !important; } ' +
                'html * { visibility: hidden !important; transition: none !important; } ' +
                '[data-l2f-raster="${id}"], [data-l2f-raster="${id}"] * { visibility: visible !important; }';
            document.head.appendChild(s);
        })()`);
        try {
            const shot = await cdp.send('Page.captureScreenshot', {
                format: 'png',
                clip: {
                    x: node.x,
                    y: node.y,
                    width: node.w,
                    height: node.h,
                    scale: 2,
                },
                captureBeyondViewport: !!fullPage,
            });
            node.image = {
                src: `data:image/png;base64,${shot.data}`,
                fit: 'FILL',
            };
        } catch (e) {
            console.warn(`  ! could not screenshot ${node.name}: ${e.message}`);
        }
        await cdp.evaluate(`document.getElementById('__l2f_iso')?.remove()`);
    }
    await cdp.send('Emulation.setDefaultBackgroundColorOverride', {});
}

export async function injectSerializer(cdp) {
    await cdp.evaluate(`window.__L2F_NO_AUTORUN = true; ${serializer()}; true`);
}

// Serializes whatever the page shows right now, then screenshots the
// elements that can only be represented as images. With `states`, also
// cycles through every tab group and opens every popup (menus, popovers,
// dialogs) to record those layouts, then puts the page back as it was.
// `statesIn` / `statesSkip` are CSS selectors limiting where it looks.
export async function serializePage(
    cdp,
    {
        fullPage = false,
        raster = true,
        states = true,
        screens = true,
        // Scripts run before and after opening screens (machine setup)
        screensSetup,
        screensTeardown,
        statesIn,
        statesSkip,
        onProgress = () => {},
    } = {},
) {
    await cdp.evaluate(
        `document.fonts && document.fonts.ready.then(() => true)`,
    );
    await injectSerializer(cdp);
    // Endless animations (spinners, rotating borders) would be caught at a
    // random frame; show their first frame instead. Finite ones (a dialog
    // fading in) are left alone, since their first frame is often invisible.
    await cdp.evaluate(`window.__l2fLoops = document.getAnimations().filter((a) =>
        a.playState === 'running' && a.effect && a.effect.getTiming().iterations === Infinity);
        window.__l2fLoops.forEach((a) => { a.pause(); a.currentTime = 0; }); true`);
    try {
        return await serializeNow(cdp, {
            fullPage,
            raster,
            states,
            screens,
            screensSetup,
            screensTeardown,
            statesIn,
            statesSkip,
            onProgress,
        });
    } finally {
        await cdp
            .evaluate(
                `(window.__l2fLoops || []).forEach((a) => a.play()); delete window.__l2fLoops; true`,
            )
            .catch(() => {});
    }
}

async function serializeNow(
    cdp,
    {
        fullPage,
        raster,
        states,
        screens,
        screensSetup,
        screensTeardown,
        statesIn,
        statesSkip,
        onProgress,
    },
) {
    const found = states
        ? await cdp.evaluate(
              `window.__layoutToFigma.findStates(${JSON.stringify({ within: statesIn, skip: statesSkip })})`,
          )
        : [];
    const json = await cdp.evaluate(
        `window.__layoutToFigma.capture(${JSON.stringify({ fullPage, raster })}).then(JSON.stringify)`,
    );
    const doc = JSON.parse(json);
    if (raster) await screenshotRasters(cdp, doc, fullPage);
    if (found.length) {
        doc.states = await captureStates(cdp, doc, found, raster, onProgress);
        if (screens) {
            if (screensSetup) {
                await cdp.evaluate(screensSetup);
                await settle(cdp);
            }
            try {
                await captureScreens(cdp, doc, found, raster, onProgress, doc.states);
            } finally {
                if (screensTeardown) {
                    await cdp.evaluate(screensTeardown);
                    await settle(cdp);
                }
            }
        }
    }
    await cdp.evaluate(
        `['raster', 'state', 'tab', 'trigger', 'popover'].forEach((a) =>
            document.querySelectorAll('[data-l2f-' + a + ']').forEach((e) => e.removeAttribute('data-l2f-' + a)))`,
    );
    return doc;
}

const MAX_POPOVERS = 40;

async function retry(fn, timeout = 2000, interval = 200) {
    const end = Date.now() + timeout;
    for (;;) {
        const v = await fn();
        if (v || Date.now() >= end) return v;
        await sleep(interval);
    }
}
const settle = (cdp) => waitForStableDom(cdp, 4000, 300);

// `expand` opens scroll areas to their full height (tab panels); they stay
// open while rasters are screenshotted, then go back.
async function captureSubtree(cdp, doc, selector, prefix, raster, expand) {
    try {
        const json = await cdp.evaluate(
            `window.__layoutToFigma.captureSubtree(${JSON.stringify(selector)}, ${JSON.stringify(prefix)}, ${JSON.stringify({ raster, expand })}).then(JSON.stringify)`,
        );
        const sub = JSON.parse(json);
        if (!sub) return null;
        if (raster)
            await screenshotRasters(
                cdp,
                { rasters: sub.rasters, root: sub.node },
                expand,
            );
        Object.assign(doc.tokens.colors, sub.tokens);
        return sub.node;
    } finally {
        if (expand)
            await cdp.evaluate(`window.__layoutToFigma.restoreExpanded()`);
    }
}

async function click(cdp, { x, y }) {
    const base = { x, y, button: 'left', clickCount: 1 };
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await cdp.send('Input.dispatchMouseEvent', {
        ...base,
        type: 'mousePressed',
    });
    await cdp.send('Input.dispatchMouseEvent', {
        ...base,
        type: 'mouseReleased',
    });
}

async function pressEscape(cdp) {
    const key = { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 };
    await cdp.send('Input.dispatchKeyEvent', { ...key, type: 'rawKeyDown' });
    await cdp.send('Input.dispatchKeyEvent', { ...key, type: 'keyUp' });
}

async function captureStates(cdp, doc, found, raster, onProgress) {
    const api = 'window.__layoutToFigma';
    const out = [];
    for (const st of found.filter((s) => s.kind === 'tabs')) {
        const original = Math.max(
            0,
            st.tabs.findIndex((t) => t.selected),
        );
        const options = [];
        for (let i = 0; i < st.tabs.length; i++) {
            onProgress(`${st.name}: ${st.tabs[i].label}`);
            await cdp.evaluate(
                `${api}.clickTab(${JSON.stringify(st.key)}, ${i})`,
            );
            await settle(cdp);
            const node = await captureSubtree(
                cdp,
                doc,
                `[data-l2f-state="${st.key}"]`,
                `${st.key}x${i}n`,
                raster,
                true,
            );
            if (node)
                options.push({
                    value: st.tabs[i].label,
                    selected: i === original,
                    node,
                });
        }
        await cdp.evaluate(
            `${api}.clickTab(${JSON.stringify(st.key)}, ${original})`,
        );
        await settle(cdp);
        if (options.length > 1)
            out.push({
                key: st.key,
                kind: 'tabs',
                name: st.name,
                property: 'Tab',
                options,
            });
    }
    for (const st of found.filter((s) => s.kind === 'sections')) {
        const original = Math.max(0, st.tabs.findIndex((t) => t.selected));
        const options = [];
        const pick = async (i) => {
            await cdp.evaluate(`${api}.clickSection(${JSON.stringify(st.key)}, ${i})`);
            await settle(cdp);
            // Sub-items open with a CSS transition, which the DOM watch
            // doesn't see.
            await sleep(700);
            await cdp.evaluate(`${api}.markSectionMenu(${JSON.stringify(st.key)})`);
        };
        for (let i = 0; i < st.tabs.length; i++) {
            onProgress(`${st.name}: ${st.tabs[i].label}`);
            await pick(i);
            const node = await captureSubtree(
                cdp,
                doc,
                `[data-l2f-state="${st.key}"]`,
                `${st.key}x${i}n`,
                raster,
                false,
            );
            if (node) options.push({ value: st.tabs[i].label, selected: i === original, node });
        }
        await pick(original);
        if (options.length > 1)
            out.push({ key: st.key, kind: 'sections', name: st.name, property: 'Section', options });
    }
    for (const st of found
        .filter((s) => s.kind === 'popover')
        .slice(0, MAX_POPOVERS)) {
        onProgress(`menu: ${st.name}`);
        const key = JSON.stringify(st.key);
        // The previous popup's closing animation can still cover the
        // trigger or swallow the click, so give it a moment and retry.
        const at = await retry(() =>
            cdp.evaluate(`${api}.preparePopover(${key})`),
        );
        if (!at) continue;
        let opened = false;
        for (let attempt = 0; attempt < 2 && !opened; attempt++) {
            if (attempt && (await cdp.evaluate(`${api}.isExpanded(${key})`)))
                break;
            await click(cdp, at);
            await settle(cdp);
            opened = await retry(
                () => cdp.evaluate(`${api}.markPopover(${key})`),
                1000,
            );
        }
        let node = null;
        if (opened) {
            node = await captureSubtree(
                cdp,
                doc,
                `[data-l2f-popover="${st.key}"]`,
                `${st.key}n`,
                raster,
            );
        }
        await cdp.evaluate(`${api}.unmarkPopover()`);
        await pressEscape(cdp);
        await settle(cdp);
        // Some popovers ignore Escape; toggle them shut from the trigger.
        if (await cdp.evaluate(`${api}.isExpanded(${key})`)) {
            await click(cdp, at);
            await settle(cdp);
        }
        if (node)
            out.push({
                key: st.key,
                kind: 'popover',
                name: st.name,
                trigger: st.trigger,
                node,
            });
    }
    return out;
}

// Screens a tab's menus open (data-figma-screen-menu: the pendant's tool
// cards, the accessory wizards), the menus those screens hold, down to
// SCREEN_DEPTH, and every step of a wizard among them. Each is the whole tab
// group as it then shows, so it joins the tab group's own variants
// ("Tools › Surfacing") and the playground can go there: `via` is the
// variant and the box clicked to reach it, `links` the buttons that lead on
// (Back, Exit, Next, Previous) by their text. Nothing is navigated back: the
// tab is left and reopened, which remounts it, and the clicks replayed.
const SCREEN_DEPTH = 3;
const MAX_SCREENS = 120;

// Buttons that leave a screen: gSender's tool host "Back" goes to the tool
// list (the tab); a wizard's "Back to …" and "Exit" to the screen before.
const leaveLinks = (tab, parent) => [
    { text: 'Back', to: tab },
    { text: 'Back to Tools', to: parent },
    { text: 'Back to Wizards', to: parent },
    { text: 'Exit', to: parent },
];

async function captureScreens(cdp, doc, found, raster, onProgress, states) {
    const api = 'window.__layoutToFigma';
    let n = 0;
    let budget = MAX_SCREENS;
    for (const st of found.filter((s) => s.kind === 'tabs')) {
        const target = states.find((s) => s.kind === 'tabs' && s.key === st.key);
        if (!target || st.tabs.length < 2) continue;
        const original = Math.max(
            0,
            st.tabs.findIndex((t) => t.selected),
        );
        const key = JSON.stringify(st.key);
        const group = `[data-l2f-state="${st.key}"]`;
        const capture = () =>
            captureSubtree(cdp, doc, group, `${st.key}-${n++}n`, raster, true);
        for (let i = 0; i < st.tabs.length; i++) {
            const tab = target.options[i] ? target.options[i].value : st.tabs[i].label;
            // Leaving the tab unmounts what it opened; coming back starts
            // it fresh. Then replay the clicks that led to this menu, and
            // return where the last one landed, relative to the group.
            const reopen = async (path) => {
                await cdp.evaluate(`${api}.clickTab(${key}, ${i === 0 ? 1 : 0})`);
                await settle(cdp);
                await cdp.evaluate(`${api}.clickTab(${key}, ${i})`);
                await settle(cdp);
                let box = null;
                for (const step of path) {
                    const at = await retry(() =>
                        cdp.evaluate(
                            `${api}.screenItemPoint(${step.menu}, ${step.item}, ${key})`,
                        ),
                    );
                    if (!at) return null;
                    box = at.box;
                    await click(cdp, at);
                    await settle(cdp);
                }
                // A plugin's page loads in an iframe after the click settles
                if (!(await cdp.evaluate(`${api}.framesReady()`))) {
                    await retry(() => cdp.evaluate(`${api}.framesReady()`), 8000, 250);
                    await sleep(500);
                    await settle(cdp);
                }
                return { box };
            };
            const walk = async (path, names, parent) => {
                if (path.length >= SCREEN_DEPTH || budget <= 0) return;
                if (!(await reopen(path))) return;
                const menus = await cdp.evaluate(`${api}.findScreenMenus()`);
                for (const [m, menu] of menus.entries()) {
                    const opened = [];
                    for (const [j, label] of menu.items.entries()) {
                        if (budget <= 0) break;
                        const here = path.concat({ menu: m, item: j });
                        const value = [...names, label].join(' › ');
                        onProgress(value);
                        const landed = await reopen(here);
                        if (!landed) continue;
                        const node = await capture();
                        if (!node) continue;
                        budget--;
                        const option = {
                            value,
                            selected: false,
                            node,
                            via: { from: parent, at: landed.box },
                            links: leaveLinks(tab, parent),
                        };
                        target.options.push(option);
                        opened.push({ here, label, value });
                        await captureWizardSteps(cdp, option, {
                            capture,
                            tab,
                            parent,
                            onProgress,
                            add: (o) => {
                                budget--;
                                target.options.push(o);
                            },
                        });
                    }
                    for (const { here, label, value } of opened)
                        await walk(here, [...names, label], value);
                }
            };
            await walk([], [tab], tab);
        }
        await cdp.evaluate(`${api}.clickTab(${key}, ${original})`);
        await settle(cdp);
    }
}

// The wizard on screen (gSender's WizardContainer), shown at each step
// through the app's own hook, so steps that need machine work first are
// captured too. The screen it opened on is step 1; Next and Previous link
// the steps. Leaves the wizard at its last page; the caller reopens the tab
// before going on.
async function captureWizardSteps(cdp, first, { capture, tab, parent, onProgress, add }) {
    const api = 'window.__layoutToFigma';
    const titles = await cdp.evaluate(`${api}.wizardSteps()`);
    if (!Array.isArray(titles) || titles.length < 2) return;
    const values = titles.map((title, i) =>
        i === 0 ? first.value : `${first.value} › ${i + 1} ${title}`,
    );
    let previous = first;
    for (let i = 1; i < titles.length; i++) {
        onProgress(values[i]);
        if (!(await cdp.evaluate(`${api}.showWizardStep(${i})`))) break;
        await settle(cdp);
        // A step that can't render without what the steps before it set up
        // takes the wizard (or the app) down; say so rather than go blank.
        if (!(await cdp.evaluate(`${api}.wizardSteps()`))) {
            console.warn(
                `\n! ${first.value}: the wizard closed at step ${i + 1} (${titles[i]}); its later steps aren't captured.`,
            );
            break;
        }
        if (!(await cdp.evaluate(`${api}.framesReady()`)))
            await retry(() => cdp.evaluate(`${api}.framesReady()`), 8000, 250);
        const node = await capture();
        if (!node) break;
        previous.links.push({ text: 'Next', to: values[i] });
        const option = {
            value: values[i],
            selected: false,
            node,
            // A completion page has Exit Wizard and Restart Wizard instead.
            links: [
                { text: 'Previous', to: previous.value },
                { text: 'Exit Wizard', to: parent },
                { text: 'Restart Wizard', to: first.value },
                ...leaveLinks(tab, parent),
            ],
        };
        add(option);
        previous = option;
    }
}

// For file names that sort by when they were captured: 20261116-143005
export function stamp(date = new Date()) {
    return date
        .toISOString()
        .replace(/[-:]/g, '')
        .replace('T', '-')
        .slice(0, 15);
}

export function fileName(doc, used = new Set()) {
    const u = new URL(doc.source.url);
    const route =
        (u.pathname + u.hash)
            .replace(/^[/#]+|[/#]+$/g, '')
            .replace(/[^\w-]+/g, '-') || 'index';
    const layout =
        doc.layout && doc.layout !== 'desktop' ? `${doc.layout}-` : '';
    let base = `${layout}${route}-${doc.viewport.width}x${doc.viewport.height}-${doc.theme.toLowerCase()}`;
    let name = base;
    for (let i = 2; used.has(name); i++) name = `${base}-${i}`;
    used.add(name);
    return `${name}.figma-layout.json`;
}

/* -------------------------------------------------------------------- */
/* Server for the Figma plugin                                          */
/* -------------------------------------------------------------------- */

const metaCache = new Map();

export function listCaptures(dir) {
    if (!fs.existsSync(dir)) return [];
    return fs
        .readdirSync(dir)
        .filter((f) => f.endsWith('.figma-layout.json'))
        .map((f) => {
            const stat = fs.statSync(path.join(dir, f));
            const cached = metaCache.get(f);
            if (cached && cached.mtimeMs === stat.mtimeMs) return cached;
            let meta = {};
            try {
                const doc = JSON.parse(
                    fs.readFileSync(path.join(dir, f), 'utf8'),
                );
                const storybook = doc.kind === 'storybook';
                meta = {
                    kind: storybook ? 'storybook' : 'screen',
                    layout: doc.layout || 'desktop',
                    title: storybook
                        ? `Storybook (${doc.components.length} components)`
                        : doc.root.name,
                    variants: storybook
                        ? doc.components.reduce(
                              (n, c) => n + c.variants.length,
                              0,
                          )
                        : undefined,
                    masked: !!doc.mask,
                    url: doc.source.url,
                    theme: doc.theme,
                    width: doc.viewport.width,
                    height: doc.viewport.height,
                    capturedAt: doc.source.capturedAt,
                };
            } catch {
                return null;
            }
            const entry = {
                name: f,
                size: stat.size,
                mtimeMs: stat.mtimeMs,
                ...meta,
            };
            metaCache.set(f, entry);
            return entry;
        })
        .filter(Boolean)
        .sort((a, b) => b.mtimeMs - a.mtimeMs);
}

// Writes a capture under a temporary name and renames it into place, so the
// Live panel never lists (or imports) a file that is still being written.
export function writeCapture(file, doc) {
    const tmp = `${file}.part`;
    fs.writeFileSync(tmp, JSON.stringify(doc));
    fs.renameSync(tmp, file);
}

// Serves a captures folder to the Figma plugin's Live panel. `busy` says
// whether a capture run is still going (the launcher's), so the plugin can
// wait for all of its files before importing any.
export function serveCaptures(dir, port, { busy = () => false } = {}) {
    const server = http.createServer((req, res) => {
        // The plugin UI runs in a sandboxed iframe with a null origin, and
        // Chrome's Private Network Access preflights requests to localhost.
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Private-Network', 'true');
        if (req.method === 'OPTIONS') {
            res.setHeader('Access-Control-Allow-Methods', 'GET');
            res.setHeader('Access-Control-Allow-Headers', '*');
            res.statusCode = 204;
            res.end();
            return;
        }
        const url = new URL(req.url, 'http://localhost');
        // The plugin reports each import step here, so if Figma dies
        // mid-import the last lines say where.
        if (url.pathname === '/log' && req.method === 'POST') {
            let body = '';
            req.on('data', (d) => {
                if (body.length < 4000) body += d;
            });
            req.on('end', () => {
                try {
                    fs.appendFileSync(
                        path.join(dir, '.plugin-log.txt'),
                        `${new Date().toISOString()} ${body.replace(/\s+/g, ' ').slice(0, 2000)}\n`,
                    );
                } catch (e) {}
                res.statusCode = 204;
                res.end();
            });
            return;
        }
        if (url.pathname === '/status') {
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ busy: !!busy() }));
            return;
        }
        if (url.pathname === '/captures') {
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify(listCaptures(dir)));
            return;
        }
        const m = url.pathname.match(
            /^\/captures\/([^/]+\.figma-layout\.json)$/,
        );
        if (m) {
            const file = path.join(
                dir,
                path.basename(decodeURIComponent(m[1])),
            );
            if (fs.existsSync(file)) {
                res.setHeader('Content-Type', 'application/json');
                fs.createReadStream(file).pipe(res);
                return;
            }
        }
        res.statusCode = 404;
        res.end('not found');
    });
    return new Promise((resolve, reject) => {
        server.once('error', (e) =>
            reject(
                e.code === 'EADDRINUSE'
                    ? new Error(
                          `Port ${port} is in use. Is live capture already running?`,
                      )
                    : e,
            ),
        );
        server.listen(Number(port), '127.0.0.1', () => resolve(server));
    });
}
