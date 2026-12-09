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

/* eslint import/no-unresolved: 0 */
import {
    app,
    BrowserWindow,
    dialog,
    ipcMain,
    nativeImage,
    shell,
} from 'electron';
import log from 'electron-log';
import path from 'path';

const remoteMain = require('@electron/remote/main');

class WindowManager {
    windows = [];

    childWindows = [];

    // Pop-outs are one per route: asking for a route that is already open
    // focuses the existing window instead of stacking another on top.
    childWindowsByRoute = new Map();

    title = '';

    url = '';

    width = 0;

    height = 0;

    shouldPromptExit = false;

    constructor() {
        // https://github.com/electron/electron/blob/master/docs/api/app.md#event-activate-os-x
        // Emitted when the application is activated, which usually happens
        // when the user clicks on the application's dock icon.
        app.on('activate', (e) => {
            const window = this.getWindow();
            if (!window) {
                this.openWindow(this.url, {
                    title: this.title,
                    width: this.width || 500,
                    height: this.height || 400,
                    // Set minimum screen resolution
                    minWidth: 1024,
                    minHeight: 768,
                });
            }
        });

        // https://github.com/electron/electron/blob/master/docs/api/app.md#event-window-all-closed
        // Emitted when all windows have been closed.
        // This event is only emitted when the application is not going to quit.
        // If the user pressed Cmd + Q, or the developer called app.quit(), Electron
        // will first try to close all the windows and then emit the will-quit event,
        // and in this case the window-all-closed event would not be emitted.
        app.on('window-all-closed', () => {
            // On OS X it is common for applications and their menu bar
            // to stay active until the user quits explicitly with Cmd + Q
            if (process.platform === 'darwin') {
                const window = this.getWindow();
                if (window) {
                    // Remember current window attributes that will be used for the next 'activate' event
                    this.title = window.title;
                    this.url = window.webContents.getURL();

                    const [width, height] = window.getSize();
                    this.width = width;
                    this.height = height;
                }
            }

            app.quit();
        });

        ipcMain.on('assignPromptExit', (_msg, promptExit) => {
            this.shouldPromptExit = promptExit;
        });
    }

    /**
     * Brings an already-open pop-out for this route to the front.
     * Returns false when there is none, so the caller should open one.
     */
    focusChildWindow(route) {
        const window = this.childWindowsByRoute.get(route);

        if (!window || window.isDestroyed()) {
            this.childWindowsByRoute.delete(route);
            return false;
        }

        if (window.isMinimized()) {
            window.restore();
        }
        window.show();
        window.focus();

        return true;
    }

    getChildWindows() {
        return this.childWindows.filter((window) => !window.isDestroyed());
    }

    registerChildWindow(window, route) {
        this.childWindows.push(window);
        if (route) {
            this.childWindowsByRoute.set(route, window);
        }

        // A pop-out really closes rather than hiding: hiding a window that
        // has a parent is unreliable on macOS and could take the main window,
        // and with it the app, down too. The pop-out is rebuilt (and re-seeded
        // with history) the next time it is opened.
        window.on('closed', () => {
            const index = this.childWindows.indexOf(window);
            if (index >= 0) {
                this.childWindows.splice(index, 1);
            }
            if (route && this.childWindowsByRoute.get(route) === window) {
                this.childWindowsByRoute.delete(route);
            }
        });
    }

    registerMainWindow(window) {
        this.windows.push(window);

        // Only the main window asks before exiting - closing a pop-out is
        // not exiting gSender.
        window.on('close', (e) => {
            if (this.shouldPromptExit) {
                const image = nativeImage.createFromPath(
                    '../app/images/favicon.png',
                );
                const options = {
                    type: 'question',
                    buttons: ['No', 'Yes'],
                    message: 'Exit gSender',
                    detail: 'Are you sure you want to exit?',
                    icon: image,
                };
                const response = dialog.showMessageBoxSync(null, options);
                if (response === 0) {
                    e.preventDefault();
                }
            }
        });

        // Closing the main window is what exits the app, regardless of which
        // pop-outs are still open or the platform's usual conventions.
        window.on('closed', () => {
            const index = this.windows.indexOf(window);
            if (index >= 0) {
                this.windows.splice(index, 1);
            }

            this.getChildWindows().forEach((child) => child.destroy());
            this.childWindows = [];
            this.childWindowsByRoute.clear();

            app.quit();
        });
    }

    async openWindow(
        url,
        options,
        splashScreen,
        shouldMaximize = true,
        isChild = false,
        route = null,
        splashProgress = null,
    ) {
        const window = new BrowserWindow({
            ...options,
            show: false,
            // Matches the app's dark shell, so nothing flashes white if the
            // window is ever shown before the app has painted
            backgroundColor: '#111827',
            autoHideMenuBar: true,
            webPreferences: {
                nodeIntegration: true,
                contextIsolation: false,
                preload: path.join(__dirname, 'preload.js'),
            },
        });
        const webContents = window.webContents;

        // Registered before any await, so a second request for the same route
        // arriving while this one is still loading finds it and focuses it.
        if (isChild) {
            this.registerChildWindow(window, route);
        } else {
            this.registerMainWindow(window);
        }

        // Enable remote API
        remoteMain.enable(window.webContents);
        // Show or hide window toolbar
        window.removeMenu();
        window.webContents.once('did-finish-load', () => {
            window.setTitle(options.title);
        });

        window.on('maximize', (event) => {
            window.webContents.send('maximize-window');
        });

        // Open every external link in a new window
        // https://github.com/electron/electron/blob/master/docs/api/web-contents.md
        webContents.setWindowOpenHandler(({ url }) => {
            shell.openExternal(url);
            return { action: 'deny' };
        });

        if (splashScreen) {
            this.revealAfterFirstRender(
                window,
                splashScreen,
                splashProgress,
                shouldMaximize,
            );
        } else {
            if (shouldMaximize) {
                window.maximize();
            }
            window.show();
        }

        // Call `ses.setProxy` to ignore proxy settings
        // http://electron.atom.io/docs/latest/api/session/#sessetproxyconfig-callback
        const ses = webContents.session;
        ses.setProxy({ proxyRules: 'direct://' }).then(() => {
            window.loadURL(url);
        });

        await ses.clearCache();

        return window;
    }

    /**
     * Keeps the splash up until the renderer reports its first painted frame
     * ('app-boot-progress' → 'rendered', sent from entry-client.tsx), then
     * swaps it for the main window. Showing on 'dom-ready' left a blank
     * window while settings, translations and the app bundle loaded.
     *
     * Any load failure, crash or hang reveals the window anyway, so a
     * renderer that never reports can't leave the app invisible.
     */
    revealAfterFirstRender(
        window,
        splashScreen,
        splashProgress,
        shouldMaximize,
    ) {
        const { webContents } = window;
        let revealed = false;
        let fallbackTimer = null;

        const reveal = (reason) => {
            if (revealed) {
                return;
            }
            revealed = true;
            clearTimeout(fallbackTimer);
            ipcMain.removeListener('app-boot-progress', onBootProgress);
            if (reason !== 'rendered') {
                log.warn(`[startup] showing main window early: ${reason}`);
            }
            if (!window.isDestroyed()) {
                if (shouldMaximize) {
                    window.maximize();
                }
                window.show();
            }
            if (!splashScreen.isDestroyed()) {
                splashScreen.close();
                splashScreen.destroy();
            }
        };

        function onBootProgress(event, stage) {
            if (event.sender !== webContents) {
                return;
            }
            splashProgress?.report(stage);
            if (stage === 'rendered') {
                // Let the full bar register before swapping windows
                setTimeout(() => reveal('rendered'), 150);
            }
        }
        ipcMain.on('app-boot-progress', onBootProgress);

        webContents.once('did-start-loading', () => {
            splashProgress?.report('page-loading');
        });
        webContents.once('dom-ready', () => {
            splashProgress?.report('dom-ready');
        });

        webContents.on(
            'did-fail-load',
            (_e, code, description, _url, isMainFrame) => {
                // -3 is ERR_ABORTED, which a redirect or reload also produces
                if (isMainFrame && code !== -3) {
                    reveal(`did-fail-load ${code} ${description}`);
                }
            },
        );
        webContents.once('render-process-gone', (_e, details) => {
            reveal(`render-process-gone ${details?.reason}`);
        });
        window.once('unresponsive', () => reveal('unresponsive'));
        window.once('closed', () => reveal('closed'));

        fallbackTimer = setTimeout(
            () => reveal('no render signal after 30s'),
            30000,
        );
    }

    createSplashScreen(options) {
        const splashScreen = new BrowserWindow({
            ...options,
        });

        return splashScreen;
    }

    getWindow(index = 0) {
        if (this.windows.length === 0) {
            return null;
        }
        return this.windows[index] || null;
    }
}

export default WindowManager;
