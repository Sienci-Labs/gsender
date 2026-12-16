import { useEffect, useState } from 'react';
import { Provider as ReduxProvider } from 'react-redux';
import { HashRouter } from 'react-router';

import { store as reduxStore } from 'app/store/redux';
import rootSaga from 'app/store/redux/sagas';
import { sagaMiddleware } from 'app/store/redux/sagas';
import store from 'app/store';
import * as user from 'app/lib/user';
import controller from 'app/lib/controller';
import { Toaster } from './components/shadcn/Sonner';
import { ReactRoutes } from './react-routes';
import { AccessibilitySettingsHandler } from './features/Helper/AccessibilitySettingsHandler';
import { posthog } from 'posthog-js';
import isElectron from 'is-electron';
import { getLanguage, subscribeLanguage, tr } from 'app/i18n';

function App() {
    // 界面语言变化时强制整棵树重渲染，使使用 tr() 的静态文案也能即时切换
    const [interfaceLanguage, setInterfaceLanguage] = useState<string>(
        getLanguage(),
    );

    useEffect(() => {
        return subscribeLanguage(() => {
            setInterfaceLanguage(getLanguage());
        });
    }, []);

    useEffect(() => {
        const token = store.get('session.token');
        user.signin({ token }).then((result) => {
            const { authenticated, token } = result as {
                authenticated: boolean;
                token: string;
            };

            if (!authenticated) return;

            const host = '';
            const options = { query: 'token=' + token };

            controller.connect(host, options);
        });

        sagaMiddleware.run(rootSaga);

        const shouldSendUsageData = store.get(
            'workspace.collectUsageDataStatus',
            'pending',
        );

        if (shouldSendUsageData === 'accepted') {
            console.log('Collecting usage data through PostHog');
            posthog.opt_in_capturing();
        } else {
            posthog.opt_out_capturing();
        }

        if (isElectron()) {
            console.log('Getting windows registry');
            window.ipcRenderer
                .invoke('get-windows-registry')
                .then((value: boolean) => {
                    posthog.register({ isBundled: value });
                });
        }
    }, []);

    return (
        <>
            <ReduxProvider store={reduxStore}>
                <span data-interface-language={interfaceLanguage} hidden />
                <AccessibilitySettingsHandler />
                <Toaster
                    richColors
                    closeButton
                    theme="light"
                    visibleToasts={5}
                />
                {/* key 绑定界面语言：语言变化时整棵路由树卸载重建，
                    保证所有未订阅语言变化（含 useMemo / React.memo 缓存）
                    的组件都重新求值 tr()，避免按钮继续显示英文原文 */}
                <HashRouter key={interfaceLanguage}>
                    <ReactRoutes />
                </HashRouter>
            </ReduxProvider>
        </>
    );
}

export default App;
