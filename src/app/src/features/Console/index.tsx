import { usePostHog } from '@posthog/react';
import type { FIRMWARE_TYPES_T } from 'app/definitions/firmware';
import { i18n, useAppTranslation } from 'app/i18n';
import { useCarveVisible } from 'app/hooks/useCarveVisible';
import controller from 'app/lib/controller';
import { toast } from 'app/lib/toaster';
import isElectron from 'is-electron';
import { Unplug } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { ConsoleInput } from './components/ConsoleInput';
import { ConsoleList } from './components/ConsoleList';
import { ConsoleToolbar } from './components/ConsoleToolbar';
import { markPortAnnounced } from './consoleIngest';
import {
    type ConsoleHistoryEntry,
    clearConsole,
    getMessages,
    seedConsole,
} from './consoleStore';
import { type ConsoleFilter, isMessageVisible } from './definitions';
import { useConsoleMessages } from './useConsoleMessages';

import './styles.css';

const COPY_HISTORY_LIMIT = 50;

type ConsoleProps = {
    isActive: boolean;
    isChildWindow?: boolean;
    // Hides the copy/clear/pop-out toolbar buttons — for hosts too narrow to
    // fit them (e.g. the pendant's console tab).
    showActions?: boolean;
};

const Console = ({
    isActive,
    isChildWindow,
    showActions = true,
}: ConsoleProps) => {
    const [port, setPort] = useState(controller.port);
    const [filter, setFilter] = useState<ConsoleFilter>('all');
    const [hideOk, setHideOk] = useState(false);
    const posthog = usePostHog();
    const { t } = useAppTranslation();
    const carveVisible = useCarveVisible();

    // Joining a port makes the server send this window another
    // 'serialport:open', which would ask us to join again. Track what we have
    // already joined so the pop-out settles after the first round trip.
    const joinedPort = useRef<string | null>(null);

    const joinPort = (nextPort: string) => {
        if (!nextPort || joinedPort.current === nextPort) {
            return;
        }

        joinedPort.current = nextPort;
        controller.addClient(nextPort);
    };

    const messages = useConsoleMessages();

    const visibleMessages = useMemo(
        () =>
            filter === 'all' && !hideOk
                ? messages
                : messages.filter((message) =>
                      isMessageVisible(message, filter, hideOk),
                  ),
        [messages, filter, hideOk],
    );

    const controllerEvents: {
        [key: string]: Function;
    } = {
        'serialport:open': (options: {
            port: string;
            baudrate: string;
            controllerType: FIRMWARE_TYPES_T;
            inuse: boolean;
        }) => {
            const { port } = options;
            setPort(port);
            if (isChildWindow) {
                joinPort(port);
            }
        },
        'serialport:close': () => {
            joinedPort.current = null;
            setPort('');
        },
    };

    const handleClear = () => {
        clearConsole();

        toast.info(i18n.t('notifications:console.cleared'), {
            position: 'bottom-right',
        });

        posthog?.capture('console_cleared');
    };

    // Copies the raw stream rather than the current view, so a filtered
    // console still yields the last 50 lines the machine actually saw.
    const handleCopy = async () => {
        const lastMessages = getMessages().slice(-COPY_HISTORY_LIMIT);

        if (lastMessages.length === 0) {
            return;
        }

        try {
            await navigator.clipboard.writeText(
                lastMessages.map((item) => item.message).join('\n'),
            );

            toast.success(
                i18n.t('notifications:console.commandsCopied', {
                    count: lastMessages.length,
                }),
                {
                    duration: 3000,
                    position: 'bottom-right',
                },
            );

            posthog?.capture('console_history_copied', {
                commands: lastMessages.map((item) => item.message),
            });
        } catch (error) {
            toast.error(i18n.t('notifications:console.copyFailed'), {
                duration: 3000,
                position: 'bottom-right',
            });
            console.error('Failed to copy commands to clipboard:', error);
        }
    };

    const handlePopout = () => {
        if (!isElectron()) {
            toast.info(i18n.t('notifications:console.webViewUnavailable'), {
                position: 'bottom-right',
            });
            return;
        }

        window.ipcRenderer.send('open-new-window', '/console');
        posthog?.capture('console_popout_opened');
    };

    // Returns a function that removes what it registered.
    function registerIPCListeners(): () => void {
        const { ipcRenderer } = window;

        if (!isChildWindow) {
            // Send this window's connection and console history to a pop-out
            // that is starting up, so it doesn't open blank.
            const sendConsoleData = () => {
                const history: ConsoleHistoryEntry[] = getMessages().map(
                    ({ message, type }) => ({ message, type }),
                );
                ipcRenderer.send('receive-data', {
                    widget: 'console',
                    data: { port: controller.port, history },
                });
            };

            ipcRenderer.on('get-data-console', sendConsoleData);

            return () => {
                ipcRenderer.removeListener('get-data-console', sendConsoleData);
            };
        }

        // Receive console history and controller port from the main window
        const receiveConsoleData = (
            _: unknown,
            data: { port: string; history?: ConsoleHistoryEntry[] },
        ) => {
            const { port, history } = data;

            // Seed before joining, so lines from our own connection land
            // after the history rather than interleaved with it.
            if (history) {
                seedConsole(history);
            }
            if (port) {
                markPortAnnounced(port);
            }

            controller.port = port;
            joinPort(port);
            setPort(port);
        };

        const reconnect = (
            _: unknown,
            options: { port: string; type: FIRMWARE_TYPES_T },
        ) => {
            const { port, type } = options;
            controller.port = port;
            controller.type = type;
            joinPort(port);
            setPort(port);
        };

        ipcRenderer.on('recieve-data-console', receiveConsoleData);
        ipcRenderer.on('reconnect', reconnect);

        return () => {
            ipcRenderer.removeListener(
                'recieve-data-console',
                receiveConsoleData,
            );
            ipcRenderer.removeListener('reconnect', reconnect);
        };
    }

    const addControllerEvents = () => {
        Object.keys(controllerEvents).forEach((eventName) => {
            const callback = controllerEvents[eventName];
            controller.addListener(eventName, callback);
        });
    };

    const removeControllerEvents = () => {
        Object.keys(controllerEvents).forEach((eventName) => {
            const callback = controllerEvents[eventName];
            controller.removeListener(eventName, callback);
        });
    };

    useEffect(() => {
        let removeIPCListeners: (() => void) | undefined;

        if (isElectron()) {
            removeIPCListeners = registerIPCListeners();
            if (isChildWindow) {
                // ask main window for data for component we are about to render
                window.ipcRenderer.send('get-data', 'console');
            }
        }

        addControllerEvents();

        return () => {
            removeIPCListeners?.();
            removeControllerEvents();
        };
    }, []);

    return (
        <>
            <div
                className={`absolute top-0 left-0 rounded-lg w-full h-full bg-gray-50 z-10 transition-opacity dark:text-content-primary dark:bg-surface-raised
                    duration-300 ${port !== '' ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
            >
                <div className="flex flex-col justify-center items-center gap-2 h-full text-gray-600 dark:text-content-muted">
                    <Unplug className="h-12 w-12" />
                    <span className="text-sm">
                        {t('workspace:console.notConnected')}
                    </span>
                </div>
            </div>
            <div className="grid grid-rows-[auto_1fr_auto] absolute gap-1 top-0 left-0 w-full h-full p-1">
                <ConsoleToolbar
                    filter={filter}
                    onFilterChange={setFilter}
                    hideOk={hideOk}
                    onHideOkChange={setHideOk}
                    onCopy={handleCopy}
                    onClear={handleClear}
                    onPopout={handlePopout}
                    showPopout={!isChildWindow}
                    showActions={showActions}
                />
                <ConsoleList
                    messages={visibleMessages}
                    isActive={isActive && carveVisible}
                    isFiltered={
                        (filter !== 'all' || hideOk) && messages.length > 0
                    }
                />
                <ConsoleInput />
            </div>
        </>
    );
};

export default Console;
