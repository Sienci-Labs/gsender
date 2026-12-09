import { useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import { initI18n, watchLanguagePreference } from './i18n';
import store, { initStore } from './store';

import './sentry-config';
import './index.css';

type BootStage = 'store' | 'i18n' | 'app-module' | 'rendered';

// Tells Electron's main process how far startup has got, which drives the
// splash screen's loading bar and keeps the splash up until the app has
// painted (see electron-app/WindowManager.js revealAfterFirstRender).
// window.ipcRenderer only exists in Electron, so in a browser or remote
// client this does nothing.
const reportBootProgress = (stage: BootStage) => {
    const { ipcRenderer } = window as Window & {
        ipcRenderer?: { send: (channel: string, ...args: unknown[]) => void };
    };
    ipcRenderer?.send('app-boot-progress', stage);
};

/** Reports 'rendered' once the first full render has been painted. */
function BootSignal() {
    useEffect(() => {
        // Effects run after commit; two frames on, that commit is on screen
        requestAnimationFrame(() =>
            requestAnimationFrame(() => reportBootProgress('rendered')),
        );
    }, []);
    return null;
}

// Many modules read the store at import time, so settings must be loaded from
// the server before App (and everything it pulls in) is evaluated.
async function bootstrap() {
    const container = document.getElementById('app') as HTMLElement;

    await initStore();
    reportBootProgress('store');
    await initI18n(store.get('workspace.language', 'system'));
    reportBootProgress('i18n');
    watchLanguagePreference(store);

    const [{ default: App }, { default: PostHogConfig }] = await Promise.all([
        import('./App'),
        import('./posthog-config'),
    ]);
    reportBootProgress('app-module');

    // Use createRoot instead of hydrateRoot since we don't need full SSR for Electron app
    const root = ReactDOM.createRoot(container);
    root.render(
        <PostHogConfig>
            <App />
            <BootSignal />
        </PostHogConfig>,
    );
}

bootstrap();
