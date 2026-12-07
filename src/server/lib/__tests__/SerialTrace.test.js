// See the note in GrblHalAxsProbe.test.js for why this uses require().
const fs = require('fs');
const os = require('os');
const path = require('path');

const loadTrace = () => {
    let mod;
    jest.isolateModules(() => {
        mod = require('../serialTrace');
    });
    return mod;
};

describe('serialTrace', () => {
    let dir;
    const savedEnv = { ...process.env };

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsender-trace-'));
        process.env.GSENDER_SERIAL_TRACE_DIR = dir;
        delete process.env.GSENDER_SERIAL_TRACE;
    });

    afterEach(() => {
        process.env = { ...savedEnv };
        fs.rmSync(dir, { recursive: true, force: true });
    });

    const traceFile = () => path.join(dir, 'serial-trace.log');

    it('escapes control and realtime bytes', () => {
        const { escapeBytes } = loadTrace();
        expect(escapeBytes(Buffer.from([0x87]))).toBe('<87>');
        expect(escapeBytes('$I\n')).toBe('$I\\n');
        expect(escapeBytes('?')).toBe('?');
        expect(escapeBytes(Buffer.from([0x18, 0x0d]))).toBe('<18>\\r');
    });

    it('is off by default and writes nothing', () => {
        const { trace, isTraceEnabled } = loadTrace();
        expect(isTraceEnabled()).toBe(false);
        trace('>', 'COM1', '$I\n');
        expect(fs.existsSync(traceFile())).toBe(false);
    });

    it('writes synchronously when enabled via env', () => {
        process.env.GSENDER_SERIAL_TRACE = '1';
        const { trace, traceEvent } = loadTrace();
        trace('>', 'COM1', Buffer.from([0x87]));
        trace('<', 'COM1', 'ok');
        traceEvent('COM1', 'open ok');

        const lines = fs.readFileSync(traceFile(), 'utf8').trim().split('\n');
        expect(lines[0]).toMatch(/==== session start .* pid=\d+/);
        expect(lines[1]).toMatch(/> \[COM1\] <87>$/);
        expect(lines[2]).toMatch(/< \[COM1\] ok$/);
        expect(lines[3]).toMatch(/# \[COM1\] open ok$/);
    });

    it('can be enabled with a marker file in the log directory', () => {
        fs.writeFileSync(path.join(dir, 'serial-trace.enabled'), '');
        const { isTraceEnabled } = loadTrace();
        expect(isTraceEnabled()).toBe(true);
    });
});
