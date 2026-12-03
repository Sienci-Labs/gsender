// NOTE: require(), not import - see Grblhal/__tests__/GrblHalAxsProbe.test.js
// for why the log level has to be set before the controller module graph loads.
process.env.GSENDER_LOG_LEVEL = process.env.GSENDER_LOG_LEVEL || 'error';

const events = require('events');
const GrblController = require('../Grbl/GrblController').default;
const GrblHalController = require('../Grblhal/GrblHalController').default;

// A stitched job queue program has `%job_queue_change <n> ;<comment>` before
// each file. The sender must hold there and open the tool change wizard in
// queue mode, then carry on once the wizard sends %toolchange_complete.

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

const makeController = (Controller, toolChangeOption) => {
    const connection = new FakeConnection();
    const controller = new Controller(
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
        toolChangeOption,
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
    controller.sender.load('Job Queue (2 files).gcode', gcode);
    controller.workflow.start();
    controller.sender.next();
};

const QUEUE_PROGRAM = [
    '%job_queue_change 1 ;Job 1/2: 01-Pocket.gcode | 1/4in Flat End Mill',
    'G1 X10 F500',
    '%job_queue_change 2 ;Job 2/2: 02-Profile.gcode',
    'G1 X20',
    'M30',
].join('\n');

describe.each([
    ['GrblController', GrblController],
    ['GrblHalController', GrblHalController],
])('%s job queue boundaries', (_name, Controller) => {
    let controller;
    let connection;
    let emitted;

    const setup = (option = 'Standard Re-zero') => {
        ({ controller, connection, emitted } = makeController(
            Controller,
            option,
        ));
    };

    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        controller?.destroy();
        controller = null;
        jest.useRealTimers();
    });

    it('pauses at the marker and opens the wizard in queue mode once acked', () => {
        setup();
        startJob(controller, QUEUE_PROGRAM);

        expect(controller.workflow.isPaused()).toBe(true);
        expect(controller.sender.state.sent).toBe(1);
        // The marker itself never reaches the firmware as a % line
        expect(connection.writes.join('')).not.toContain('%job_queue_change');

        status(controller, 'Idle');
        jest.advanceTimersByTime(1000);
        expect(toolChangeEvents(emitted)).toHaveLength(0);

        ok(controller);
        status(controller, 'Idle');
        jest.advanceTimersByTime(1000);

        const events = toolChangeEvents(emitted);
        expect(events).toHaveLength(1);
        const [, context, comment] = events[0];
        expect(context).toMatchObject({
            count: 1,
            option: 'Standard Re-zero',
            queue: { index: 1 },
        });
        expect(comment).toBe('Job 1/2: 01-Pocket.gcode | 1/4in Flat End Mill');
    });

    it('resumes after the wizard and stops again at the next file', () => {
        setup();
        startJob(controller, QUEUE_PROGRAM);
        ok(controller);
        status(controller, 'Idle');
        jest.advanceTimersByTime(1000);
        expect(toolChangeEvents(emitted)).toHaveLength(1);

        controller.command('gcode', ['G90', '%toolchange_complete']);
        ok(controller); // G90
        ok(controller); // dwell -> resume
        jest.advanceTimersByTime(100);
        expect(controller.workflow.isRunning()).toBe(false);
        // The job resumed, streamed file 1 and paused at the file 2 marker
        expect(controller.workflow.isPaused()).toBe(true);
        expect(controller.sender.state.sent).toBe(3);

        ok(controller); // G1 X10
        ok(controller); // file 2 marker
        status(controller, 'Idle');
        jest.advanceTimersByTime(1000);

        const events = toolChangeEvents(emitted);
        expect(events).toHaveLength(2);
        expect(events[1][1]).toMatchObject({ count: 2, queue: { index: 2 } });
    });

    it.each(['Ignore', 'Pause', 'Code'])(
        'falls back to Standard Re-zero when the tool change option is %s',
        (option) => {
            setup(option);
            startJob(controller, QUEUE_PROGRAM);
            ok(controller);
            status(controller, 'Idle');
            jest.advanceTimersByTime(1000);

            const events = toolChangeEvents(emitted);
            expect(events).toHaveLength(1);
            expect(events[0][1].option).toBe('Standard Re-zero');
        },
    );

    it('keeps a wizard tool change option', () => {
        setup('Fixed Tool Sensor');
        startJob(controller, QUEUE_PROGRAM);
        ok(controller);
        status(controller, 'Idle');
        jest.advanceTimersByTime(1000);

        expect(toolChangeEvents(emitted)[0][1].option).toBe(
            'Fixed Tool Sensor',
        );
    });
});
