// See the note in GrblHalAxsProbe.test.js for why this uses require().
process.env.GSENDER_LOG_LEVEL = process.env.GSENDER_LOG_LEVEL || 'error';

const FirmwareDetector = require('../FirmwareDetector').default;
const {
    LISTEN_SERIAL,
    PROBE_INTERVAL,
    SILENT_AFTER,
    VERIFY_WINDOW,
    RESET_LISTEN,
} = require('../FirmwareDetector');
const { GRBL } = require('../../controllers/Grbl/constants');
const { GRBLHAL } = require('../../controllers/Grblhal/constants');

const REPLY_LATENCY = 15;
const IDLE = '<Idle|MPos:0.000,0.000,0.000|FS:0,0>';
const IDLE_FW = '<Idle|MPos:0.000,0.000,0.000|FS:0,0|Pn:|FW:grblHAL>';
const HAL_BANNER = "GrblHAL 1.1f ['$' or '$HELP' for help]";
const GRBL_BANNER = "Grbl 1.1h ['$' for help]";

const is87 = (data) => Buffer.isBuffer(data) && data.length === 1 && data[0] === 0x87;

// A scripted controller. kind:
//   grblhal  answers 0x87 with |FW:grblHAL, ? without
//   compat   grblHAL at COMPATIBILITY_LEVEL >= 2: answers 0x87 and ? without |FW:
//   grbl     legacy Grbl 1.1: discards 0x87, answers ?
//   silent   answers nothing
// awakeAt: ms after open before it answers anything (bootloader / boot time)
// bannerAt: ms after open at which it prints `banner` unprompted
// resetBanner: printed REPLY_LATENCY after a 0x18 (if awake by then)
class FakeBoard {
    constructor({ kind = 'grblhal', awakeAt = 0, bannerAt = null, banner = null, resetBanner = null, wakeOnReset = false } = {}) {
        Object.assign(this, { kind, awakeAt, bannerAt, banner, resetBanner, wakeOnReset });
        this.writes = [];
        this.open = true;
        this.t0 = Date.now();
    }

    attach(detector) {
        this.detector = detector;
        if (this.bannerAt !== null) {
            setTimeout(() => this.say(this.banner), this.bannerAt);
        }
    }

    say(line) {
        if (this.open) {
            this.detector.onLine(`${line}\r`);
        }
    }

    awake() {
        return Date.now() - this.t0 >= this.awakeAt;
    }

    write(data) {
        this.writes.push(data);
        if (data === '\x18' && this.wakeOnReset) {
            this.kind = this.wakeOnReset;
            this.awakeAt = 0;
        }
        if (!this.awake() || this.kind === 'silent') {
            return;
        }
        let reply = null;
        if (is87(data)) {
            reply = { grblhal: IDLE_FW, compat: IDLE }[this.kind] || null;
        } else if (data === '?') {
            reply = IDLE;
        } else if (data === '\x18') {
            reply = this.resetBanner;
        }
        if (reply) {
            setTimeout(() => this.say(reply), REPLY_LATENCY);
        }
    }
}

const run = (boardOpts, detectorOpts = {}) => {
    const board = new FakeBoard(boardOpts);
    const detector = new FirmwareDetector({
        write: (d) => board.write(d),
        isOpen: () => board.open,
        defaultFirmware: GRBLHAL,
        ...detectorOpts,
    });
    const results = [];
    detector.on('detected', (r) => results.push(r));
    board.attach(detector);
    detector.start();
    return { board, detector, results };
};

const count = (board, pred) => board.writes.filter(pred).length;

describe('FirmwareDetector', () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });
    afterEach(() => {
        jest.clearAllTimers();
        jest.useRealTimers();
    });

    it('identifies grblHAL with no banner from the 0x87 reply, in well under a second', () => {
        const { board, results } = run({ kind: 'grblhal' });
        jest.advanceTimersByTime(1000);

        expect(results).toHaveLength(1);
        expect(results[0]).toMatchObject({ type: GRBLHAL, method: '0x87', verified: true });
        expect(results[0].elapsed).toBeLessThan(LISTEN_SERIAL + PROBE_INTERVAL);
        expect(count(board, (w) => typeof w === 'string' && w.includes('$'))).toBe(0);
    });

    it('ignores replies a previous session left buffered, and does not replay them', () => {
        const { board, results } = run({ kind: 'grblhal' });
        // flushed by the board as soon as the port reopens
        board.say('ok');
        board.say('error:8');
        board.say('ok');
        jest.advanceTimersByTime(1000);

        expect(results).toHaveLength(1);
        expect(results[0]).toMatchObject({ type: GRBLHAL, method: '0x87' });
        expect(results[0].lines).toEqual([IDLE_FW]);
    });

    it('detects a |FW:grblHAL report with leftover bytes glued in front', () => {
        const { detector, results } = run({ kind: 'silent' });
        jest.advanceTimersByTime(LISTEN_SERIAL + 1); // first 0x87 sent
        detector.onLine(`$10=511|stale partial${IDLE_FW}\r`);

        expect(results).toHaveLength(1);
        expect(results[0]).toMatchObject({ type: GRBLHAL, method: '0x87' });
        expect(results[0].lines).toEqual([IDLE_FW]);
    });

    it('identifies grblHAL from its banner without probing', () => {
        const { board, results } = run({ kind: 'grblhal', bannerAt: 100, banner: HAL_BANNER });
        jest.advanceTimersByTime(1000);

        expect(results[0]).toMatchObject({ type: GRBLHAL, method: 'banner' });
        expect(board.writes).toHaveLength(0);
        expect(results[0].lines).toEqual([HAL_BANNER]);
    });

    it('treats grblHAL at compatibility level >= 2 as Grbl', () => {
        const { results } = run({ kind: 'compat', bannerAt: 100, banner: "Grbl 1.1f ['$' for help]" });
        jest.advanceTimersByTime(2000);

        expect(results).toHaveLength(1);
        expect(results[0]).toMatchObject({ type: GRBL, verified: true });
    });

    it('treats a compat grblHAL with no banner as Grbl via the 0x87 reply', () => {
        const { results } = run({ kind: 'compat' });
        jest.advanceTimersByTime(2000);

        expect(results[0]).toMatchObject({ type: GRBL, method: '0x87-compat' });
    });

    it('identifies an already-booted Grbl (no banner) from its ? reply', () => {
        const { board, results } = run({ kind: 'grbl' });
        jest.advanceTimersByTime(3000);

        expect(results).toHaveLength(1);
        expect(results[0]).toMatchObject({ type: GRBL, method: 'status', verified: true });
        expect(results[0].elapsed).toBeLessThan(2000);
        // never reset, never a $ command
        expect(count(board, (w) => w === '\x18')).toBe(0);
        expect(count(board, (w) => typeof w === 'string' && w.includes('$'))).toBe(0);
        // the partial-line guard for firmware that buffered the 0x87
        expect(board.writes[board.writes.length - 1]).toBe('\n');
    });

    it('identifies an Uno that resets on open (bootloader, then banner)', () => {
        const { board, results } = run({ kind: 'grbl', awakeAt: 1800, bannerAt: 1800, banner: GRBL_BANNER });
        jest.advanceTimersByTime(5000);

        expect(results).toHaveLength(1);
        expect(results[0]).toMatchObject({ type: GRBL, verified: true });
        expect(results[0].elapsed).toBeLessThan(1800 + VERIFY_WINDOW + PROBE_INTERVAL);
        expect(count(board, (w) => w === '\x18')).toBe(0);
        expect(results[0].lines[0]).toBe(GRBL_BANNER);
    });

    it('lets a booting grblHAL that answers ? first still prove itself via 0x87', () => {
        // awake only after the 0x87 burst, so the first answer it gives is to '?'
        const { results } = run({ kind: 'grblhal', awakeAt: 1250 });
        jest.advanceTimersByTime(4000);

        expect(results).toHaveLength(1);
        expect(results[0]).toMatchObject({ type: GRBLHAL, method: '0x87' });
    });

    it('is not fooled by an auto-report arriving before the 0x87 reply', () => {
        const { board, detector, results } = run({ kind: 'grblhal' });
        // auto-reports carry no |FW:
        jest.advanceTimersByTime(50);
        board.say(IDLE);
        jest.advanceTimersByTime(1000);

        expect(detector.done).toBe(true);
        expect(results[0].type).toBe(GRBLHAL);
    });

    it('soft-resets a silent board once, then classifies from the banner', () => {
        const { board, results } = run({ kind: 'silent', wakeOnReset: 'grbl', resetBanner: GRBL_BANNER });
        jest.advanceTimersByTime(SILENT_AFTER + RESET_LISTEN + 1000);

        expect(count(board, (w) => w === '\x18')).toBe(1);
        expect(results).toHaveLength(1);
        expect(results[0]).toMatchObject({ type: GRBL, method: 'banner', verified: true });
    });

    it('falls back to the configured firmware when the board never answers', () => {
        const { board, results } = run({ kind: 'silent' }, { defaultFirmware: GRBL });
        jest.advanceTimersByTime(SILENT_AFTER + RESET_LISTEN + 5000);

        expect(results).toHaveLength(1);
        expect(results[0]).toMatchObject({ type: GRBL, method: 'fallback', verified: false });
        expect(count(board, (w) => w === '\x18')).toBe(1);
        expect(results[0].elapsed).toBeLessThanOrEqual(SILENT_AFTER + PROBE_INTERVAL + RESET_LISTEN);
        // no partial-line newline for an unverified guess
        expect(board.writes).not.toContain('\n');
    });

    it('never falls back to an undefined firmware', () => {
        const { results } = run({ kind: 'silent' }, { defaultFirmware: undefined });
        jest.advanceTimersByTime(10000);

        expect(results[0].type).toBe(GRBL);
    });

    it('maps FluidNC to Grbl', () => {
        const { results } = run({
            kind: 'grbl',
            bannerAt: 100,
            banner: "Grbl 3.7 [FluidNC v3.7.12 (wifi) '$' for help]",
        });
        jest.advanceTimersByTime(2000);

        expect(results[0]).toMatchObject({ type: GRBL, method: 'banner' });
    });

    it('ignores stray lines that merely mention grbl', () => {
        const { detector, results } = run({ kind: 'silent' });
        detector.onLine('[MSG:Welcome to the grbl board]');
        detector.onLine('[PLUGIN:Grbl helpers v1]');
        jest.advanceTimersByTime(1000);

        expect(results).toHaveLength(0);
        detector.destroy();
    });

    it('stops quietly when the port closes mid-probe', () => {
        const { board, results } = run({ kind: 'silent' });
        jest.advanceTimersByTime(700);
        const written = board.writes.length;
        board.open = false;

        expect(() => jest.advanceTimersByTime(10000)).not.toThrow();
        expect(results).toHaveLength(0);
        expect(board.writes.length).toBeLessThanOrEqual(written);
    });

    it('starts probing immediately on a network connection', () => {
        const { board, results } = run({ kind: 'grblhal' }, { network: true });
        jest.advanceTimersByTime(0);
        expect(board.writes.filter(is87)).toHaveLength(1);
        jest.advanceTimersByTime(100);

        expect(results[0]).toMatchObject({ type: GRBLHAL, method: '0x87' });
    });

    it('emits once and stops writing after destroy', () => {
        const { board, detector, results } = run({ kind: 'silent' });
        jest.advanceTimersByTime(400);
        detector.destroy();
        const written = board.writes.length;
        jest.advanceTimersByTime(10000);

        expect(results).toHaveLength(0);
        expect(board.writes).toHaveLength(written);
    });
});
