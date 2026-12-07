/*
 * Wire-level serial trace for diagnosing connection/firmware problems.
 *
 * Off by default. Enable with either:
 *   - env GSENDER_SERIAL_TRACE=1
 *   - an empty file named "serial-trace.enabled" in the logs directory
 *     (<userData>/logs, next to server.log) - handy for installed builds.
 * Output: <logs dir>/serial-trace.log (override the dir with GSENDER_SERIAL_TRACE_DIR).
 *
 * Writes are synchronous on purpose: the failure being chased involves the
 * process exiting abruptly, and buffered async writes would lose exactly the
 * last lines we need.
 */
import fs from 'fs';
import path from 'path';

const TRACE_FILENAME = 'serial-trace.log';
const ENABLE_MARKER = 'serial-trace.enabled';
const MAX_SIZE = 10 * 1024 * 1024;

const resolveLogDirectory = () => {
    if (process.env.GSENDER_SERIAL_TRACE_DIR) {
        return process.env.GSENDER_SERIAL_TRACE_DIR;
    }
    try {
        const { app } = require('electron');
        if (app) {
            return path.join(app.getPath('userData'), 'logs');
        }
    } catch (err) {
        // Running outside of Electron
    }
    return process.cwd();
};

// port -> true while open, so the exit hook can report ports the OS tore down
const openPortRegistry = {};
export const markPortOpen = (port, isOpen) => {
    openPortRegistry[port] = isOpen;
};

let fd = null;
let enabled = null;
let t0 = 0;

const now = () => {
    const [s, ns] = process.hrtime();
    return s * 1000 + ns / 1e6;
};

const init = () => {
    if (enabled !== null) {
        return enabled;
    }
    enabled = false;
    try {
        const dir = resolveLogDirectory();
        const envOn = /^(1|true|yes|on)$/i.test(process.env.GSENDER_SERIAL_TRACE || '');
        const markerOn = fs.existsSync(path.join(dir, ENABLE_MARKER));
        if (!envOn && !markerOn) {
            return enabled;
        }
        fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, TRACE_FILENAME);
        // Simple single-generation rotation
        try {
            if (fs.statSync(file).size > MAX_SIZE) {
                fs.renameSync(file, `${file}.old`);
            }
        } catch (err) {
            // file doesn't exist yet
        }
        fd = fs.openSync(file, 'a');
        t0 = now();
        enabled = true;
        let version = 'unknown';
        try {
            version = require('../../package.json').version;
        } catch (err) {
            // ignore
        }
        writeLine(`==== session start ${new Date().toISOString()} pid=${process.pid} gSender=${version} ====`);
        // 'exit' handlers may only do synchronous work - which is all we do.
        process.on('exit', (code) => {
            const openPorts = Object.keys(openPortRegistry).filter((p) => openPortRegistry[p]);
            writeLine(`${(now() - t0).toFixed(1).padStart(10)} # process exit code=${code} portsStillOpen=[${openPorts.join(',')}]`);
        });
    } catch (err) {
        enabled = false;
        fd = null;
    }
    return enabled;
};

const writeLine = (line) => {
    if (fd === null) {
        return;
    }
    try {
        fs.writeSync(fd, line + '\n');
    } catch (err) {
        // never let tracing break the connection
    }
};

// Render bytes readably: printable ASCII as-is, everything else as <XX>.
export const escapeBytes = (data) => {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data));
    let out = '';
    for (const b of buf) {
        if (b === 0x0a) {
            out += '\\n';
        } else if (b === 0x0d) {
            out += '\\r';
        } else if (b < 0x20 || b >= 0x7f) {
            out += `<${b.toString(16).toUpperCase().padStart(2, '0')}>`;
        } else {
            out += String.fromCharCode(b);
        }
    }
    return out;
};

export const isTraceEnabled = () => init();

// dir: '>' sent, '<' received, '#' event
export const trace = (dir, port, payload) => {
    if (!init()) {
        return;
    }
    const t = (now() - t0).toFixed(1).padStart(10);
    const text = dir === '#' ? String(payload) : escapeBytes(payload);
    writeLine(`${t} ${dir} [${port}] ${text}`);
};

export const traceEvent = (port, message) => trace('#', port, message);
