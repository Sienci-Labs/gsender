// See the note in GrblHalAxsProbe.test.js for why this uses require().
process.env.GSENDER_LOG_LEVEL = process.env.GSENDER_LOG_LEVEL || 'error';

const events = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');

// open() reloads manifest plugin parsers; the real registry reads plugin
// config from disk, which isn't available here.
jest.mock('../../../services/pluginregistry', () => ({
    __esModule: true,
    default: { getPluginParserSpecs: () => [] },
}));

const GrblHalController = require('../GrblHalController').default;
const GrblController = require('../../Grbl/GrblController').default;
const GrblHalDescriptionCache = require('../GrblHalDescriptionCache').default;

// Firmware detection now happens in Connection (0x87 probe), and the
// controllers start their startup sequence from open() with the lines detection
// already read - instead of waiting for a [VER:] / banner of their own.

const HAL_IDLE = '<Idle|MPos:0.000,0.000,0.000|FS:0,0|FW:grblHAL>';
const HAL_HOLD = '<Hold:0|MPos:0.000,0.000,0.000|FS:0,0|FW:grblHAL>';
const HAL_ALARM_HARD_LIMIT = '<Alarm:1|MPos:0.000,0.000,0.000|FS:0,0|FW:grblHAL>';
const HAL_ALARM_HOMING = '<Alarm:9|MPos:0.000,0.000,0.000|FS:0,0|FW:grblHAL>';
const GRBL_IDLE = '<Idle|MPos:0.000,0.000,0.000|FS:0,0>';
const GRBL_HOLD = '<Hold:0|MPos:0.000,0.000,0.000|FS:0,0>';

const INFO_REPLY = [
    '[VER:1.1f.20260525:]',
    '[OPT:VNMHSL2,128,1024,4,32]',
    '[AXS:4:XYZA]',
    '[FIRMWARE:grblHAL]',
];

// Answers line commands through the controller's own runner. `hang` lists
// commands that never get an ok (to hold the startup sequence open).
class FakeConnection extends events.EventEmitter {
    constructor({ hang = [] } = {}) {
        super();
        this.writes = [];
        this.hang = hang;
        this.controller = null;
    }

    setWriteFilter() {}

    record(data) {
        this.writes.push(Buffer.isBuffer(data) ? `<0x${data.toString('hex')}>` : String(data));
    }

    write(data) {
        this.record(data);
        if (Buffer.isBuffer(data)) {
            return;
        }
        String(data).split('\n').map((c) => c.trim()).filter(Boolean).forEach((cmd) => {
            setTimeout(() => this.reply(cmd), 0);
        });
    }

    writeImmediate(data) {
        this.record(data);
    }

    reply(cmd) {
        const runner = this.controller && this.controller.runner;
        if (!runner || this.hang.includes(cmd)) {
            return;
        }
        const lines = { $I: INFO_REPLY, $$: ['$0=10', '$1=25'] }[cmd] || [];
        lines.forEach((line) => runner.parse(line));
        runner.parse('ok');
    }

    isOpen() {
        return true;
    }

    isClose() {
        return false;
    }
}

const commands = (conn) =>
    conn.writes.flatMap((w) => w.split('\n')).map((c) => c.trim()).filter(Boolean);

const flush = async (ms = 0) => {
    // let setTimeout(0) replies and the awaiting startup sequence interleave
    for (let i = 0; i < 20; i++) {
        jest.advanceTimersByTime(ms / 20);
        // eslint-disable-next-line no-await-in-loop
        await Promise.resolve();
    }
};

describe('GrblHalController connect-time init', () => {
    let dir;
    let made = [];

    beforeEach(() => {
        jest.useFakeTimers();
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsender-connect-'));
    });

    afterEach(() => {
        made.forEach((c) => c.destroy());
        made = [];
        jest.clearAllTimers();
        jest.useRealTimers();
        fs.rmSync(dir, { recursive: true, force: true });
    });

    const open = (lines, connOpts) => {
        const conn = new FakeConnection(connOpts);
        const controller = new GrblHalController(
            { event: { on() {}, trigger() {} } },
            conn,
            { port: '/dev/fake', baudrate: 115200 },
        );
        conn.controller = controller;
        controller.emit = () => {};
        controller.descriptionCache = new GrblHalDescriptionCache(path.join(dir, 'c.json'));
        controller.descriptionCommandTimeout = 50;
        made.push(controller);
        controller.open('/dev/fake', 115200, false, () => {}, { lines, lastStatus: lines[lines.length - 1] });
        return { controller, conn };
    };

    it('starts the startup sequence from open() with a single $I, using the replayed status', async () => {
        const { controller, conn } = open([HAL_IDLE]);
        await flush(200);

        const sent = commands(conn);
        expect(sent[0]).toBe('$I');
        expect(sent).toContain('$$');
        expect(sent.filter((c) => c === '$I')).toHaveLength(1);
        // status already known from detection: no extra 0x87
        expect(conn.writes).not.toContain('<0x87>');
        expect(controller.runner.settings.version.semver).toBe(20260525);
        expect(controller.runner.state.status.activeState).toBe('Idle');
    });

    it('defers the startup sequence while in Hold, then runs it once Idle', async () => {
        const { controller, conn } = open([HAL_HOLD]);
        await flush(200);
        expect(commands(conn).filter((c) => c.startsWith('$'))).toEqual([]);
        expect(controller.initPending).toBe(true);

        controller.runner.parse(HAL_IDLE);
        await flush(200);
        expect(commands(conn)).toContain('$$');
        expect(controller.initPending).toBe(false);
    });

    it('defers in a locking alarm but not in a homing alarm', async () => {
        const locked = open([HAL_ALARM_HARD_LIMIT]);
        const homing = open([HAL_ALARM_HOMING]);
        await flush(200);

        expect(commands(locked.conn)).not.toContain('$$');
        expect(commands(homing.conn)).toContain('$$');
    });

    it('asks for a complete report when detection saw no status (banner only)', async () => {
        const { controller, conn } = open(["GrblHAL 1.1f ['$' or '$HELP' for help]"]);
        await flush(50);

        expect(conn.writes).toContain('<0x87>');
        expect(controller.initPending).toBe(true);
    });

    it('does not poll $G while the startup sequence is waiting for replies', async () => {
        const { controller, conn } = open([HAL_IDLE], { hang: ['$$'] });
        await flush(100);
        expect(controller.startupSequencePromise).not.toBeNull();

        for (let i = 0; i < 12; i++) {
            controller.runner.parse(HAL_IDLE);
            // eslint-disable-next-line no-await-in-loop
            await flush(250);
        }
        expect(commands(conn)).not.toContain('$G');
    });

    it('treats [VER:] as version info, not a reset', async () => {
        const { controller } = open([HAL_IDLE]);
        await flush(200);
        const stop = jest.spyOn(controller.workflow, 'stop');
        controller.runner.parse('[VER:1.1f.20260525:]');

        expect(stop).not.toHaveBeenCalled();
    });
});

describe('GrblController connect-time init', () => {
    let made = [];

    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        made.forEach((c) => c.destroy());
        made = [];
        jest.clearAllTimers();
        jest.useRealTimers();
    });

    const open = (lines) => {
        const conn = new FakeConnection();
        const controller = new GrblController(
            { event: { on() {}, trigger() {} } },
            conn,
            { port: '/dev/fake', baudrate: 115200 },
        );
        controller.emit = () => {};
        made.push(controller);
        controller.open('/dev/fake', 115200, false, () => {}, { lines });
        return { controller, conn };
    };

    it('sends $$ once from open(), and never a soft reset', async () => {
        const { controller, conn } = open([GRBL_IDLE]);
        await flush(1000);
        controller.runner.parse(GRBL_IDLE);
        controller.runner.parse(GRBL_IDLE);
        await flush(1000);

        const sent = commands(conn);
        expect(sent.filter((c) => c === '$$')).toHaveLength(1);
        expect(conn.writes.join('')).not.toContain('\x18');
    });

    it('waits for Idle before sending $$ when connected in Hold', async () => {
        const { controller, conn } = open([GRBL_HOLD]);
        await flush(500);
        expect(commands(conn)).not.toContain('$$');

        controller.runner.parse(GRBL_IDLE);
        await flush(100);
        expect(commands(conn)).toContain('$$');
    });

    it('takes the version from a replayed banner', async () => {
        const { controller } = open(["Grbl 1.1h ['$' for help]", GRBL_IDLE]);
        await flush(100);

        expect(controller.runner.settings.version).toBe('1.1h');
    });

    it('reports open/closed from the connection, not a function reference', () => {
        const { controller, conn } = open([GRBL_IDLE]);
        conn.isOpen = () => false;

        expect(controller.isOpen()).toBe(false);
        expect(controller.isClose()).toBe(true);
    });
});
