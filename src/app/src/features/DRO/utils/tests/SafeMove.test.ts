/**
 * Tests for features/DRO/utils/SafeMove
 *
 * Feature: safe height lift before a rapid XY move.
 * Before the machine moves sideways, Z is raised to the user's
 * "Safe Height" (Settings) so the bit doesn't drag across the work.
 *  - Safe height 0: no lift
 *  - Homing on: lift in machine coordinates (G53), only if Z is low
 *  - Homing off: lift by the safe height from where Z is now (G91)
 */

import { getSafeRetractCode, getSafeXYMoveCode } from '../SafeMove';

const mockStoreValues: Record<string, unknown> = {};
jest.mock('app/store', () => ({
    __esModule: true,
    default: {
        get: (key: string, fallback?: unknown) =>
            key in mockStoreValues ? mockStoreValues[key] : fallback,
    },
}));

const mockController: any = { settings: {}, state: {} };
jest.mock('app/lib/controller', () => ({
    __esModule: true,
    get default() {
        return mockController;
    },
}));

const setRetractHeight = (value: unknown) => {
    mockStoreValues['workspace.safeRetractHeight'] = value;
};

const setHoming = (enabled: boolean) => {
    mockController.settings = { settings: { $22: enabled ? '1' : '0' } };
};

const setMachineZ = (z: number) => {
    mockController.state = { status: { mpos: { z } } };
};

beforeEach(() => {
    for (const key of Object.keys(mockStoreValues)) {
        delete mockStoreValues[key];
    }
    mockController.settings = {};
    mockController.state = {};
});

describe('getSafeRetractCode', () => {
    it('returns nothing when the safe height is 0', () => {
        setRetractHeight(0);
        setHoming(true);
        setMachineZ(-50);

        expect(getSafeRetractCode()).toEqual([]);
    });

    it('treats a safe height stored as a string like a number', () => {
        setRetractHeight('0');
        expect(getSafeRetractCode()).toEqual([]);
    });

    describe('homing enabled', () => {
        beforeEach(() => setHoming(true));

        it('retracts in machine coordinates when Z is below the safe height', () => {
            setRetractHeight(10);
            setMachineZ(-50);

            expect(getSafeRetractCode()).toEqual(['G53 G0 Z-10']);
        });

        it('uses the size of a negative safe height', () => {
            setRetractHeight(-10);
            setMachineZ(-50);

            expect(getSafeRetractCode()).toEqual(['G53 G0 Z-10']);
        });

        it('does not move when Z is already above the safe height', () => {
            setRetractHeight(10);
            setMachineZ(-5);

            expect(getSafeRetractCode()).toEqual([]);
        });

        it('does not move when Z is exactly at the safe height', () => {
            setRetractHeight(10);
            setMachineZ(-10);

            expect(getSafeRetractCode()).toEqual([]);
        });

        it('treats a missing machine Z as 0 (top), so no retract', () => {
            setRetractHeight(10);

            expect(getSafeRetractCode()).toEqual([]);
        });

        it('treats any non-zero $22 as homing enabled', () => {
            mockController.settings = { settings: { $22: '7' } };
            setRetractHeight(5);
            setMachineZ(-20);

            expect(getSafeRetractCode()).toEqual(['G53 G0 Z-5']);
        });
    });

    describe('homing disabled', () => {
        beforeEach(() => setHoming(false));

        it('retracts incrementally by the safe height', () => {
            setRetractHeight(10);

            expect(getSafeRetractCode()).toEqual(['G91', 'G0Z10']);
        });

        it('ignores the machine position', () => {
            setRetractHeight(10);
            setMachineZ(-80);

            expect(getSafeRetractCode()).toEqual(['G91', 'G0Z10']);
        });

        it('treats missing controller settings as homing disabled', () => {
            mockController.settings = undefined;
            setRetractHeight(4);

            expect(getSafeRetractCode()).toEqual(['G91', 'G0Z4']);
        });

        it('falls back to -1 when no safe height is stored', () => {
            // Documents current behaviour: with no stored value the default
            // of -1 produces an incremental move of Z-1.
            expect(getSafeRetractCode()).toEqual(['G91', 'G0Z-1']);
        });
    });
});

describe('getSafeXYMoveCode', () => {
    it('retracts, switches to absolute and rapids to the target', () => {
        setHoming(true);
        setRetractHeight(10);
        setMachineZ(-50);

        expect(getSafeXYMoveCode(25, 40)).toEqual([
            'G53 G0 Z-10',
            'G90',
            'G0 X25 Y40',
        ]);
    });

    it('switches back to absolute after an incremental retract', () => {
        setHoming(false);
        setRetractHeight(5);

        expect(getSafeXYMoveCode(-3.5, 0)).toEqual([
            'G91',
            'G0Z5',
            'G90',
            'G0 X-3.5 Y0',
        ]);
    });

    it('only moves XY when no retract is needed', () => {
        setRetractHeight(0);

        expect(getSafeXYMoveCode(1, 2)).toEqual(['G90', 'G0 X1 Y2']);
    });
});
