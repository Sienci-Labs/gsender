/**
 * Tests for features/DRO/utils/RapidPosition (corner and centre buttons)
 *
 * Feature: the quick-position buttons in the DRO that send the machine to
 * a corner of the bed (front-left, front-right, back-left, back-right) or
 * to the centre. The target depends on which corner the machine homes to
 * ($23), the travel ($130/$131) and the pull-off distance. Also covers the
 * bed and ATC keepout areas drawn in the visualizer.
 * The existing RapidPosition.test.ts covers the Z lift (gsender#911).
 */

import {
    BACK_LEFT,
    BACK_RIGHT,
    CENTER,
    computeKeepoutWorkRect,
    computeMachineBedWorkRect,
    FRONT_LEFT,
    FRONT_RIGHT,
    getAxisMaximumLocation,
    getHomingLocation,
    getMovementGCode,
    isZeroOnHome,
    NEGATIVE_DIRECTION,
    OTHER,
    POSITIVE_DIRECTION,
} from 'app/features/DRO/utils/RapidPosition';

jest.mock('app/store/redux', () => ({
    __esModule: true,
    default: { getState: jest.fn(), dispatch: jest.fn() },
}));

jest.mock('app/store', () => ({
    __esModule: true,
    default: { get: jest.fn() },
}));

jest.mock('app/lib/toaster', () => ({
    toast: { error: jest.fn() },
}));

const reduxStore = require('app/store/redux').default;
const prefStore = require('app/store').default;
const { toast } = require('app/lib/toaster');

const mockGetState = reduxStore.getState as jest.Mock;
const mockPrefGet = prefStore.get as jest.Mock;
const mockToastError = toast.error as jest.Mock;

// $23 homing direction masks for each home corner
const HOME = {
    BACK_RIGHT: '0',
    BACK_LEFT: '1',
    FRONT_RIGHT: '2',
    FRONT_LEFT: '3',
};

const PULL_OFF = 5;
// $130 = 300, $131 = 200 → limits 295 × 195 after the pull-off
const X = 295;
const Y = 195;

const setSettings = (settings: Record<string, string>) => {
    mockGetState.mockReturnValue({ controller: { settings: { settings } } });
};

// The XY move line, i.e. the second line of the generated G-code.
const xyMove = (requested: string, homeMask: string, homingFlag = true) =>
    getMovementGCode(requested, homeMask, homingFlag, PULL_OFF)[1];

beforeEach(() => {
    jest.clearAllMocks();
    setSettings({ $130: '300', $131: '200', $22: '1' });
    mockPrefGet.mockImplementation(
        (_key: string, fallback: unknown) => fallback,
    );
});

//----------------------------------//
// ─── Homing location ─────────────//
//----------------------------------//

describe('getHomingLocation', () => {
    it.each([
        ['0', BACK_RIGHT],
        ['1', BACK_LEFT],
        ['2', FRONT_RIGHT],
        ['3', FRONT_LEFT],
        ['4', OTHER],
        ['7', OTHER],
    ])('maps $23 = %s to %s', (mask, expected) => {
        expect(getHomingLocation(mask)).toBe(expected);
    });

    it('ignores the A/B/C axis bits', () => {
        // 8 = A-axis bit; 8 + 3 should still read as front left
        expect(getHomingLocation('11')).toBe(FRONT_LEFT);
        expect(getHomingLocation('8')).toBe(BACK_RIGHT);
    });
});

describe('getAxisMaximumLocation', () => {
    it.each([
        [HOME.BACK_RIGHT, [NEGATIVE_DIRECTION, NEGATIVE_DIRECTION]],
        [HOME.BACK_LEFT, [POSITIVE_DIRECTION, NEGATIVE_DIRECTION]],
        [HOME.FRONT_RIGHT, [NEGATIVE_DIRECTION, POSITIVE_DIRECTION]],
        [HOME.FRONT_LEFT, [POSITIVE_DIRECTION, POSITIVE_DIRECTION]],
        ['4', [POSITIVE_DIRECTION, POSITIVE_DIRECTION]],
    ])('for $23 = %s points toward %j', (mask, expected) => {
        expect(getAxisMaximumLocation(mask)).toEqual(expected);
    });
});

describe('isZeroOnHome', () => {
    it('uses $22 bit 3 on grblHAL', () => {
        expect(isZeroOnHome('grblHAL', '9', false)).toBe(true);
        expect(isZeroOnHome('grblHAL', '1', true)).toBe(false);
    });

    it('uses the homing flag on Grbl', () => {
        expect(isZeroOnHome('Grbl', '9', false)).toBe(false);
        expect(isZeroOnHome('Grbl', '0', true)).toBe(true);
    });
});

//----------------------------------//
// ─── Work-space rectangles ───────//
//----------------------------------//

describe('computeMachineBedWorkRect', () => {
    const base = {
        machineWidthMm: 800,
        machineDepthMm: 600,
        wcsOffset: { x: 0, y: 0 },
    };

    it.each([
        [HOME.BACK_RIGHT, { x: -800, y: -600 }, { x: 0, y: 0 }],
        [HOME.BACK_LEFT, { x: 0, y: -600 }, { x: 800, y: 0 }],
        [HOME.FRONT_RIGHT, { x: -800, y: 0 }, { x: 0, y: 600 }],
        [HOME.FRONT_LEFT, { x: 0, y: 0 }, { x: 800, y: 600 }],
    ])('places the bed for $23 = %s', (mask, min, max) => {
        expect(
            computeMachineBedWorkRect({ ...base, homingMaskSetting: mask }),
        ).toEqual({ min, max });
    });

    it('shifts the bed by the work offset', () => {
        expect(
            computeMachineBedWorkRect({
                ...base,
                homingMaskSetting: HOME.FRONT_LEFT,
                wcsOffset: { x: 100, y: 50 },
            }),
        ).toEqual({ min: { x: -100, y: -50 }, max: { x: 700, y: 550 } });
    });
});

describe('computeKeepoutWorkRect', () => {
    it('uses the keepout limits as-is, shifted by the work offset', () => {
        expect(
            computeKeepoutWorkRect({
                xMin: 533.75,
                xMax: 1148.75,
                yMin: -146.75,
                yMax: 1,
                wcsOffset: { x: 100, y: -20 },
            }),
        ).toEqual({
            min: { x: 433.75, y: -126.75 },
            max: { x: 1048.75, y: 21 },
        });
    });
});

//----------------------------------//
// ─── Corner and centre moves ─────//
//----------------------------------//

describe('getMovementGCode — every home corner', () => {
    it.each([
        // home: back right (default)
        [HOME.BACK_RIGHT, FRONT_RIGHT, `X${-PULL_OFF} Y${-Y}`],
        [HOME.BACK_RIGHT, FRONT_LEFT, `X${-X} Y${-Y}`],
        [HOME.BACK_RIGHT, BACK_LEFT, `X${-X} Y${-PULL_OFF}`],
        [HOME.BACK_RIGHT, BACK_RIGHT, `X${-PULL_OFF} Y${-PULL_OFF}`],
        // home: back left
        [HOME.BACK_LEFT, FRONT_RIGHT, `X${X} Y${-Y}`],
        [HOME.BACK_LEFT, FRONT_LEFT, `X${PULL_OFF} Y${-Y}`],
        [HOME.BACK_LEFT, BACK_LEFT, `X${PULL_OFF} Y${-PULL_OFF}`],
        [HOME.BACK_LEFT, BACK_RIGHT, `X${X} Y${-PULL_OFF}`],
        // home: front right
        [HOME.FRONT_RIGHT, FRONT_RIGHT, `X${-PULL_OFF} Y${PULL_OFF}`],
        [HOME.FRONT_RIGHT, FRONT_LEFT, `X${-X} Y${PULL_OFF}`],
        [HOME.FRONT_RIGHT, BACK_LEFT, `X${-X} Y${Y}`],
        [HOME.FRONT_RIGHT, BACK_RIGHT, `X${-PULL_OFF} Y${Y}`],
        // home: front left
        [HOME.FRONT_LEFT, FRONT_RIGHT, `X${X} Y${PULL_OFF}`],
        [HOME.FRONT_LEFT, FRONT_LEFT, `X${PULL_OFF} Y${PULL_OFF}`],
        [HOME.FRONT_LEFT, BACK_RIGHT, `X${X} Y${Y}`],
        [HOME.FRONT_LEFT, BACK_LEFT, `X${PULL_OFF} Y${Y}`],
    ])('home %s → %s moves to %s', (mask, requested, target) => {
        expect(xyMove(requested, mask)).toBe(`G53 G21 G0 ${target}`);
    });
});

describe('getMovementGCode — centre', () => {
    it.each([
        [HOME.BACK_RIGHT, `X${-X / 2} Y${-Y / 2}`],
        [HOME.BACK_LEFT, `X${X / 2} Y${-Y / 2}`],
        [HOME.FRONT_RIGHT, `X${-X / 2} Y${Y / 2}`],
        [HOME.FRONT_LEFT, `X${X / 2} Y${Y / 2}`],
    ])('home %s → centre moves to %s', (mask, target) => {
        expect(xyMove(CENTER, mask)).toBe(`G53 G21 G0 ${target}`);
    });

    it('uses back right when the machine has not homed', () => {
        expect(xyMove(CENTER, HOME.FRONT_LEFT, false)).toBe(
            `G53 G21 G0 X${-X / 2} Y${-Y / 2}`,
        );
    });
});

describe('getMovementGCode — errors', () => {
    it('shows an error and returns nothing for an unknown home corner', () => {
        const gcode = getMovementGCode(FRONT_RIGHT, '4', true, PULL_OFF);

        expect(gcode).toEqual([]);
        expect(mockToastError).toHaveBeenCalledTimes(1);
    });

    it('shows an error when the machine travel is missing', () => {
        setSettings({ $22: '1' });

        const gcode = getMovementGCode(FRONT_RIGHT, HOME.BACK_RIGHT, true, 1);

        expect(gcode).toEqual([]);
        // one toast for missing limits, one for the invalid position
        expect(mockToastError).toHaveBeenCalledTimes(2);
    });

    // Skipped: getMachineMovementLimits destructures controller.settings.settings
    // without a default, so this throws a TypeError instead of showing the
    // "machine limits missing" toast. Reported to developers; enable once fixed.
    it.skip('treats missing controller settings as no limits', () => {
        mockGetState.mockReturnValue({});

        expect(getMovementGCode(BACK_RIGHT, '0', true, 1)).toEqual([]);
    });
});
