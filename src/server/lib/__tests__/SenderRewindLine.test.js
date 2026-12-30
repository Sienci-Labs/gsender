// Documents where the "Start From Line" value is lost when a job is aborted by
// the controller. On an alarm mid-job (e.g. grblHAL ALARM:14, spindle at speed
// timeout) the controller calls workflow.stop(), whose handler rewinds the
// sender. The rewind wipes the counters currentLineRunning is computed from,
// so the client can no longer read the line the job had reached from the
// sender status; it has to remember it while the job runs
// (see app/features/JobControl/useLastRunningLine.ts).
//
// See the note in GrblHalAxsProbe.test.js for why this uses require() and
// sets the log level first.
process.env.GSENDER_LOG_LEVEL = process.env.GSENDER_LOG_LEVEL || 'error';

const { default: Sender } = require('../Sender');

describe('Sender.rewind', () => {
    it('resets currentLineRunning, losing the line the job reached', () => {
        const sender = new Sender();
        const gcode = Array.from({ length: 100 }, (_, i) => `G1 X${i}`).join(
            '\n',
        );
        sender.load('job.nc', gcode);

        // Simulate the job having progressed to line 42.
        sender.state.sent = 50;
        sender.state.received = 45;
        sender.state.totalSentToQueue = 45;
        sender.state.countdownQueue = [1, 1, 1];
        expect(sender.toJSON().currentLineRunning).toBe(42);

        sender.rewind();

        const status = sender.toJSON();
        expect(status.currentLineRunning).toBe(0);
        expect(status.received).toBe(0);
        expect(status.finishTime).toBe(0);
    });
});
