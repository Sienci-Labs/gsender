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
import isElectron from 'is-electron';
import io, { type Socket } from 'socket.io-client';

export interface ControllerListeners {
    // Socket.IO Events
    // Fired upon a connection including a successful reconnection.
    connect: Array<Function>;
    // Fired upon a connection error.
    connect_error: Array<Function>;
    // Fired upon a connection timeout.
    connect_timeout: Array<Function>;
    // Fired when an error occurs.
    error: Array<Function>;
    // Fired upon a disconnection.
    disconnect: Array<Function>;
    // Fired upon a successful reconnection.
    reconnect: Array<Function>;
    // Fired upon an attempt to reconnect.
    reconnect_attempt: Array<Function>;
    // Fired upon an attempt to reconnect.
    reconnecting: Array<Function>;
    // Fired upon a reconnection attempt error.
    reconnect_error: Array<Function>;
    // Fired when couldn't reconnect within reconnectionAttempts.
    reconnect_failed: Array<Function>;
    // Fired when gcode errors are found in files...
    gcode_error: Array<Function>;
    gcode_error_checking_file: Array<Function>;

    // System ToolChange
    startup: Array<Function>;
    'config:change': Array<Function>;
    'task:start': Array<Function>;
    'task:finish': Array<Function>;
    'task:error': Array<Function>;
    'serialport:list': Array<Function>;
    'serialport:change': Array<Function>;
    'serialport:open': Array<Function>;
    'serialport:close': Array<Function>;
    'serialport:closeController': Array<Function>;
    'serialport:error': Array<Function>;
    'serialport:read': Array<Function>;
    'serialport:write': Array<Function>;
    'gcode:loaded': Array<Function>; // TO BE DEPRECATED
    'gcode:toolChange': Array<Function>;
    'feeder:status': Array<Function>;
    'feeder:pause': Array<Function>;
    'workflow:pause': Array<Function>;
    'sender:status': Array<Function>;
    'workflow:state': Array<Function>;
    'controller:settings': Array<Function>;
    'controller:state': Array<Function>;
    'settings:description': Array<Function>;
    'settings:alarms': Array<Function>;
    message: Array<Function>;
    'toolchange:start': Array<Function>;
    hPong: Array<Function>;
    'outline:start': Array<Function>;
    'file:load': Array<Function>;
    'file:unload': Array<Function>;
    'homing:flag': Array<Function>;
    'homing:has-homed': Array<Function>;
    'electronErrors:errorList': Array<Function>;
    'firmware:ready': Array<Function>;
    'sender:M0M1': Array<Function>;
    'ip:list': Array<Function>;
    'wizard:next': Array<Function>;
    realtime_report: Array<Function>;
    error_clear: Array<Function>;
    'toolchange:acknowledge': Array<Function>;
    'serialport:openController': Array<Function>;
    cyclestart_alt: Array<Function>;
    feedhold_alt: Array<Function>;
    virtual_stop_toggle: Array<Function>;
    filetype: Array<Function>;
    'toolchange:preHookComplete': Array<Function>;
    'flash:end': Array<Function>;
    'flash:message': Array<Function>;
    'flash:progress': Array<Function>;
    'spindle:add': Array<Function>;
    atci: Array<Function>;
    'grblHal:autoconfig': Array<Function>;
    'grblHal:info': Array<Function>;
    'ymodem:start': Array<Function>;
    'ymodem:complete': Array<Function>;
    'ymodem:progress': Array<Function>;
    'ymodem:error': Array<Function>;
    //A-Axis A.K.A Rotary-Axis events
    'rotaryAxis:updateState': Array<Function>;
    updateRotaryMode: Array<Function>;

    requestEstimateData: Array<Function>;
    'job:start': Array<Function>;
    'job:stop': Array<Function>;
    'sdcard:files': Array<Function>;
    'sdcard:clear': Array<Function>;
    'sdcard:json': Array<Function>;
    // Dev-only: emitted by the server when a plugin's files are updated.
    'plugins:changed': Array<Function>;
    'preferences:changed': Array<Function>;
    // A plugin-registered parser matched a firmware response.
    'plugin:parser:match': Array<Function>;
    // A plugin's parser was rejected, rate limited, or quarantined.
    'plugin:parser:error': Array<Function>;
    // A file was pushed onto this pendant remotely (Send to Pendant) and saved
    // to its file library rather than loaded as the active job.
    'remote:file-received': Array<Function>;
    // Byte-level progress of an in-flight Send to Pendant upload, reported by
    // the receiving side's remoteFileReceive service.
    'remote:file-incoming:start': Array<Function>;
    'remote:file-incoming:progress': Array<Function>;
    'remote:file-incoming:complete': Array<Function>;
    'remote:file-incoming:error': Array<Function>;
    // A desktop finished pairing with this pendant (QR or code claim).
    'remote:pair-complete': Array<Function>;
    // Desktop side: the set of pendants found over mDNS (or paired) changed.
    'pendant:discovered': Array<Function>;
}

const ensureArray = (...args: Array<any>) => {
    if (args.length === 0 || args[0] === undefined || args[0] === null) {
        return [];
    }
    if (args.length === 1) {
        return [].concat(args[0]);
    }
    return ([] as any).concat(args);
};

const noop = () => {};

class Controller {
    io: Function = noop;

    socket: Socket = null;

    listeners: ControllerListeners = {
        // Socket.IO Events
        // Fired upon a connection including a successful reconnection.
        connect: [],
        // Fired upon a connection error.
        connect_error: [],
        // Fired upon a connection timeout.
        connect_timeout: [],
        // Fired when an error occurs.
        error: [],
        // Fired upon a disconnection.
        disconnect: [],
        // Fired upon a successful reconnection.
        reconnect: [],
        // Fired upon an attempt to reconnect.
        reconnect_attempt: [],
        // Fired upon an attempt to reconnect.
        reconnecting: [],
        // Fired upon a reconnection attempt error.
        reconnect_error: [],
        // Fired when couldn't reconnect within reconnectionAttempts.
        reconnect_failed: [],
        // Fired when gcode errors are found in files...
        gcode_error: [],
        gcode_error_checking_file: [],

        // System ToolChange
        startup: [],
        'config:change': [],
        'task:start': [],
        'task:finish': [],
        'task:error': [],
        'serialport:list': [],
        'serialport:change': [],
        'serialport:open': [],
        'serialport:close': [],
        'serialport:closeController': [],
        'serialport:openController': [],
        'serialport:error': [],
        'serialport:read': [],
        'serialport:write': [],
        'gcode:loaded': [], // TO BE DEPRECATED
        'gcode:toolChange': [],
        'feeder:status': [],
        'feeder:pause': [],
        'workflow:pause': [],
        'sender:status': [],
        'workflow:state': [],
        'controller:settings': [],
        'controller:state': [],
        'settings:description': [],
        'settings:alarms': [],
        message: [],
        'toolchange:start': [],
        hPong: [],
        'outline:start': [],
        'file:load': [],
        'file:unload': [],
        'homing:flag': [],
        'homing:has-homed': [],
        'electronErrors:errorList': [],
        'firmware:ready': [],
        'sender:M0M1': [],
        'ip:list': [],
        'wizard:next': [],
        realtime_report: [],
        error_clear: [],
        'toolchange:acknowledge': [],
        cyclestart_alt: [],
        feedhold_alt: [],
        virtual_stop_toggle: [],
        filetype: [],
        'toolchange:preHookComplete': [],
        'flash:end': [],
        'flash:message': [],
        'flash:progress': [],
        'spindle:add': [],

        //A-Axis A.K.A Rotary-Axis events
        'rotaryAxis:updateState': [],
        updateRotaryMode: [],

        requestEstimateData: [],
        'job:start': [],
        'sdcard:files': [],
        'sdcard:clear': [],
        'sdcard:json': [],
        atci: [],
        'grblHal:autoconfig': [],
        'grblHal:info': [],
        'ymodem:start': [],
        'ymodem:complete': [],
        'ymodem:progress': [],
        'ymodem:error': [],
        'job:stop': [],
        'plugins:changed': [],
        'preferences:changed': [],
        // NOTE: these must appear in this object literal, not just in the
        // interface — the socket re-dispatch loop below iterates
        // Object.keys(this.listeners), so a key present only in the type would
        // silently never be subscribed to.
        'plugin:parser:match': [],
        'plugin:parser:error': [],
        'remote:file-received': [],
        'remote:file-incoming:start': [],
        'remote:file-incoming:progress': [],
        'remote:file-incoming:complete': [],
        'remote:file-incoming:error': [],
        'remote:pair-complete': [],
        'pendant:discovered': [],
    };

    context = {
        xmin: 0,
        xmax: 0,
        ymin: 0,
        ymax: 0,
        zmin: 0,
        zmax: 0,
    };

    // User-defined baud rates and ports
    baudrates: Array<number> = [];

    ports: Array<string> = [];

    loadedControllers: Array<string> = [];

    port = '';

    type = '';

    settings: Record<string, any> = {};

    state = {};

    workflow = {
        state: 'idle', // running|paused|idle
    };

    // Connection options
    host: string = '';

    next = noop;

    options: object = {};

    // @param {object} io The socket.io-client module.
    constructor(io: Function) {
        if (!io) {
            throw new Error(
                `Expected the socket.io-client module, but got: ${io}`,
            );
        }

        this.io = io;
    }

    // Whether or not the client is connected.
    // @return {boolean} Returns true if the client is connected, false otherwise.
    get connected(): boolean {
        return !!(this.socket && this.socket.connected);
    }

    get portOpen(): boolean {
        return this.connected && this.port.length > 0;
    }

    // Establish a connection to the server.
    // @param {string} host
    // @param {object} options
    // @param {function} next
    connect(host = '', options = {}, next = noop): void {
        if (typeof next !== 'function') {
            next = noop;
        }

        options = {
            ...options,
            reconnection: true,
            reconnectionDelay: 500,
            reconnectionAttempts: 10,
        };

        this.host = host;
        this.next = next;
        this.options = options;

        this.socket && this.socket.disconnect();
        this.socket = this.io(host, options).connect();

        // A join requested before the socket existed (a pop-out asks to join
        // as soon as it mounts, while sign-in is still in flight). socket.io
        // buffers the emit until the connection is up.
        if (this.pendingClientPort) {
            this.socket.emit('addclient', this.pendingClientPort);
            this.pendingClientPort = null;
        }

        this.socket.on('disconnect', (reason) => {
            if (reason !== 'io client disconnect') {
                this.reconnect();
            }
        });

        Object.keys(this.listeners).forEach((eventName) => {
            if (!this.socket) {
                return;
            }

            this.socket.on(eventName, (...args) => {
                if (eventName === 'serialport:open') {
                    const { controllerType = '', port = '' } = { ...args[0] };
                    this.port = port;
                    this.type = controllerType;
                }
                if (eventName === 'serialport:close') {
                    this.port = '';
                    this.type = '';
                    this.state = {};
                    this.settings = {};
                    this.workflow.state = 'idle';
                }
                if (eventName === 'workflow:state') {
                    this.workflow.state = args[0];
                }
                if (eventName === 'controller:settings') {
                    this.type = args[0];
                    this.settings = { ...args[1] };
                }
                if (eventName === 'controller:state') {
                    this.type = args[0];
                    this.state = { ...args[1] };
                }

                const listeners: Array<Function> = ensureArray(
                    this.listeners[eventName as keyof typeof this.listeners],
                );
                listeners.forEach((listener) => {
                    listener(...args);
                });
            });
        });

        this.socket.on('startup', (data) => {
            const {
                loadedControllers = [],
                baudrates = [],
                ports = [],
                activeConnection = null,
            } = { ...data };

            this.loadedControllers = ensureArray(loadedControllers);

            // User-defined baud rates and ports
            this.baudrates = ensureArray(baudrates);
            this.ports = ensureArray(ports);

            if (next) {
                next();

                // The callback can only be called once
                next = null;
            }

            // don't want to update store if it is electron
            if (!isElectron()) {
                // A remote/browser client only ever talks to one controller at a
                // time. If the desktop is already connected, join that session
                // automatically instead of making the user click Connect — this
                // takes priority over any locally-saved autoReconnect port.
                if (activeConnection && activeConnection.port) {
                    this.addClient(activeConnection.port);
                }
            }
        });
    }

    // Disconnect from the server.
    disconnect(): void {
        this.socket && this.socket.disconnect();
        // this.socket && this.socket.destroy();
        this.socket = null;
    }

    // Reconnect handler
    reconnect(): void {
        this.connect(this.host, this.options, this.next);
        this.socket.emit('reconnect', this.port);
    }

    // Adds the `listener` function to the end of the listeners array for the event named `eventName`.
    // @param {string} eventName The name of the event.
    // @param {function} listener The listener function.
    addListener(eventName: string, listener: Function): boolean {
        const listeners =
            this.listeners[eventName as keyof typeof this.listeners];
        if (!listeners || typeof listener !== 'function') {
            return false;
        }
        listeners.push(listener);
        return true;
    }

    // Removes the specified `listener` from the listener array for the event named `eventName`.
    // @param {string} eventName The name of the event.
    // @param {function} listener The listener function.
    removeListener(eventName: string, listener?: Function): boolean {
        const listeners =
            this.listeners[eventName as keyof typeof this.listeners];
        if (!listeners) {
            return false;
        }

        if (typeof listener !== 'function') {
            listeners.length = 0;
            return true;
        }

        const index = listeners.indexOf(listener);
        if (index < 0) {
            return false;
        }

        listeners.splice(index, 1);
        return true;
    }

    // Opens a connection to the given serial port.
    // @param {string} port The path of the serial port you want to open. For example, `dev/tty.XXX` on Mac and Linux, or `COM1` on Windows.
    // @param {object} [options] The options object.
    // @param {string} [options.controllerType] One of: 'Grbl', 'Smoothe', 'TinyG'. Defaults to 'Grbl'.
    // @param {number} [options.baudrate] Defaults to 115200.
    // @param {function} [callback] Called after a connection is opened.
    openPort(port: string, options: object, callback: Function): void {
        // if (typeof options !== 'object') {
        //     options = {};
        //     callback = options;
        // }
        if (typeof callback !== 'function') {
            callback = noop;
        }
        this.socket && this.socket.emit('open', port, options, callback);
    }

    // Closes an open connection.
    // @param {string} port The path of the serial port you want to close. For example, `dev/tty.XXX` on Mac and Linux, or `COM1` on Windows.
    // @param {function} [callback] Called once a connection is closed.
    closePort(port: string, callback: Function): void {
        if (typeof callback !== 'function') {
            callback = noop;
        }
        this.socket && this.socket.emit('close', port, callback);
    }

    //Sends an event to start flashing
    //@param {string} flashPort The port to be flashed
    //@param {string} imageType The type of image to be flashed to the port
    flashFirmware(
        flashPort: string,
        imageType: string,
        isHal: boolean,
        hex: string | ArrayBuffer,
        firmwareType: string = 'hex',
    ): void {
        //TODO: not sure what type imageType is
        this.socket &&
            this.socket.emit(
                'flash:start',
                flashPort,
                imageType,
                isHal,
                hex,
                firmwareType,
            );
    }

    // Retrieves a list of available serial ports with metadata.
    // @param {function} [callback] Called once completed.
    listPorts(callback?: Function): void {
        this.socket && this.socket.emit('list', callback);
    }

    private pendingClientPort: string | null = null;

    // Joins this window to an already-open port. Called before connect() has
    // created the socket, the join is held and sent once it exists rather
    // than dropped - otherwise the window never receives the port's output.
    // @param {string} port The path of the serial port. For example, `dev/tty.XXX` on Mac and Linux, or `COM1` on Windows.
    addClient(port: string): void {
        if (!this.socket) {
            this.pendingClientPort = port;
            return;
        }
        this.socket.emit('addclient', port);
    }

    //Send an event to get list of available IP addresses in the computer
    // @param {function} [callback] Called once completed.
    listAllIps(callback: Function = null): void {
        this.socket && this.socket.emit('listAllIps', callback);
    }

    networkScan(port: string, target: string): void {
        this.socket && this.socket.emit('networkScan', port, target);
    }

    // Executes a command on the server.
    // @param {string} cmd The command string
    // @example Example Usage
    // - Load G-code
    //   controller.command('gcode:load', name, gcode, context /* optional */, callback)
    // - Unload G-code
    //   controller.command('gcode:unload')
    // - Start sending G-code
    //   controller.command('gcode:start')
    // - Stop sending G-code
    //   controller.command('gcode:stop', { force: true })
    // - Pause
    //   controller.command('gcode:pause')
    // - Resume
    //   controller.command('gcode:resume')
    // - Feeder
    //   controller.command('feeder:feed')
    //   controller.command('feeder:start')
    //   controller.command('feeder:stop')
    //   controller.command('feeder:clear')
    // - Feed Hold
    //   controller.command('feedhold')
    // - Cycle Start
    //   controller.command('cyclestart')
    // - Status Report
    //   controller.command('statusreport')
    // - Homing
    //   controller.command('homing')
    // - Sleep
    //   controller.command('sleep')
    // - Unlock
    //   controller.command('unlock')
    // - Reset
    //   controller.command('reset')
    // - Check for State Update
    //   controller.command('checkStateUpdate')
    // - Feed Override
    //   controller.command('feedOverride')
    // - Spindle Override
    //   controller.command('spindleOverride')
    // - Rapid Override
    //   controller.command('rapidOverride')
    // - Energize Motors
    //   controller.command('energizeMotors:on')
    //   controller.command('energizeMotors:off')
    // - G-code
    //   controller.command('gcode', 'G0X0Y0', context /* optional */)
    // - Load a macro
    //   controller.command('macro:load', '<macro-id>', context /* optional */, callback)
    // - Run a macro
    //   controller.command('macro:run', '<macro-id>', context /* optional */, callback)
    // - Load file from a watch directory
    //   controller.command('watchdir:load', '/path/to/file', callback)
    command(cmd: string, ...args: Array<any>): void {
        const { port } = this;

        // NOTE: the trailing callback is deliberately left in `args` — server-side
        // handlers (e.g. 'gcode:load') destructure positionally and already expect
        // it there. We only peek at it so a caller isn't left hanging forever when
        // there is nothing to send the command to.
        const callback =
            typeof args[args.length - 1] === 'function'
                ? (args[args.length - 1] as (err: Error | null) => void)
                : null;

        if (!port || !this.socket) {
            callback?.(new Error('No serial port is open'));
            return;
        }

        const socketArgs = [port, cmd, ...args];
        this.socket.emit.apply(this.socket, ['command', ...socketArgs]);
    }

    // --- Plugin parsers -------------------------------------------------------
    // Matching happens server-side against every raw firmware line, so only the
    // matches cross the socket and the console keeps its curated feed.

    /**
     * Sends a command on behalf of a plugin.
     *
     * Separate from `command()` above because the plugin path needs a promise,
     * and `command()` settles by passing a callback through the controller's
     * args — where positional handlers mistake it for `context`. Here the ack
     * is its own socket.io parameter and never joins the args.
     *
     * Resolves on delivery, not completion.
     */
    pluginCommand(
        cmd: string,
        args: Array<unknown> = [],
    ): Promise<{ ok: boolean }> {
        return this.pluginRequest('plugin:command', [cmd, args]);
    }

    /**
     * Registers runtime (iframe-scoped) parsers. Manifest-declared parsers do
     * not come through here — the server reads those from the plugin registry.
     */
    registerPluginParsers(
        ownerId: string,
        pluginId: string,
        specs: Array<unknown>,
    ): Promise<{ registered: string[]; errors: Array<unknown> }> {
        return this.pluginRequest('plugin:parser:register', [
            ownerId,
            pluginId,
            specs,
        ]);
    }

    unregisterPluginParsers(
        ownerId: string,
        parserId?: string,
    ): Promise<{ ok: boolean }> {
        return this.pluginRequest('plugin:parser:unregister', [
            ownerId,
            parserId,
        ]);
    }

    pluginQuery(cmd: string, opts: object = {}): Promise<unknown> {
        return this.pluginRequest('plugin:query', [cmd, opts]);
    }

    /**
     * Shared socket round-trip for the plugin parser events. All three server
     * handlers ack on every path, so unlike `command` these always settle.
     */
    private pluginRequest<T>(event: string, args: Array<unknown>): Promise<T> {
        const { port } = this;
        if (!port || !this.socket) {
            return Promise.reject(new Error('No serial port is open'));
        }

        return new Promise<T>((resolve, reject) => {
            this.socket.emit(event, port, ...args, (response: any) => {
                if (!response || response.ok === false) {
                    const error = new Error(
                        response?.error || `${event} failed`,
                    ) as Error & { code?: string };
                    error.code = response?.code;
                    reject(error);
                    return;
                }
                resolve(
                    response.result !== undefined ? response.result : response,
                );
            });
        });
    }

    // Writes data to the serial port.
    // @param {string} data The data to write.
    // @param {object} [context] The associated context information.
    write(data: string, context?: object): void {
        const { port } = this;
        if (!port) {
            return;
        }
        this.socket && this.socket.emit('write', port, data, context);
    }

    // Writes data and a newline character to the serial port.
    // @param {string} data The data to write.
    // @param {object} [context] The associated context information.
    writeln(data: string, context?: object): void {
        const { port } = this;
        if (!port) {
            return;
        }
        this.socket && this.socket.emit('writeln', port, data, context);
    }

    /**
     * Health check function run every 3 minutes
     */
    healthCheck(): void {
        this.socket && this.socket.emit('hPing');
    }

    unloadFile(): void {
        this.socket && this.socket.emit('file:unload');
    }
}

const controllerInstance = new Controller(io);

export const addControllerEvents = (controllerEvents: {
    [key: string]: Function;
}) => {
    Object.keys(controllerEvents).forEach((eventName) => {
        const callback = controllerEvents[eventName];
        controllerInstance.addListener(eventName, callback);
    });
};

export const removeControllerEvents = (controllerEvents: {
    [key: string]: Function;
}) => {
    Object.keys(controllerEvents).forEach((eventName) => {
        const callback = controllerEvents[eventName];
        controllerInstance.removeListener(eventName, callback);
    });
};

export default controllerInstance;
