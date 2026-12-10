/*
 * Copyright (C) 2021 Sienci Labs Inc.
 *
 * This file is part of gSender.
 *
 * gSender is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, under version 3 of the License.
 *
 * gSender is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with gSender.  If not, see <https://www.gnu.org/licenses/>.
 *
 * Contact for information regarding this program and its license
 * can be sent through gSender@sienci.com or mailed to the main office
 * of Sienci Labs Inc. in Waterloo, Ontario, Canada.
 *
 */

import log from 'electron-log';

/**
 * Startup stages, in the order they normally happen. The first group is
 * reported by the main process, the rest by the renderer over the
 * 'app-boot-progress' IPC channel (see entry-client.tsx). `ceiling` is how far
 * the splash bar may creep while waiting for the next stage.
 */
const STAGES = {
    splash: { percent: 5, ceiling: 9, label: 'Starting…' },
    'server-start': { percent: 10, ceiling: 38, label: 'Starting server…' },
    'server-ready': { percent: 40, ceiling: 48, label: 'Server ready' },
    'page-loading': {
        percent: 50,
        ceiling: 58,
        label: 'Loading interface…',
    },
    'dom-ready': { percent: 60, ceiling: 68, label: 'Loading interface…' },
    store: { percent: 70, ceiling: 76, label: 'Loading settings…' },
    i18n: { percent: 78, ceiling: 88, label: 'Loading language…' },
    'app-module': { percent: 90, ceiling: 98, label: 'Preparing workspace…' },
    rendered: { percent: 100, ceiling: 100, label: 'Ready' },
};

/**
 * Drives the splash screen's loading bar. Progress only ever moves forward,
 * and each stage's elapsed time is logged so slow startups can be diagnosed
 * from the main log.
 */
export function createSplashProgress(splashWindow) {
    const startedAt = Date.now();
    let current = 0;
    let lastState = null;

    const send = (state) => {
        if (!splashWindow || splashWindow.isDestroyed()) {
            return;
        }
        const { webContents } = splashWindow;
        if (webContents.isLoading()) {
            // The page isn't listening yet; replay once it has loaded.
            return;
        }
        webContents.send('splash-progress', state);
    };

    // A stage reported before the splash page finished loading would be lost
    if (splashWindow && !splashWindow.isDestroyed()) {
        splashWindow.webContents.once('did-finish-load', () => {
            if (lastState) {
                send(lastState);
            }
        });
    }

    return {
        report(stage) {
            const info = STAGES[stage];
            if (!info || info.percent <= current) {
                return;
            }
            current = info.percent;
            log.info(`[startup] ${stage} at ${Date.now() - startedAt}ms`);
            lastState = { stage, ...info };
            send(lastState);
        },
        get percent() {
            return current;
        },
    };
}
