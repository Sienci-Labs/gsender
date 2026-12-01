import { EventEmitter } from 'events';
import SerialConnection from './SerialConnection';
import FirmwareDetector, { METHOD_FALLBACK } from './FirmwareDetector';
import {
    GRBLHAL,
    GRBLHAL_REALTIME_COMMANDS,
} from '../controllers/Grblhal/constants';
import { GRBL, GRBL_REALTIME_COMMANDS } from '../controllers/Grbl/constants';
import logger from './logger';
import { noop, includes } from 'lodash';
import { WRITE_SOURCE_CLIENT } from '../controllers/constants';

const log = logger('connection');

class Connection extends EventEmitter {
    sockets = {};

    controller = null;

    controllerType = null;

    options = {};

    connection = null;

    engine = null;

    // FirmwareDetector while identification is running
    detector = null;

    // Result of the last identification: { type, method, verified, lines, lastStatus }
    detection = null;

    // A controller created from the fallback firmware is swapped at most once
    // if the board later proves to be the other firmware.
    reclassified = false;

    connectionEventListener = {
        data: (data) => {
            this.emit('data', data);
            log.silly(`< ${data}`);
            if (this.controllerType === null) {
                if (this.detector) {
                    this.detector.onLine(data);
                }
                return;
            }
            this.checkFallbackContradiction(data);
        },
        close: (err) => {
            this.emit('close', err);

            if (err) {
                log.warn(
                    `Disconnected from serial port "${this.options.port}":`,
                    err,
                );
            }

            this.close(err);
        },
        error: (err) => {
            log.error(`Connection error: ${err}`);
            this.emit('error', err);
            if (this.controllerType === null) {
                if (err) {
                    log.error(
                        `Unexpected error while reading/writing serial port "${this.options.port}":`,
                        err,
                    );
                }
            }
        },
    };

    constructor(engine, port, options, callback) {
        super();
        const { baudrate, rtscts, network, defaultFirmware, ethernetPort } = { ...options };
        this.options = {
            ...this.options,
            port: port,
            baudrate: baudrate,
            rtscts: !!rtscts,
            defaultFirmware,
            ethernetPort,
            network,
        };
        // The opener's socket ack. One-shot: it is answered either by the
        // controller being created (firmwareFound) or by an error, and a later
        // close() must not re-answer it.
        let answered = false;
        this.callback = (...args) => {
            if (answered) {
                return;
            }
            answered = true;
            if (typeof callback === 'function') {
                callback(...args);
            }
        };
        this.engine = engine;

        this.connection = new SerialConnection({
            path: port,
            baudRate: baudrate,
            rtscts: !!rtscts,
            ethernetPort,
            network,
            writeFilter: (data) => {
                const line = data.trim();

                if (!line) {
                    return data;
                }
                return data;
            },
        });
    }

    isOpen = () => {
        return this.connection && this.connection.isOpen;
    };

    isClose() {
        return !this.isOpen();
    }

    addConnection = (socket) => {
        if (!socket) {
            log.error('The socket parameter is not specified');
            return;
        }

        log.debug(`Add socket connection: id=${socket.id}`);
        this.sockets[socket.id] = socket;
    };

    removeConnection(socket) {
        if (!socket) {
            log.error('The socket parameter is not specified');
            return;
        }

        log.debug(`Remove socket connection: id=${socket.id}`);
        this.sockets[socket.id] = undefined;
        delete this.sockets[socket.id];
    }

    open = (callback = noop) => {
        const { port, network = false } = this.options;

        // Assertion check
        if (this.isOpen()) {
            log.error(`Cannot open serial port "${port}"`);
            return;
        }

        this.connection.on('data', this.connectionEventListener.data);
        this.connection.on('close', this.connectionEventListener.close);
        this.connection.on('error', this.connectionEventListener.error);

        this.connection.open((err) => {
            if (err) {
                // Remove listeners so the async 'close' from port.destroy()
                // doesn't re-enter Connection.close() and double-fire the callback
                /*this.connection.removeListener('data', this.connectionEventListener.data);
                this.connection.removeListener('close', this.connectionEventListener.close);
                this.connection.removeListener('error', this.connectionEventListener.error);*/
                log.error(`Error opening serial port "${port}":`, err);
                this.emit('serialport:error', { err: err, port: port });
                this.emit('serialport:close', {}, 1);
                callback(err); // notify error
                return;
            }

            // Emit a change event to all connected sockets
            if (this.engine.io) {
                this.engine.io.emit('serialport:change', {
                    port: port,
                    inuse: true,
                });
            }

            log.debug(`Connected to serial port "${port}"`);
            if (!this.controllerType) {
                this.startFirmwareDetection();
            }
        });
    };

    startFirmwareDetection() {
        this.stopFirmwareDetection();
        this.detection = null;

        const detector = new FirmwareDetector({
            write: (data) => this.connection && this.connection.writeImmediate(data),
            isOpen: () => !!this.connection && this.isOpen(),
            network: this.options.network,
            defaultFirmware: this.options.defaultFirmware,
            log,
        });
        detector.on('detected', (result) => {
            this.detector = null;
            this.detection = result;
            this.controllerType = result.type;
            if (!result.verified) {
                log.warn(`No firmware identified on "${this.options.port}"; assuming ${result.type}`);
            }
            this.emit('firmwareFound', result.type, this.options, this.callback);
        });
        // Port went away mid-detection without a 'close' event; the detector
        // has stopped itself. Fail the open instead of leaving the client
        // waiting on an ack that will never come, and tear the connection
        // down so the next open starts fresh rather than joining a
        // half-open port with no controller.
        detector.on('closed', () => {
            if (this.detector !== detector) {
                return;
            }
            this.detector = null;
            const err = new Error(`Serial port "${this.options.port}" closed during firmware detection`);
            log.warn(err.message);
            this.close(err);
        });
        this.detector = detector;
        detector.start();
    }

    stopFirmwareDetection() {
        if (this.detector) {
            this.detector.destroy();
            this.detector = null;
        }
    }

    getDetection() {
        if (!this.detection) {
            return null;
        }
        const { type, method, verified } = this.detection;
        return { type, method, verified };
    }

    // The controller was chosen from the fallback setting. If the board then
    // identifies itself as the other firmware - typically because it was still
    // booting, or unplugged, during detection - swap controllers once.
    checkFallbackContradiction(data) {
        if (
            this.reclassified ||
            !this.detection ||
            this.detection.method !== METHOD_FALLBACK
        ) {
            return;
        }
        const line = ('' + data).trim();
        let actual = null;
        if (
            /^GrblHAL\s+\d/i.test(line) ||
            /^\[FIRMWARE:grblHAL\]$/i.test(line) ||
            (/^<.*>$/.test(line) && /\|FW:grblHAL\b/i.test(line))
        ) {
            actual = GRBLHAL;
        } else if (/^Grbl\s+\d+\.\d+/i.test(line)) {
            // A Grbl banner on a fallback grblHAL controller is not proof on
            // its own: grblHAL at compatibility level >= 1 prints one too. Run
            // detection again (starting from this banner) to settle it.
            actual = this.controllerType === GRBLHAL ? 'redetect' : null;
        }
        if (!actual || actual === this.controllerType) {
            return;
        }
        this.reclassify(actual, line);
    }

    // line: the line that contradicted the fallback; replayed into the new
    // detector or controller so it is not lost.
    reclassify(type, line = null) {
        if (this.reclassified) {
            return;
        }
        this.reclassified = true;
        log.warn(
            `Firmware fallback "${this.controllerType}" contradicted by the board on "${this.options.port}"; ${type === 'redetect' ? 're-detecting' : `switching to ${type}`}`,
        );
        this.emit('controllerReclassify', this.controllerType);
        this.controller = null;
        this.controllerType = null;
        if (type === 'redetect') {
            this.startFirmwareDetection();
            if (line && this.detector) {
                this.detector.onLine(line);
            }
            return;
        }
        this.detection = {
            ...this.detection,
            type,
            method: 'reclassified',
            verified: true,
            lines: line ? [line] : [],
        };
        this.controllerType = type;
        this.emit('firmwareFound', type, this.options, this.callback);
    }

    close(err) {
        const { port } = this.options;

        // Assertion check
        if (!this.connection) {
            const err = `Serial port "${port}" is not available`;
            log.error(err);
            this.callback(err);
            return;
        }

        this.emit('serialport:close', {
            port: port,
            inuse: false,
        });

        // Emit a change event to all connected sockets
        if (this.engine.io) {
            this.engine.io.emit('serialport:change', {
                port: port,
                inuse: false,
            });
        }

        // Closed before a controller existed (during firmware detection): the
        // opener has not been answered yet, and must get an error rather than
        // a success ack for a port that is already gone.
        if (!err && !this.controller) {
            err = new Error(`Serial port "${port}" closed before the controller was ready`);
        }

        if (this.isClose()) {
            this.destroy();
            this.callback(err);
            return;
        }

        this.connection.close();
        this.destroy();
        this.callback(err);
    }

    getOpenPayload() {
        return {
            port: this.options.port,
            baudrate: this.options.baudrate,
            controllerType: this.controllerType,
            inuse: true,
        };
    }

    // `announce` broadcasts serialport:open to every client. Only do that when
    // the port actually opened. A client joining an already-open port must not
    // re-announce it: every other window treats serialport:open as "port just
    // opened, discard state" and would blank its machine status.
    addController = (controller, { announce = true } = {}) => {
        this.controller = controller;

        if (announce) {
            this.emit('serialport:open', this.getOpenPayload());
        }
    };

    write(data, context = { source: WRITE_SOURCE_CLIENT }) {
        // Assertion check
        if (this.isClose()) {
            log.error(`Serial port "${this.options.port}" is not accessible`);
            return;
        }
        if (!context) {
            context = { source: WRITE_SOURCE_CLIENT };
        }
        this.connection.write(data, context);
        log.silly(`> ${data}`);
    }

    writeln(data, context = {}) {
        if (
            includes(GRBLHAL_REALTIME_COMMANDS, data) ||
            includes(GRBL_REALTIME_COMMANDS, data)
        ) {
            this.write(data, context);
        } else {
            this.write(data + '\n', context);
        }
    }

    writeImmediate(data) {
        this.connection.writeImmediate(data);
    }

    getSockets() {
        return this.sockets;
    }

    restoreListeners() {
        this.connection.addPortListeners();
    }

    setWriteFilter(writeFilter) {
        this.connection.setWriteFilter(writeFilter);
    }

    getConnectionObject() {
        return this.connection.port;
    }

    emitToSockets(eventName, ...args) {
        Object.keys(this.sockets).forEach((id) => {
            const socket = this.sockets[id];
            socket.emit(eventName, ...args);
        });
    }

    updateOptions(options) {
        this.options = {
            ...this.options,
            ...options,
        };
    }

    refresh() {
        log.debug('connection refresh');
        this.emit('firmwareFound',
            this.controllerType,
            this.options,
            this.callback,
            true);
    }

    destroy() {
        this.stopFirmwareDetection();
        this.detection = null;
        this.reclassified = false;

        if (this.controller) {
            this.controller = null;
        }

        this.sockets = {};

        if (this.connection) {
            this.connection = null;
        }

        if (this.controllerType) {
            this.controllerType = null;
        }
    }

    isNetwork() {
        return this.options.network;
    }

    getFTPInfo() {
        return [this.options.port, this.options.ethernetPort];
    }
}

export default Connection;
