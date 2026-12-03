// NOTE: require(), not import - see GrblHalAxsProbe.test.js for why the log
// level has to be set before the controller module graph loads.
process.env.GSENDER_LOG_LEVEL = process.env.GSENDER_LOG_LEVEL || 'error';

const events = require('events');
const GrblHalController = require('../GrblHalController').default;

// Wizard tool changes (Standard/Flexible Re-zero, Fixed Tool Sensor) must
// hold the job at every M6 until the operator finishes the wizard. These
// cover the timing races that let the wizard open early or the job carry
// on past an M6 on its own.

class FakeConnection extends events.EventEmitter {
    constructor() {
        super();
        this.writes = [];
    }

    setWriteFilter(filter) {
        this.filter = filter;
    }

    write(data) {
        this.writes.push(Buffer.isBuffer(data) ? '<binary>' : String(data));
    }

    writeImmediate(data) {
        this.write(data);
    }

    isOpen() {
        return true;
    }

    isClose() {
        return false;
    }
}

const makeController = () => {
    const connection = new FakeConnection();
    const controller = new GrblHalController(
        { event: { on() {}, trigger() {} } },
        connection,
        { port: '/dev/fake', baudrate: 115200 },
    );
    controller.ready = true;
    controller.initialized = true;
    const emitted = [];
    controller.emit = (...args) => emitted.push(args);
    controller.runner.settings.settings = {};
    controller.settings = controller.runner.settings;
    controller.toolChangeContext = {
        toolChangeOption: 'Standard Re-zero',
        passthrough: false,
    };
    return { controller, connection, emitted };
};

const status = (controller, state) =>
    controller.runner.parse(`<${state}|MPos:0.000,0.000,0.000|FS:0,0>`);

const ok = (controller) => controller.runner.parse('ok');

const toolChangeEvents = (emitted) =>
    emitted.filter(([name]) => name === 'gcode:toolChange');

const startJob = (controller, gcode) => {
    controller.sender.load('job.nc', gcode);
    controller.workflow.start();
    controller.sender.next();
};

describe('GrblHalController wizard tool change timing', () => {
    let controller;
    let emitted;

    beforeEach(() => {
        jest.useFakeTimers();
        ({ controller, emitted } = makeController());
    });

    afterEach(() => {
        controller.destroy();
        jest.useRealTimers();
    });

    it('waits for every line before the M6 to be acked before opening the wizard', () => {
        // The sender pushes everything up to the M6 into the firmware buffer
        // at once. A dwell (spindle delay, CAM G4) reports Idle while those
        // lines are still queued behind it.
        startJob(
            controller,
            ['G1 X10 F500', 'G4 P2', 'G1 X20', 'G1 X30', 'M6 T2', 'G1 X40'].join(
                '\n',
            ),
        );
        expect(controller.workflow.isPaused()).toBe(true);
        const { sent } = controller.sender.state;
        expect(sent).toBe(5);

        // First two lines acked, then the firmware is dwelling: Idle.
        ok(controller);
        ok(controller);
        status(controller, 'Idle');
        jest.advanceTimersByTime(1000);

        expect(toolChangeEvents(emitted)).toHaveLength(0);

        // Rest of the lines run and are acked; machine genuinely idle.
        ok(controller);
        ok(controller);
        ok(controller);
        status(controller, 'Idle');
        jest.advanceTimersByTime(1000);

        expect(toolChangeEvents(emitted)).toHaveLength(1);
    });

    it('credits the post-hook dwell ok to the feeder, not the job', () => {
        startJob(controller, ['M6 T1', 'G1 X10 F500', 'G1 X20'].join('\n'));
        ok(controller); // ack the commented-out M6 line
        status(controller, 'Idle');
        jest.advanceTimersByTime(1000);
        expect(toolChangeEvents(emitted)).toHaveLength(1);

        // Manual wizard "Resume Job": return moves then %toolchange_complete.
        controller.command('gcode', [
            'G90 G0 X0 Y0',
            'G90 G0 Z0',
            '%toolchange_complete',
        ]);
        ok(controller); // G0 X Y planned
        ok(controller); // G0 Z planned -> G4 P1 now sent

        // Return motion + dwell take longer than the old blind resume timer.
        status(controller, 'Run');
        jest.advanceTimersByTime(2500);

        // The G4 P1 ok arrives last. It belongs to the feeder; the job must
        // not have resumed before it, and must not count it as a job line.
        const receivedBefore = controller.sender.state.received;
        ok(controller);

        expect(controller.sender.state.received).toBe(receivedBefore);
        jest.advanceTimersByTime(100);
        expect(controller.workflow.isRunning()).toBe(true);
    });

    it('does not auto-resume an M6 pause when the machine leaves Hold', async () => {
        startJob(controller, ['M6 T1', 'G1 X10 F500'].join('\n'));
        ok(controller);
        expect(controller.workflow.isPaused()).toBe(true);

        // Operator hits feed hold then cycle start (pendant/macro) mid-wizard.
        status(controller, 'Hold:0');
        await jest.advanceTimersByTimeAsync(300);
        expect(controller.state.status.activeState).toBe('Hold');
        status(controller, 'Idle');
        await jest.advanceTimersByTimeAsync(3000);

        expect(controller.workflow.isPaused()).toBe(true);
        expect(controller.sender.state.hold).toBe(true);
    });

    it('still auto-resumes a plain feed hold when the machine leaves Hold', async () => {
        startJob(controller, ['G1 X10 F500', 'G1 X20', 'G1 X30'].join('\n'));
        status(controller, 'Run');
        await jest.advanceTimersByTimeAsync(300);

        // gcode:pause without a PROGRAM_PAUSE event: no hold reason
        controller.workflow.pause();
        status(controller, 'Hold:0');
        await jest.advanceTimersByTimeAsync(300);
        status(controller, 'Idle');
        await jest.advanceTimersByTimeAsync(3000);

        expect(controller.workflow.isRunning()).toBe(true);
    });
});
