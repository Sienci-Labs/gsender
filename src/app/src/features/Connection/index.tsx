import { usePostHog } from '@posthog/react';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from 'app/components/shadcn/Popover';
import { GRBL } from 'app/constants';
import { useAppTranslation } from 'app/i18n';
import controller from 'app/lib/controller';
import { isIPv4 } from 'app/lib/utils';
import store from 'app/store';
import cn from 'classnames';
import get from 'lodash/get';
import pubsub from 'pubsub-js';
import { useEffect, useRef, useState } from 'react';
import { connect } from 'react-redux';
import WidgetConfig from '../WidgetConfig/WidgetConfig';
import { ConnectionInfo } from './components/ConnectionInfo';
import { ConnectionStateIndicator } from './components/ConnectionStateIndicator';
import { DisconnectButton } from './components/DisconnectButton';
import { PortListings } from './components/PortListings';
import type { Port } from './definitions';
import { refreshPorts, refreshPortsOnParentEntry } from './utils/connection';

export enum ConnectionState {
    DISCONNECTED,
    CONNECTED,
    CONNECTING,
    ERROR,
}

export enum ConnectionType {
    DISCONNECTED = 'DISCONNECTED',
    ETHERNET = 'ETHERNET',
    USB = 'USB',
    REMOTE = 'REMOTE',
}

export interface ConnectionProps {
    ports: Port[];
    unrecognizedPorts: Port[];
    reportedFirmware: FirmwareFlavour;
}

export type FirmwareFlavour = 'Grbl' | 'grblHAL' | '';

function Connection(props: ConnectionProps) {
    const { t } = useAppTranslation();
    const connectionConfig = new WidgetConfig('connection');
    const posthog = usePostHog();

    // Add listener for reconnect request
    useEffect(() => {
        pubsub.subscribe('reconnect', () => {
            attemptAutoConnect(true);
        });

        return () => {
            pubsub.unsubscribe('reconnect');
        };
    }, []);

    const [connectionState, setConnectionState] = useState(
        ConnectionState.DISCONNECTED,
    );
    // attemptAutoConnect runs from closures captured on mount (setTimeout, pubsub),
    // so it must read the live state from a ref rather than `connectionState`.
    const connectionStateRef = useRef(connectionState);
    useEffect(() => {
        connectionStateRef.current = connectionState;
    }, [connectionState]);
    const [connectionType, setConnectionType] = useState(
        ConnectionType.DISCONNECTED,
    );

    const [firmware, setFirmware] = useState<FirmwareFlavour>('Grbl');

    const [activePort, setActivePort] = useState('');
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);

    const [isOpen, setIsOpen] = useState(false);

    const closeTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const connectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const isHoveringRef = useRef(false);
    // Auto-connect runs at most once per app session. The server re-emits
    // `startup` on every socket (re)connect, which must not reopen the port.
    const hasAutoConnectedRef = useRef(false);

    useEffect(() => {
        const onSerialPortClose = () => {
            onControllerDisconnect();
        };
        controller.addListener('serialport:close', onSerialPortClose);

        // A remote/browser client can be auto-joined to an already-open
        // connection server-side (see lib/controller.ts's "startup" handler)
        // without ever going through handleConnect(). Sync the local widget
        // state so the header button reflects "Connected" in that case too.
        controller.addListener('serialport:openController', () => {
            setConnectionState((prevState) => {
                if (prevState === ConnectionState.CONNECTED) {
                    return prevState;
                }
                const port = controller.port;
                setActivePort(port);
                setConnectionType(
                    isIPv4(port) ? ConnectionType.ETHERNET : ConnectionType.USB,
                );
                return ConnectionState.CONNECTED;
            });
        });

        const preferredFirmware = store.get(
            'widgets.connection.controller.type',
            'grbl',
        );
        setFirmware(preferredFirmware);

        refreshPorts();

        // Gate auto-connect on the backend socket being up, not a timer: the
        // socket is only created after an async signin in App.tsx, and an
        // open issued before then is silently dropped by controller.openPort.
        const onStartup = () => {
            if (hasAutoConnectedRef.current) {
                return;
            }
            hasAutoConnectedRef.current = true;
            attemptAutoConnect();
        };
        controller.addListener('startup', onStartup);
        // Remount after startup already fired (StrictMode, /remote route).
        if (controller.socket?.connected) {
            onStartup();
        }

        return () => {
            controller.removeListener('serialport:close', onSerialPortClose);
            controller.removeListener('startup', onStartup);
            if (closeTimeoutRef.current) {
                clearTimeout(closeTimeoutRef.current);
            }
            if (connectTimeoutRef.current) {
                clearTimeout(connectTimeoutRef.current);
            }
        };
    }, []);

    useEffect(() => {
        setFirmware(props.reportedFirmware);
    }, [props.reportedFirmware]);

    function handleConnect(port: string, type: ConnectionType) {
        if (!port) {
            console.error('Connect called with empty port');
        }

        // No backend socket yet: openPort would no-op and leave the UI stuck
        // on "Connecting..." with no callback ever arriving.
        if (!controller.socket) {
            console.error('Connect called before backend socket exists');
            setConnectionState(ConnectionState.ERROR);
            return;
        }

        const network = type === ConnectionType.ETHERNET;
        const baud = Number(store.get('widgets.connection.baudrate'));
        const defaultFirmware = store.get('workspace.defaultFirmware', GRBL);

        const ethernetPort = store.get('widgets.connection.ethernetPort', 23);

        // workflow - set element to connecting state, attempt to connect, and use callback to update state on end
        // Update the ref synchronously so a second connect attempt issued before
        // the next render sees we're already connecting.
        connectionStateRef.current = ConnectionState.CONNECTING;
        setConnectionState(ConnectionState.CONNECTING);
        setConnectionType(type);
        setIsDropdownOpen(false);

        // Safety net: if the backend callback never fires (e.g. silent hang),
        // reset the UI to ERROR. The server acks once firmware detection has
        // finished (at most ~5.5s, then the fallback firmware is used); USB
        // waits past the server's 10s pendingOpen timeout so a slow-but-healthy
        // open still reports its own result.
        if (connectTimeoutRef.current) {
            clearTimeout(connectTimeoutRef.current);
            connectTimeoutRef.current = null;
        }
        connectTimeoutRef.current = setTimeout(
            () => {
                connectTimeoutRef.current = null;
                setConnectionState(ConnectionState.ERROR);
            },
            type === ConnectionType.ETHERNET ? 8000 : 12000,
        );

        // Attempt connect with callback
        controller.openPort(
            port,
            // firmware,
            {
                baudrate: baud,
                network,
                defaultFirmware,
                ethernetPort,
            },
            (err: string) => {
                if (connectTimeoutRef.current) {
                    clearTimeout(connectTimeoutRef.current);
                    connectTimeoutRef.current = null;
                }
                if (err) {
                    setConnectionState(ConnectionState.ERROR);
                    posthog?.capture('connection_failed', {
                        port,
                        connection_type: type,
                        error: err,
                    });
                    return;
                }

                setConnectionState(ConnectionState.CONNECTED);
                setActivePort(port);

                // Version isn't available until firmware startup arrives after port open
                setTimeout(() => {
                    const version = get(controller.settings, 'version');
                    const firmwareVersion = get(version, 'version', 'Unknown');
                    const firmwareVersionSemver = get(
                        version,
                        'semver',
                        'Unknown',
                    );

                    const payload = {
                        port,
                        connection_type: type,
                        baudrate: baud,
                        firmware: controller.type || defaultFirmware,
                        firmware_version: firmwareVersion,
                        firmware_version_semver: firmwareVersionSemver,
                    };

                    posthog?.capture('machine_connected', payload);
                }, 1500);
            },
        );

        connectionConfig.set('port', port);
        connectionConfig.set('baudrate', baud);
    }

    function onControllerDisconnect() {
        setConnectionState(ConnectionState.DISCONNECTED);
        setConnectionType(ConnectionType.DISCONNECTED);
        setActivePort('');
    }

    function onDisconnectClick() {
        posthog?.capture('machine_disconnected', {
            port: activePort,
            connection_type: connectionType,
        });
        setConnectionState(ConnectionState.DISCONNECTED);
        setConnectionType(ConnectionType.DISCONNECTED);

        controller.closePort(activePort, (err: string) => {
            if (err) {
                console.error(err);
            }
            refreshPorts();
        });
    }

    function attemptAutoConnect(force = false) {
        const autoReconnect = connectionConfig.get('autoReconnect', false);
        const port = connectionConfig.get('port', null);

        if (
            connectionStateRef.current !== ConnectionState.DISCONNECTED ||
            (!autoReconnect && !force) ||
            !port
        ) {
            return;
        }

        // TODO: Add autoconnect for ethernet
        if (isIPv4(port)) {
            handleConnect(port, ConnectionType.ETHERNET);
            return;
        }

        handleConnect(port, ConnectionType.USB);
    }

    const handleMouseEnter = () => {
        // Cancel any pending close timeout
        if (closeTimeoutRef.current) {
            clearTimeout(closeTimeoutRef.current);
            closeTimeoutRef.current = null;
        }
        isHoveringRef.current = true;
        setIsOpen(true);
    };

    const handleMouseLeave = () => {
        // Debounce popover close - only set flag to false after delay
        closeTimeoutRef.current = setTimeout(() => {
            isHoveringRef.current = false;
            setIsOpen(false);
        }, 250);
    };

    const handleClick = () => {
        setIsOpen((prev) => !prev);
    };

    const toggleDropdown = (e: React.MouseEvent | React.KeyboardEvent) => {
        if (
            connectionState === ConnectionState.DISCONNECTED ||
            connectionState === ConnectionState.ERROR
        ) {
            e.stopPropagation();
            refreshPorts();
            setIsDropdownOpen(!isDropdownOpen);
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggleDropdown(e);
        } else if (e.key === 'Escape') {
            setIsDropdownOpen(false);
        }
    };

    return (
        <Popover open={isOpen} onOpenChange={setIsOpen}>
            <div
                className="relative group z-50"
                onMouseEnter={() => {
                    refreshPortsOnParentEntry();
                    handleMouseEnter();
                }}
                onMouseLeave={handleMouseLeave}
                role="button"
                aria-haspopup="true"
                aria-expanded={isDropdownOpen}
                aria-label={t('workspace:connection.menuLabel')}
                tabIndex={0}
            >
                {connectionState !== ConnectionState.CONNECTED && (
                    <div
                        className={cn(
                            'absolute -inset-0.5 bg-gradient-to-r from-blue-300 to-blue-800 rounded-lg blur opacity-70 group-hover:opacity-100 transition duration-1000 group-hover:duration-200',
                        )}
                    />
                )}
                <PopoverTrigger asChild>
                    <button
                        className="h-12 max-xl:h-10 relative border border-gray-400 bg-gray-100 font-bold px-4 py-2 max-sm:p-1 ring-1 ring-gray-900/5 gap-4 justify-between items-center rounded-lg leading-none flex flex-row items-top portrait:min-w-[170px] portrait:max-sm:min-w-max min-w-[250px] max-xl:min-w-[180px] max-sm:min-w-0 dark:bg-surface-raised text-black dark:text-content-primary cursor-pointer"
                        onClick={handleClick}
                    >
                        <ConnectionStateIndicator
                            state={connectionState}
                            type={connectionType}
                        />
                        {connectionState === ConnectionState.DISCONNECTED && (
                            <span className="max-sm:hidden portrait:hidden animate-pulse">
                                {t('workspace:connection.connectToCnc')}
                            </span>
                        )}
                        {connectionState === ConnectionState.DISCONNECTED && (
                            <span className="max-sm:hidden landscape:hidden animate-pulse">
                                {t('workspace:connection.connect')}
                            </span>
                        )}
                        {connectionState === ConnectionState.CONNECTING && (
                            <span className="max-sm:hidden">
                                {t('workspace:connection.connecting')}
                            </span>
                        )}
                        {connectionState === ConnectionState.ERROR && (
                            <span className="max-sm:hidden">
                                {t('workspace:connection.unableToConnect')}
                            </span>
                        )}
                        {connectionState == ConnectionState.CONNECTED && (
                            <ConnectionInfo
                                port={activePort}
                                firmwareType={firmware}
                            />
                        )}
                        {connectionState == ConnectionState.CONNECTED && (
                            <DisconnectButton
                                disconnectHandler={onDisconnectClick}
                            />
                        )}
                    </button>
                </PopoverTrigger>
                {(connectionState == ConnectionState.DISCONNECTED ||
                    connectionState === ConnectionState.ERROR) && (
                    <PopoverContent
                        align="start"
                        sideOffset={0}
                        className="w-auto p-0 min-w-[250px] mt-1"
                        onOpenAutoFocus={(e) => e.preventDefault()}
                    >
                        <PortListings
                            connectHandler={(port, type) => {
                                handleConnect(port, type);
                                setIsOpen(false);
                            }}
                            unrecognizedPorts={props.unrecognizedPorts}
                            ports={props.ports}
                        />
                    </PopoverContent>
                )}
            </div>
        </Popover>
    );
}

export default connect((store) => {
    const connection = get(store, 'connection', {});
    const ports: Port[] = get(connection, 'ports', []);
    const unrecognizedPorts: Port[] = get(connection, 'unrecognizedPorts', []);
    const reportedFirmware: FirmwareFlavour = get(
        store,
        'controller.type',
        'Grbl',
    );

    return {
        ports,
        unrecognizedPorts,
        reportedFirmware,
    };
})(Connection);
