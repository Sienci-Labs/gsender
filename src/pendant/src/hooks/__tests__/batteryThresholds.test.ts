import {
    type ArmedThresholds,
    initArmed,
    isBatteryLow,
    stepThresholds,
} from '../batteryThresholds';

const drain = (percent: number) => ({ percent, charging: false });
const charge = (percent: number) => ({ percent, charging: true });

/** Feeds readings in order and returns what fired at each. */
function run(
    start: ArmedThresholds,
    readings: { percent: number; charging: boolean }[],
) {
    let armed = start;
    return readings.map((b) => {
        const result = stepThresholds(armed, b);
        armed = result.armed;
        return result.fired;
    });
}

describe('battery thresholds', () => {
    const full = initArmed(drain(80));

    it('fires 20 then 10 as the battery drains, once each', () => {
        expect(
            run(full, [
                drain(30),
                drain(21),
                drain(20),
                drain(19),
                drain(15),
                drain(10),
                drain(9),
                drain(5),
            ]),
        ).toEqual([null, null, 20, null, null, 10, null, null]);
    });

    it('fires only the critical warning when a reading jumps past both', () => {
        expect(run(full, [drain(25), drain(9), drain(8)])).toEqual([
            null,
            10,
            null,
        ]);
    });

    it('does not fire while charging', () => {
        expect(run(full, [charge(20), charge(10)])).toEqual([null, null]);
    });

    it('fires on unplugging below an armed threshold', () => {
        expect(run(full, [charge(18), drain(18)])).toEqual([null, 20]);
    });

    it('re-arms once charged back past the margin', () => {
        expect(
            run(full, [
                drain(20), // fires
                charge(22),
                drain(20), // not yet re-armed (22 < 25)
                charge(25),
                drain(24),
                drain(20), // re-armed
            ]),
        ).toEqual([20, null, null, null, null, 20]);
    });

    it('opening below a threshold leaves it used up', () => {
        const start = initArmed(drain(15));
        expect(run(start, [drain(14), drain(10)])).toEqual([null, 10]);
    });

    it('treats only a draining battery at or below 20% as low', () => {
        expect(isBatteryLow(drain(20))).toBe(true);
        expect(isBatteryLow(drain(21))).toBe(false);
        expect(isBatteryLow(charge(5))).toBe(false);
        expect(isBatteryLow(null)).toBe(false);
    });
});
