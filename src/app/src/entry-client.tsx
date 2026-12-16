import ReactDOM from 'react-dom/client';

import App from './App';
import { initLanguage } from './i18n';
import PostHogConfig from './posthog-config';
import store from './store';

import './sentry-config';
import './index.css';

// Use createRoot instead of hydrateRoot since we don't need full SSR for Electron app
// 用配置文件中的 workspace.language 兜底：覆盖安装后 localStorage 可能被清空，
// 而用户配置文件仍在，可按其恢复中文界面，避免界面退回英文而设置页仍显示中文。
initLanguage(store.get('workspace.language'));

const root = ReactDOM.createRoot(document.getElementById('app') as HTMLElement);
root.render(
    <PostHogConfig>
        <App />
    </PostHogConfig>,
);
