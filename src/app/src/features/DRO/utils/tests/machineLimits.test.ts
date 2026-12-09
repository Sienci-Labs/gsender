import {
    getMachineEnvelope,
    goToRange,
    rangeToUnits,
    zeroingRange,
} from 'app/features/DRO/utils/machineLimits';

jest.mock('app/lib/toaster', () => ({ toast: { error: jest.fn() } }));
jest.mock('app/i18n', () => ({ i18n: { t: (k: string) => k } }));
jest.mock('app/store', () => ({ get: jest.fn() }));
jest.mock('app/store/redux', () => ({ getState: () => ({}) }));

const travel = { $130: '1250', $131: '1220', $132: '170' };

describe('getMachineEnvelope', () => {
    it('is unknown when homing is off', () => {
        expect(getMachineEnvelope({ ...travel, $22: '0' }, true)).toBeNull();
    });

    it('runs negative from home without zero-on-home, whatever $23 says', () => {
        expect(
            getMachineEnvelope({ ...travel, $22: '1', $23: '7' }, false),
        ).toEqual({
            x: { min: -1250, max: 0 },
            y: { min: -1220, max: 0 },
            z: { min: -170, max: 0 },
        });
    });

    it('follows the $23 homing directions with zero-on-home', () => {
        // $23 = 3: X and Y home at their negative ends (front left)
        expect(
            getMachineEnvelope({ ...travel, $22: '9', $23: '3' }, true),
        ).toEqual({
            x: { min: 0, max: 1250 },
            y: { min: 0, max: 1220 },
            z: { min: -170, max: 0 },
        });
        // $23 = 2: only Y homes negative (front right)
        expect(
            getMachineEnvelope({ ...travel, $22: '9', $23: '2' }, true),
        ).toEqual({
            x: { min: -1250, max: 0 },
            y: { min: 0, max: 1220 },
            z: { min: -170, max: 0 },
        });
    });

    it('leaves an axis without a travel distance unlimited', () => {
        expect(
            getMachineEnvelope({ $22: '1', $130: '800', $131: '0' }, false),
        ).toEqual({ x: { min: -800, max: 0 }, y: null, z: null });
    });
});

describe('zeroingRange', () => {
    it('keeps work zero on the machine', () => {
        // at machine X -300 on a -1250..0 axis, work zero can be anywhere
        // from -1250 to 0, so the current position can be called -300..950
        expect(zeroingRange({ min: -1250, max: 0 }, -300)).toEqual({
            min: -300,
            max: 950,
        });
    });
});

describe('goToRange', () => {
    const machine = { min: -1250, max: 0 };

    it('is the machine travel itself in machine coordinates', () => {
        expect(goToRange(machine, 'mcs', -300, 100)).toEqual(machine);
    });

    it('is shifted by the work offset for work positions', () => {
        // work offset = mpos - wpos = -400, so work X = machine X + 400
        expect(goToRange(machine, 'abs', -300, 100)).toEqual({
            min: -850,
            max: 400,
        });
    });

    it('is a distance from the current position for incremental moves', () => {
        expect(goToRange(machine, 'inc', -300, 100)).toEqual({
            min: -950,
            max: 300,
        });
    });
});

describe('rangeToUnits', () => {
    it('converts to inches', () => {
        expect(rangeToUnits({ min: -254, max: 0 }, 'in')).toEqual({
            min: -10,
            max: 0,
        });
        expect(rangeToUnits({ min: -254, max: 0 }, 'mm')).toEqual({
            min: -254,
            max: 0,
        });
    });
});
