// See the note in GrblHalAxsProbe.test.js for why this uses require().
process.env.GSENDER_LOG_LEVEL = process.env.GSENDER_LOG_LEVEL || 'error';

const events = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');

const GrblHalController = require('../GrblHalController').default;
const GrblHalDescriptionCache = require('../GrblHalDescriptionCache').default;
const { buildCacheKey, isIdentityLine } = require('../GrblHalDescriptionCache');

// Regression cover for the SLB Ext lockup: the firmware drops TX output and
// then wedges after ~30 $ES/$ESH dumps, and gSender sent two per connect.
// Descriptions are now fetched once per firmware identity and cached.

const IDENTITY = [
    '[VER:1.1f.20260525:wubalubadubdub]',
    '[OPT:VNMHSL2,128,1024,4,32]',
    '[FIRMWARE:grblHAL]',
    '[BOARD:SuperLongBoard Ext]',
    '[PLUGIN:SDCARD v1.27]',
    '[PLUGIN:Macros v0.21]',
];

describe('buildCacheKey', () => {
    it('is stable regardless of line and id order', () => {
        const a = buildCacheKey(IDENTITY, ['1', '0', '10']);
        const b = buildCacheKey([...IDENTITY].reverse(), ['10', '1', '0']);
        expect(a).toBe(b);
        expect(a).toMatch(/^[0-9a-f]{40}$/);
    });

    it('changes when a plugin or the setting set changes', () => {
        const base = buildCacheKey(IDENTITY, ['0', '1']);
        expect(buildCacheKey([...IDENTITY, '[PLUGIN:MODBUS v0.23]'], ['0', '1'])).not.toBe(base);
        expect(buildCacheKey(IDENTITY, ['0', '1', '395'])).not.toBe(base);
    });

    it('returns null without identity or settings', () => {
        expect(buildCacheKey([], ['0'])).toBeNull();
        expect(buildCacheKey(IDENTITY, [])).toBeNull();
    });

    it('recognises identity lines', () => {
        expect(isIdentityLine('[PLUGIN:SDCARD v1.27]')).toBe(true);
        expect(isIdentityLine('[DRIVER VERSION:260410]')).toBe(true);
        expect(isIdentityLine('[AXS:4:XYZA]')).toBe(false);
        expect(isIdentityLine('<Idle|MPos:0,0,0>')).toBe(false);
    });
});

describe('GrblHalDescriptionCache', () => {
    let dir;
    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsender-desc-'));
    });
    afterEach(() => {
        fs.rmSync(dir, { recursive: true, force: true });
    });

    it('round-trips an entry and ignores empty descriptions', () => {
        const cache = new GrblHalDescriptionCache(path.join(dir, 'c.json'));
        cache.set('k1', { descriptions: { 0: { description: 'Step pulse' } }, groups: {}, alarms: {}, errors: {} });
        expect(cache.get('k1').descriptions[0].description).toBe('Step pulse');
        cache.set('k2', { descriptions: {}, groups: {}, alarms: {}, errors: {} });
        expect(cache.get('k2')).toBeNull();
        expect(cache.get(null)).toBeNull();
    });

    it('keeps only the most recent entries', () => {
        const cache = new GrblHalDescriptionCache(path.join(dir, 'c.json'));
        const now = jest.spyOn(Date, 'now');
        for (let i = 0; i < 10; i++) {
            now.mockReturnValue(1000 + i);
            cache.set(`k${i}`, { descriptions: { 0: {} }, groups: {}, alarms: {}, errors: {} });
        }
        now.mockRestore();
        expect(cache.get('k0')).toBeNull();
        expect(cache.get('k1')).toBeNull();
        expect(cache.get('k9')).not.toBeNull();
        expect(Object.keys(cache.readAll().entries)).toHaveLength(8);
    });
});

// --- controller startup sequence -------------------------------------------

class FakeBoard extends events.EventEmitter {
    constructor({ dropOkFor = [] } = {}) {
        super();
        this.writes = [];
        this.dropOkFor = dropOkFor;
        this.controller = null;
    }

    setWriteFilter() {}

    write(data) {
        const text = Buffer.isBuffer(data) ? '<binary>' : String(data);
        this.writes.push(text);
        text.split('\n').filter(Boolean).forEach((cmd) => {
            setTimeout(() => this.reply(cmd), 0);
        });
    }

    writeImmediate(data) {
        this.writes.push(Buffer.isBuffer(data) ? '<binary>' : String(data));
    }

    reply(cmd) {
        const runner = this.controller && this.controller.runner;
        if (!runner) {
            return;
        }
        const lines = {
            $$: ['$0=10', '$1=25'],
            $ES: ['[SETTING:0|1|Step pulse time|microseconds|6|#0.0|2.0||0|0]'],
            // Real SLB Ext $ESH shape: header, then id/name/units/type/format/description/min/max
            $ESH: [
                '$-Code\tSetting\tUnits\tDatatype\tData format\tSetting Description\tMin\tMax',
                '0\tStep pulse time\tmicroseconds\tfloat\t#0.0\tSets time length per step.\t\t',
            ],
        }[cmd] || [];
        lines.forEach((line) => runner.parse(line));
        if (!this.dropOkFor.includes(cmd)) {
            runner.parse('ok');
        }
    }

    isOpen() {
        return true;
    }

    isClose() {
        return false;
    }
}

const sentCommands = (board) =>
    board.writes.flatMap((w) => w.split('\n')).map((c) => c.trim()).filter(Boolean);

const makeController = (cacheFile, boardOptions) => {
    const board = new FakeBoard(boardOptions);
    const controller = new GrblHalController(
        { event: { on() {}, trigger() {} } },
        board,
        { port: '/dev/fake', baudrate: 115200 }
    );
    board.controller = controller;
    controller.emit = () => {};
    controller.descriptionCache = new GrblHalDescriptionCache(cacheFile);
    controller.descriptionCommandTimeout = 100;
    // The $I reply the controller would have seen on connect. Mark initialized
    // first so the [VER:] line doesn't auto-start a second startup sequence.
    controller.initialized = true;
    IDENTITY.forEach((line) => controller.runner.parse(line));
    return { controller, board };
};

describe('GrblHalController.initController description caching', () => {
    let dir;
    let cacheFile;
    const controllers = [];

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsender-init-'));
        cacheFile = path.join(dir, 'cache.json');
    });
    afterEach(() => {
        controllers.splice(0).forEach((c) => c.destroy());
        fs.rmSync(dir, { recursive: true, force: true });
    });

    const make = (opts) => {
        const made = makeController(cacheFile, opts);
        controllers.push(made.controller);
        return made;
    };

    it('fetches and caches descriptions on first connect, then skips $ES/$ESH', async () => {
        const first = make();
        await first.controller.initController(20260525);

        const firstSent = sentCommands(first.board);
        expect(firstSent).toEqual(expect.arrayContaining(['$$', '$ES', '$ESH', '$EG', '$EA', '$EE', '$#', '$spindlesh']));
        expect(fs.existsSync(cacheFile)).toBe(true);

        const second = make();
        await second.controller.initController(20260525);

        const secondSent = sentCommands(second.board);
        ['$ES', '$ESH', '$EG', '$EA', '$EE'].forEach((cmd) => expect(secondSent).not.toContain(cmd));
        expect(secondSent).toEqual(expect.arrayContaining(['$$', '$#', '$spindlesh']));
        expect(second.controller.runner.settings.descriptions[0]).toMatchObject({
            description: 'Step pulse time',
            details: 'Sets time length per step.',
        });
    });

    it('does not cache a dump whose terminating ok was lost', async () => {
        const { controller, board } = make({ dropOkFor: ['$ESH'] });
        await controller.initController(20260525);

        expect(sentCommands(board)).toEqual(expect.arrayContaining(['$ES', '$ESH', '$EE']));
        expect(fs.existsSync(cacheFile)).toBe(false);
    });

    it('runs only one startup sequence when initController overlaps', async () => {
        const { controller, board } = make({ dropOkFor: ['$ESH'] });
        // e.g. a second client's open() refresh while the first connect is still starting
        await Promise.all([controller.initController(20260525), controller.initController(20260525)]);

        const sent = sentCommands(board);
        expect(sent.filter((c) => c === '$$')).toHaveLength(1);
        expect(sent.filter((c) => c === '$ESH')).toHaveLength(1);
        // The other run's oks must not complete the dropped $ESH
        expect(fs.existsSync(cacheFile)).toBe(false);
    });

    it('refetches when the setting set changes', async () => {
        const first = make();
        await first.controller.initController(20260525);

        const second = make();
        second.board.reply = function (cmd) {
            if (cmd === '$$') {
                this.controller.runner.parse('$395=1'); // e.g. a VFD spindle enabled
            }
            FakeBoard.prototype.reply.call(this, cmd);
        };
        await second.controller.initController(20260525);
        expect(sentCommands(second.board)).toContain('$ESH');
    });
});
