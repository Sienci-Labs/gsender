import { EventEmitter } from 'events';
import { GRBL } from '../controllers/Grbl/constants';
import { GRBLHAL } from '../controllers/Grblhal/constants';

// Identifies the firmware on the other end of a freshly opened port without
// relying on `$I` (which errors outside Idle/Alarm) or the welcome banner
// (native-USB and network grblHAL boards often never send one).
//
// The probe is the one the grblHAL "For sender developers" wiki recommends and
// ioSender uses: grblHAL answers the 0x87 "complete status report" realtime
// byte at every compatibility level, appending |FW:grblHAL at level 0-1, while
// legacy Grbl 1.1 silently discards unknown bytes >= 0x80. Realtime bytes are
// processed in every machine state, so this works mid-job, in Hold, Door, or
// Alarm too.
//
//   listen     300ms (let a banner/auto-report arrive), serial and network alike
//   probe      0x87 x3, then '?' - one every PROBE_INTERVAL, until SILENT_AFTER
//   verify     on any status report or Grbl banner: send 0x87 once more and
//              wait VERIFY_WINDOW. |FW:grblHAL -> grblHAL, otherwise Grbl.
//              (A grblHAL built with COMPATIBILITY_LEVEL >= 2 answers without
//              |FW: - it is deliberately posing as Grbl and is treated as Grbl.)
//   reset      still silent: one 0x18 soft reset, listen RESET_LISTEN for a
//              banner/report. A board that ignores '?' cannot be mid-motion.
//   fallback   still silent: the user's configured default, unverified.

export const LISTEN_SERIAL = 300;
export const PROBE_INTERVAL = 300;
export const PROBE_87_COUNT = 3;
export const SILENT_AFTER = 3000;
export const VERIFY_WINDOW = 250;
export const RESET_LISTEN = 2000;
const MAX_BUFFERED_LINES = 64;

const CMD_COMPLETE_REPORT = Buffer.from([0x87]);
const CMD_STATUS_REPORT = '?';
const CMD_SOFT_RESET = '\x18';

const STATUS_RE = /^<[^>]*>$/;
// A status report at the end of a line, possibly with leftover bytes glued in
// front (the tail of output the board buffered for a previous session).
const TRAILING_STATUS_RE = /<[^<>]*>$/;
// Command replies. Any that arrive during detection answer commands sent by a
// previous session, so they are not replayed into the new controller, where
// the startup sequence would take them as replies to its own $I / $$.
const REPLY_RE = /^(ok|error:.*)$/i;
const FW_GRBLHAL_RE = /\|FW:grblHAL\b/i;
// "GrblHAL 1.1f ['$' or '$HELP' for help]" - only printed at compatibility level 0
const GRBLHAL_BANNER_RE = /^GrblHAL\s+\d/i;
// "Grbl 1.1h ['$' for help]", and FluidNC's "Grbl 3.7 [FluidNC v3.7.x ...]"
const GRBL_BANNER_RE = /^Grbl\s+\d+\.\d+/i;
const FLUIDNC_RE = /FluidNC/i;
const FIRMWARE_LINE_RE = /^\[FIRMWARE:grblHAL\]$/i;

export const METHOD_BANNER = 'banner';
export const METHOD_REPORT = 'report'; // |FW:grblHAL in a report we did not request
export const METHOD_PROBE = '0x87'; // |FW:grblHAL in reply to our 0x87
export const METHOD_COMPAT = '0x87-compat'; // answered 0x87 with no |FW:
export const METHOD_STATUS = 'status'; // answered '?' / reported, ignored 0x87
export const METHOD_FALLBACK = 'fallback';

class FirmwareDetector extends EventEmitter {
    // write(data): send bytes to the port; isOpen(): is the port still usable.
    constructor({ write, isOpen, defaultFirmware = GRBL, log = null }) {
        super();
        this.write = write;
        this.isOpen = isOpen;
        this.defaultFirmware = defaultFirmware || GRBL;
        this.log = log;

        this.lines = [];
        this.lastStatus = null;
        this.done = false;
        this.started = false;
        this.timer = null;
        this.verifyTimer = null;
        this.startTime = 0;
        this.probeCount = 0;
        this.sent87 = false;
        this.resetSent = false;
        this.statusSeen = false;
        this.verifyMethod = null;
    }

    start() {
        if (this.started) {
            return;
        }
        this.started = true;
        this.startTime = Date.now();
        // Same listen window for serial and network: a board that greets us
        // (banner or auto-report) is identified without probing, and nothing
        // is written before it has had the chance.
        this.schedule(LISTEN_SERIAL, () => this.probe());
    }

    destroy() {
        this.done = true;
        clearTimeout(this.timer);
        clearTimeout(this.verifyTimer);
        this.timer = null;
        this.verifyTimer = null;
        this.removeAllListeners('detected');
    }

    schedule(ms, fn) {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => {
            this.timer = null;
            if (this.done) {
                return;
            }
            if (!this.isOpen()) {
                this.debug('Port closed during firmware detection');
                this.emit('closed');
                this.destroy();
                return;
            }
            fn();
        }, ms);
    }

    send(data) {
        if (data === CMD_COMPLETE_REPORT) {
            this.sent87 = true;
        }
        this.write(data);
    }

    probe() {
        if (this.verifyTimer) {
            return; // a verify window owns the decision now
        }
        if (Date.now() - this.startTime >= SILENT_AFTER) {
            this.softReset();
            return;
        }
        this.send(this.probeCount < PROBE_87_COUNT ? CMD_COMPLETE_REPORT : CMD_STATUS_REPORT);
        this.probeCount++;
        this.schedule(PROBE_INTERVAL, () => this.probe());
    }

    softReset() {
        if (this.resetSent) {
            this.useFallback();
            return;
        }
        this.resetSent = true;
        this.debug('No response to 0x87 or ?; sending one soft reset');
        this.send(CMD_SOFT_RESET);
        // A banner or report during this window starts a verify window, which
        // takes over; otherwise this fires and we fall back.
        this.schedule(RESET_LISTEN, () => {
            if (!this.verifyTimer) {
                this.useFallback();
            }
        });
    }

    // Something Grbl-family answered. Give grblHAL one 0x87 to prove itself.
    beginVerify(method) {
        if (this.verifyTimer || this.done) {
            return;
        }
        clearTimeout(this.timer);
        this.timer = null;
        this.verifyMethod = method;
        this.send(CMD_COMPLETE_REPORT);
        this.verifyTimer = setTimeout(() => {
            this.verifyTimer = null;
            if (this.done) {
                return;
            }
            this.finish(GRBL, this.verifyMethod);
        }, VERIFY_WINDOW);
    }

    onLine(rawLine) {
        if (this.done) {
            return;
        }
        let line = String(rawLine).trim();
        if (!line) {
            return;
        }
        if (!STATUS_RE.test(line)) {
            const status = line.match(TRAILING_STATUS_RE);
            if (status) {
                line = status[0];
            }
        }
        if (REPLY_RE.test(line)) {
            return;
        }
        if (this.lines.length < MAX_BUFFERED_LINES) {
            this.lines.push(line);
        }

        if (STATUS_RE.test(line)) {
            this.lastStatus = line;
            if (FW_GRBLHAL_RE.test(line)) {
                this.finish(GRBLHAL, this.sent87 ? METHOD_PROBE : METHOD_REPORT);
                return;
            }
            // Answered 0x87 without |FW: (compat >= 2), or answered '?' / an
            // auto-report. Either way a grblHAL at level 0-1 would add |FW: to
            // the reply to the 0x87 the verify window sends.
            this.statusSeen = true;
            this.beginVerify(this.sent87 && this.probeCount <= PROBE_87_COUNT ? METHOD_COMPAT : METHOD_STATUS);
            return;
        }

        if (GRBLHAL_BANNER_RE.test(line) || FIRMWARE_LINE_RE.test(line)) {
            this.finish(GRBLHAL, METHOD_BANNER);
            return;
        }

        if (GRBL_BANNER_RE.test(line) || (line.startsWith('[VER:') && FLUIDNC_RE.test(line))) {
            if (FLUIDNC_RE.test(line)) {
                this.finish(GRBL, METHOD_BANNER);
                return;
            }
            this.beginVerify(METHOD_BANNER);
        }
    }

    useFallback() {
        this.debug(`Controller did not identify itself; using fallback ${this.defaultFirmware}`);
        this.finish(this.defaultFirmware, METHOD_FALLBACK, false);
    }

    finish(type, method, verified = true) {
        if (this.done) {
            return;
        }
        this.done = true;
        clearTimeout(this.timer);
        clearTimeout(this.verifyTimer);
        this.timer = null;
        this.verifyTimer = null;

        // Firmware that does not treat 0x87 as realtime (Grbl 0.9, some forks)
        // may be holding it as a partial line; terminate it so the controller's
        // first command is not glued onto it.
        if (type === GRBL && this.sent87 && verified && this.isOpen()) {
            this.write('\n');
        }

        const result = {
            type,
            method,
            verified,
            lines: this.lines.slice(),
            lastStatus: this.lastStatus,
            elapsed: Date.now() - this.startTime,
        };
        this.debug(`Firmware detected: ${type} via ${method} in ${result.elapsed}ms`);
        this.emit('detected', result);
    }

    debug(msg) {
        if (this.log) {
            this.log.info(msg);
        }
    }
}

export default FirmwareDetector;
