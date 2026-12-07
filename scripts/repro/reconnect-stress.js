#!/usr/bin/env node
/*
 * Reconnect stress harness for the "firmware stops responding after several
 * auto-reconnects" bug. Replays gSender's grblHAL connect sequence in a loop,
 * one child process per cycle, so an "abrupt" close behaves exactly like the
 * app quitting: the process exits and the OS tears down the open handle.
 *
 * Usage:
 *   node scripts/repro/reconnect-stress.js --port COM10 [options]
 *
 * Options (defaults in brackets):
 *   --port <path>          serial port (required)
 *   --baud <n>             [115200]
 *   --cycles <n>           [20]   stop early on the first unresponsive cycle
 *   --close abrupt|graceful [abrupt]
 *                          abrupt   = process.exit() with the port open (like quitting gSender)
 *                          graceful = stop writes, wait --drain ms, port.close(), then exit
 *   --burst full|throttled|none [full]
 *                          full      = gSender today: "$$", then "$ES $ESH $EG $EA $EE $#" in one write, then "$spindlesh"
 *                          throttled = one command at a time, wait for ok/error (no $ES)
 *                          throttled-all = like throttled but keeps $ES (same output volume as full)
 *   --poll on|off          [on]   '?' every 250ms and 0x83 every 500ms once ready, gated on replies like gSender
 *   --quit-after <ms>      [4500] time from startup burst to exit (gSender's log shows about 4.5s)
 *   --gap <ms>             [1500] pause between cycles (relaunch time)
 *   --drain <ms>           [150]  graceful only: wait after stopping writes before close
 *   --verbose              print every line sent/received
 *
 * Exit code 0 = all cycles responsive, 2 = lockup reproduced, 1 = harness error.
 */
const { fork } = require('child_process');

const parseArgs = (argv) => {
    const opts = {
        baud: 115200,
        cycles: 20,
        close: 'abrupt',
        burst: 'full',
        poll: 'on',
        quitAfter: 4500,
        gap: 1500,
        drain: 150,
        verbose: false,
        child: false,
    };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        const next = () => argv[++i];
        switch (a) {
            case '--port':
                opts.port = next();
                break;
            case '--baud':
                opts.baud = Number(next());
                break;
            case '--cycles':
                opts.cycles = Number(next());
                break;
            case '--close':
                opts.close = next();
                break;
            case '--burst':
                opts.burst = next();
                break;
            case '--poll':
                opts.poll = next();
                break;
            case '--quit-after':
                opts.quitAfter = Number(next());
                break;
            case '--gap':
                opts.gap = Number(next());
                break;
            case '--drain':
                opts.drain = Number(next());
                break;
            case '--verbose':
                opts.verbose = true;
                break;
            case '--child':
                opts.child = true;
                break;
            case '--cycle':
                opts.cycle = Number(next());
                break;
            default:
                console.error(`Unknown option ${a}`);
                process.exit(1);
        }
    }
    if (!opts.port) {
        console.error('--port is required');
        process.exit(1);
    }
    if (
        !['abrupt', 'graceful'].includes(opts.close) ||
        !['full', 'throttled', 'throttled-all', 'none'].includes(opts.burst) ||
        !['on', 'off'].includes(opts.poll)
    ) {
        console.error('Invalid --close/--burst/--poll value');
        process.exit(1);
    }
    return opts;
};

const toArgs = (o) =>
    [
        '--port',
        o.port,
        '--baud',
        o.baud,
        '--close',
        o.close,
        '--burst',
        o.burst,
        '--poll',
        o.poll,
        '--quit-after',
        o.quitAfter,
        '--drain',
        o.drain,
        ...(o.verbose ? ['--verbose'] : []),
    ].map(String);

const escape = (data) => {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data));
    let s = '';
    for (const b of buf) {
        if (b === 0x0a) s += '\\n';
        else if (b < 0x20 || b >= 0x7f)
            s += `<${b.toString(16).toUpperCase().padStart(2, '0')}>`;
        else s += String.fromCharCode(b);
    }
    return s;
};

// ---------------------------------------------------------------- child
const runChild = (opts) => {
    const { SerialPort } = require('serialport');
    const { ReadlineParser } = require('@serialport/parser-readline');

    const t0 = Date.now();
    const ts = () => String(Date.now() - t0).padStart(6);
    const log = (...a) => opts.verbose && console.log(`    ${ts()}`, ...a);
    const report = (msg) => process.send && process.send(msg);

    const stats = {
        identified: false,
        detectAttempts: 0,
        firstReplyMs: null,
        linesRx: 0,
        bytesRx: 0,
        lastRxMs: null,
        burstAtMs: null,
        quitAtMs: null,
        okCount: 0,
    };
    const timers = new Set();
    const later = (fn, ms) => {
        const t = setTimeout(() => {
            timers.delete(t);
            fn();
        }, ms);
        timers.add(t);
        return t;
    };
    const every = (fn, ms) => {
        const t = setInterval(fn, ms);
        timers.add(t);
        return t;
    };
    const stopAll = () => {
        for (const t of timers) {
            clearTimeout(t);
            clearInterval(t);
        }
        timers.clear();
    };

    let writable = true;
    const port = new SerialPort({
        path: opts.port,
        baudRate: opts.baud,
        autoOpen: false,
    });
    const parser = port.pipe(new ReadlineParser({ delimiter: '\n' }));
    const send = (data) => {
        if (!writable || !port.isOpen) return;
        log('>', escape(data));
        port.write(data);
    };

    // reply waiters for throttled mode
    let okWaiter = null;
    // poll gating, mirroring the queryTimer masks
    let statusPending = false;
    let statusSentAt = 0;
    let gcPending = false;
    let gcSentAt = 0;
    let ready = false;
    let identifiedResolve;
    const identified = new Promise((r) => {
        identifiedResolve = r;
    });
    let verResolve;
    const verSeen = new Promise((r) => {
        verResolve = r;
    });

    parser.on('data', (line) => {
        line = String(line).replace(/\r$/, '');
        stats.linesRx++;
        stats.bytesRx += line.length + 1;
        stats.lastRxMs = Date.now() - t0;
        if (stats.firstReplyMs === null) stats.firstReplyMs = stats.lastRxMs;
        log('<', escape(line));

        if (!stats.identified && /grbl|fluidnc/i.test(line)) {
            stats.identified = true;
            identifiedResolve();
            return;
        }
        if (stats.identified && line.startsWith('[VER:')) {
            verResolve();
        }
        if (line.startsWith('<')) statusPending = false;
        if (line.startsWith('[GC:')) gcPending = false;
        if (line === 'ok' || line.startsWith('error')) {
            stats.okCount++;
            if (okWaiter) {
                const w = okWaiter;
                okWaiter = null;
                w(line);
            }
        }
    });

    const waitOk = (ms) =>
        new Promise((resolve) => {
            okWaiter = resolve;
            later(() => {
                if (okWaiter === resolve) {
                    okWaiter = null;
                    resolve('timeout');
                }
            }, ms);
        });

    const quit = async (reason) => {
        stats.quitAtMs = Date.now() - t0;
        stats.quitReason = reason;
        stats.rxActiveAtQuit =
            stats.lastRxMs !== null && stats.quitAtMs - stats.lastRxMs < 50;
        report({ type: 'stats', stats });
        if (opts.close === 'abrupt') {
            // Like the app quitting: no close, OS tears the handle down.
            process.exit(0);
        }
        stopAll();
        writable = false;
        await new Promise((r) => setTimeout(r, opts.drain));
        port.close(() => process.exit(0));
        setTimeout(() => process.exit(0), 1000);
    };

    port.open(async (err) => {
        if (err) {
            report({ type: 'error', error: `open failed: ${err.message}` });
            process.exit(1);
        }
        report({ type: 'opened' });

        // 1. Connection.js firmware detection: $I now, then every 800ms, max 7.
        const detect = () => {
            stats.detectAttempts++;
            send('$I\n');
        };
        detect();
        const detTimer = every(() => {
            if (stats.identified) return;
            if (stats.detectAttempts >= 7) {
                clearInterval(detTimer);
                quit('unresponsive');
                return;
            }
            detect();
        }, 800);
        await identified;
        clearInterval(detTimer);
        report({ type: 'identified', stats });

        // 2. GrblHalController.open(): +500ms 0x87 + $I
        await new Promise((r) => later(r, 500));
        send(Buffer.from([0x87]));
        send('$I\n');

        // 3. ready on [VER:] -> start polling
        await Promise.race([verSeen, new Promise((r) => later(r, 2000))]);
        ready = true;
        if (opts.poll === 'on') {
            every(() => {
                if (!ready) return;
                const now = Date.now();
                if (statusPending && now - statusSentAt < 5000) return;
                statusPending = true;
                statusSentAt = now;
                send('?');
            }, 250);
            every(() => {
                if (!ready) return;
                const now = Date.now();
                if (gcPending && now - gcSentAt < 10000) return;
                gcPending = true;
                gcSentAt = now;
                send(Buffer.from([0x83]));
            }, 500);
        }

        // 4. initController(): +500ms startup burst
        await new Promise((r) => later(r, 500));
        stats.burstAtMs = Date.now() - t0;
        later(() => quit('timer'), opts.quitAfter);
        if (opts.burst === 'full') {
            send('$$\n');
            await new Promise((r) => later(r, 25));
            send('$ES\n$ESH\n$EG\n$EA\n$EE\n$#\n');
            await new Promise((r) => later(r, 25));
            send('$spindlesh\n');
        } else if (
            opts.burst === 'throttled' ||
            opts.burst === 'throttled-all'
        ) {
            const cmds =
                opts.burst === 'throttled'
                    ? ['$$', '$ESH', '$EG', '$EA', '$EE', '$#', '$spindlesh']
                    : [
                          '$$',
                          '$ES',
                          '$ESH',
                          '$EG',
                          '$EA',
                          '$EE',
                          '$#',
                          '$spindlesh',
                      ];
            for (const cmd of cmds) {
                send(`${cmd}\n`);
                // eslint-disable-next-line no-await-in-loop
                const r = await waitOk(5000);
                if (r === 'timeout') log(`no ok for ${cmd}`);
            }
        }
    });
};

// ---------------------------------------------------------------- parent
const runParent = async (opts) => {
    console.log(
        `reconnect-stress: port=${opts.port} close=${opts.close} burst=${opts.burst} poll=${opts.poll} quitAfter=${opts.quitAfter}ms gap=${opts.gap}ms cycles=${opts.cycles}`,
    );
    for (let cycle = 1; cycle <= opts.cycles; cycle++) {
        // eslint-disable-next-line no-await-in-loop
        const result = await new Promise((resolve) => {
            const child = fork(
                __filename,
                [...toArgs(opts), '--child', '--cycle', String(cycle)],
                {
                    stdio: 'inherit',
                },
            );
            let last = { type: 'none' };
            child.on('message', (m) => {
                last = m;
                if (m.type === 'stats' || m.type === 'error') resolve(m);
            });
            child.on('exit', (code) =>
                resolve(
                    last.type === 'none'
                        ? {
                              type: 'error',
                              error: `child exited ${code} with no report`,
                          }
                        : last,
                ),
            );
        });

        if (result.type === 'error') {
            console.log(
                `cycle ${String(cycle).padStart(3)}: ERROR ${result.error}`,
            );
            process.exitCode = 1;
            return;
        }
        const s = result.stats;
        const tag = s.quitReason === 'unresponsive' ? 'UNRESPONSIVE' : 'ok';
        console.log(
            `cycle ${String(cycle).padStart(3)}: ${tag.padEnd(12)} detect=${s.detectAttempts} firstReply=${s.firstReplyMs ?? '-'}ms ` +
                `rx=${s.linesRx} lines/${s.bytesRx}B oks=${s.okCount} burstAt=${s.burstAtMs ?? '-'}ms quitAt=${s.quitAtMs}ms ` +
                `lastRx=${s.lastRxMs ?? '-'}ms rxActiveAtQuit=${s.rxActiveAtQuit}`,
        );
        if (s.quitReason === 'unresponsive') {
            console.log(
                `\nLOCKUP reproduced on cycle ${cycle} (close=${opts.close} burst=${opts.burst} poll=${opts.poll}).`,
            );
            process.exitCode = 2;
            return;
        }
        // eslint-disable-next-line no-await-in-loop
        await new Promise((r) => setTimeout(r, opts.gap));
    }
    console.log(`\nNo lockup in ${opts.cycles} cycles.`);
};

const opts = parseArgs(process.argv.slice(2));
if (opts.child) {
    runChild(opts);
} else {
    runParent(opts).catch((err) => {
        console.error(err);
        process.exitCode = 1;
    });
}
