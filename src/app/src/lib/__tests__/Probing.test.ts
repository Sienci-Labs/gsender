/**
 * Tests for app/lib/Probing
 *
 * Probing.ts builds the G-code that physically moves the machine during
 * probing, so these tests pin down the generated commands for each
 * touch plate, probe type, axis selection and corner direction.
 */

import {
    BL,
    BR,
    get3AxisAutoDiameterRoutine,
    get3AxisAutoRoutine,
    get3AxisAutoTipRoutine,
    get3AxisBitZeroRoutine,
    get3AxisStandardRoutine,
    getNextDirection,
    getPreamble,
    getProbeCode,
    getProbeDirections,
    getSingleAxisStandardRoutine,
    probeDirections,
    TL,
    TR,
} from 'app/lib/Probing';
import { getZDownTravel } from 'app/lib/SoftLimits';

jest.mock('app/lib/SoftLimits', () => ({
    getZDownTravel: jest.fn(),
}));

const mockGetZDownTravel = getZDownTravel as jest.Mock;

type Axes = { x: boolean; y: boolean; z: boolean };

const XYZ: Axes = { x: true, y: true, z: true };
const XY: Axes = { x: true, y: true, z: false };
const Z_ONLY: Axes = { x: false, y: false, z: true };
const X_ONLY: Axes = { x: true, y: false, z: false };
const Y_ONLY: Axes = { x: false, y: true, z: false };
const NONE: Axes = { x: false, y: false, z: false };

// Builds a full ProbingOptions object; override only what a test needs.
const makeOptions = (overrides: Record<string, any> = {}): any => ({
    modal: '21',
    units: 'mm',
    toolDiameter: 6.35,
    tipDiameter3D: 2,
    zRetractNormal: 4,
    zRetractAuto: 4,
    xyRetract3D: 10,
    retract: 2,
    axes: { ...XYZ },
    probeDistances: { x: 30, y: 30, z: 30 },
    probeFast: 150,
    probeSlow: 75,
    zThickness: {
        standardBlock: 15,
        autoZero: 5,
        zProbe: 10,
        probe3D: 7,
        bitZero: 0,
        bitZeroZOnly: 0,
    },
    xyThickness: 10,
    probeMovementSpeed: 0,
    probeMovementSpeedAuto: 0,
    firmware: 'Grbl',
    $13: '0',
    plateType: 'Standard Block',
    probeType: 'Diameter',
    homingEnabled: false,
    direction: BL,
    ...overrides,
});

// Returns the value assigned to a %NAME=value line in the preamble.
const variable = (code: string[], name: string): string | undefined => {
    const line = code.find((l) => l.startsWith(`%${name}=`));
    return line?.slice(name.length + 2);
};

beforeEach(() => {
    jest.clearAllMocks();
});

//----------------------------------//
// ─── Directions ──────────────────//
//----------------------------------//

describe('probe directions', () => {
    it('lists the four corners clockwise from bottom left', () => {
        expect(probeDirections).toEqual([BL, TL, TR, BR]);
        expect([BL, TL, TR, BR]).toEqual([0, 1, 2, 3]);
    });

    it.each([
        [BL, [1, 1]],
        [TL, [1, -1]],
        [TR, [-1, -1]],
        [BR, [-1, 1]],
    ])('getProbeDirections(%s) returns %j', (corner, expected) => {
        expect(getProbeDirections(corner as any)).toEqual(expected);
    });

    it('getProbeDirections returns [0, 0] for an unknown corner', () => {
        expect(getProbeDirections(7 as any)).toEqual([0, 0]);
    });

    it.each([
        [BL, TL],
        [TL, TR],
        [TR, BR],
        [BR, BL],
    ])('getNextDirection(%s) returns %s', (current, next) => {
        expect(getNextDirection(current as any)).toBe(next);
    });

    it('getNextDirection handles a direction passed as a string', () => {
        expect(getNextDirection('1' as any)).toBe(2);
    });
});

//----------------------------------//
// ─── Preamble ────────────────────//
//----------------------------------//

describe('getPreamble', () => {
    const preambleOptions = (overrides: Record<string, any> = {}) =>
        makeOptions({
            xRetractModifier: -1,
            yRetractModifier: -1,
            xProbeDistance: 30,
            yProbeDistance: 30,
            zProbeDistance: -30,
            xThickness: -13.175,
            yThickness: -13.175,
            xRetract: -2,
            yRetract: -2,
            zRetract: 2,
            xyPositionAdjust: 15.175,
            zPositionAdjust: 17,
            ...overrides,
        });

    it('sets up all probing variables in order', () => {
        const code = getPreamble(preambleOptions({ probeMovementSpeed: 500 }));

        expect(code).toEqual([
            '; Initial Probe setup',
            '%UNITS=modal.units',
            '%Z_ADJUST=17',
            '%X_ADJUST=15.175',
            '%Y_ADJUST=15.175',
            '%X_PROBE_DISTANCE=30',
            '%Y_PROBE_DISTANCE=30',
            '%Z_PROBE_DISTANCE=-30',
            '%PROBE_FAST_FEED=150',
            '%PROBE_SLOW_FEED=75',
            '%X_RETRACT_DISTANCE=-2',
            '%Y_RETRACT_DISTANCE=-2',
            '%Z_RETRACT_DISTANCE=2',
            '%Z_RETRACT_FINAL=4',
            '%Z_THICKNESS=15',
            '%X_THICKNESS=-13.175',
            '%Y_THICKNESS=-13.175',
            '%PROBE_DELAY=0.15',
            '%Y_RETRACT_DIRECTION=-1',
            '%X_RETRACT_DIRECTION=-1',
            '%PROBE_MOVE_FEED=500',
            'G10 L20 P0 X0Y0Z0',
            'G91 G21',
        ]);
    });

    it('uses a shorter probe delay on grblHAL', () => {
        const code = getPreamble(preambleOptions({ firmware: 'grblHAL' }));
        expect(variable(code, 'PROBE_DELAY')).toBe('0.05');
    });

    it.each([
        ['Standard Block', '15'],
        ['Z Probe', '10'],
        ['3D Probe', '7'],
    ])('uses the right Z thickness for a %s', (plateType, expected) => {
        const code = getPreamble(preambleOptions({ plateType }));
        expect(variable(code, 'Z_THICKNESS')).toBe(expected);
    });

    it('only zeroes the selected axes', () => {
        const code = getPreamble(
            preambleOptions({ axes: { x: true, y: false, z: true } }),
        );
        expect(code).toContain('G10 L20 P0 X0Z0');
    });

    it('defaults the probe move feed to 0', () => {
        const options = preambleOptions();
        delete options.probeMovementSpeed;
        expect(variable(getPreamble(options), 'PROBE_MOVE_FEED')).toBe('0');
    });

    it('does not check soft limits when homing is disabled', () => {
        getPreamble(preambleOptions({ homingEnabled: false }));
        expect(mockGetZDownTravel).not.toHaveBeenCalled();
    });

    it('limits the Z probe distance to the soft limit when homing is enabled', () => {
        mockGetZDownTravel.mockReturnValue(12);

        const code = getPreamble(preambleOptions({ homingEnabled: true }));

        expect(mockGetZDownTravel).toHaveBeenCalledWith(30);
        expect(variable(code, 'Z_PROBE_DISTANCE')).toBe('-12');
    });
});

//----------------------------------//
// ─── Single axis routine ─────────//
//----------------------------------//

describe('getSingleAxisStandardRoutine', () => {
    it('builds a fast probe, retract, slow probe and zero for an axis', () => {
        expect(getSingleAxisStandardRoutine('x' as any)).toEqual([
            '; X-probe',
            'G38.2 X[X_PROBE_DISTANCE] F[PROBE_FAST_FEED]',
            'G91 G0 X[X_RETRACT_DISTANCE]',
            '%retractSign=Math.sign(X_RETRACT_DISTANCE)',
            'G38.2 X[(Math.abs(X_RETRACT_DISTANCE) + 1) * (retractSign * -1)] F[PROBE_SLOW_FEED]',
            'G4 P[PROBE_DELAY]',
            'G10 L20 P0 X[X_THICKNESS]',
            'G91 G0 X[X_RETRACT_DISTANCE]',
        ]);
    });

    it('retracts by the axis retract distance by default', () => {
        const code = getSingleAxisStandardRoutine('Z' as any);
        expect(code[code.length - 1]).toBe('G91 G0 Z[Z_RETRACT_DISTANCE]');
    });

    it('uses the final Z retract when asked', () => {
        const code = getSingleAxisStandardRoutine('Z' as any, true);
        expect(code[code.length - 1]).toBe('G91 G0 Z[Z_RETRACT_FINAL]');
    });
});

//----------------------------------//
// ─── Standard routine ────────────//
//----------------------------------//

describe('get3AxisStandardRoutine', () => {
    const routineOptions = (overrides: Record<string, any> = {}) =>
        makeOptions({
            xRetractModifier: -1,
            yRetractModifier: -1,
            xProbeDistance: 30,
            yProbeDistance: 30,
            zProbeDistance: -30,
            xThickness: -13.175,
            yThickness: -13.175,
            xRetract: -2,
            yRetract: -2,
            zRetract: 2,
            xyPositionAdjust: 15.175,
            zPositionAdjust: 17,
            ...overrides,
        });

    it('probes Z, then X, then Y, and returns to X0Y0 for XYZ', () => {
        const code = get3AxisStandardRoutine(routineOptions());

        const zIndex = code.indexOf('; Z-probe');
        const xIndex = code.indexOf('; X-probe');
        const yIndex = code.indexOf('; Y-probe');

        expect(zIndex).toBeGreaterThan(-1);
        expect(xIndex).toBeGreaterThan(zIndex);
        expect(yIndex).toBeGreaterThan(xIndex);
        expect(code).toContain(
            'G91 G0 X[(X_ADJUST + 6) * X_RETRACT_DIRECTION]',
        );
        expect(code).toContain('G91 G0 Z-[Z_ADJUST]');
        expect(code).toContain(
            'G91 G0 Y[(Y_ADJUST + 6) * Y_RETRACT_DIRECTION]',
        );
        expect(code.slice(-2)).toEqual([
            'G91 G0 Z[Z_ADJUST + Z_RETRACT_FINAL]',
            'G90 G0 X0Y0',
        ]);
    });

    it('uses a feed move back to zero when a probe move speed is set', () => {
        const code = get3AxisStandardRoutine(
            routineOptions({ probeMovementSpeed: 500 }),
        );
        expect(code[code.length - 1]).toBe('G90 G1 X0Y0 F[PROBE_MOVE_FEED]');
    });

    it('converts the 6 mm position adjustment to inches in imperial', () => {
        const code = get3AxisStandardRoutine(routineOptions({ units: 'in' }));
        expect(code).toContain(
            'G91 G0 X[(X_ADJUST + 0.236) * X_RETRACT_DIRECTION]',
        );
    });

    it('moves into position for X first when Z is not probed (XY)', () => {
        const code = get3AxisStandardRoutine(routineOptions({ axes: XY }));

        expect(code).not.toContain('; Z-probe');
        const xIndex = code.indexOf('; X-probe');
        expect(code.slice(xIndex - 2, xIndex)).toEqual([
            'G91 G0 X[X_RETRACT_DISTANCE]',
            'G91 G0 Y[Y_ADJUST * -1 * Y_RETRACT_DIRECTION]',
        ]);
        expect(code).toContain('; Y-probe');
        expect(code).not.toContain('G90 G0 X0Y0');
    });

    it('returns nothing when axes is not an object', () => {
        expect(
            get3AxisStandardRoutine(routineOptions({ axes: 'invalid' })),
        ).toEqual([]);
    });
});

//----------------------------------//
// ─── AutoZero: Auto ──────────────//
//----------------------------------//

describe('get3AxisAutoRoutine', () => {
    const autoOptions = (overrides: Record<string, any> = {}) =>
        makeOptions({
            plateType: 'AutoZero',
            probeType: 'Auto',
            ...overrides,
        });

    it('probes XYZ and finds the centre of the plate', () => {
        const code = get3AxisAutoRoutine(autoOptions());

        expect(code[0]).toBe('; AZ Probe XYZ Auto - direction: 0');
        expect(code).toContain('%X_OFF = 22.5');
        expect(code).toContain('%Y_OFF = 22.5');
        expect(code).toContain('%Z_THICKNESS = 5');
        expect(code).toContain('%PROBE_DELAY=0.15');
        expect(code).toContain('G38.2 Z-25 F200');
        expect(code).toContain('G10 L20 P0 Z[Z_THICKNESS]');
        expect(code).toContain('%X_CENTER=((X_RIGHT - X_LEFT)/2)*-1');
        expect(code).toContain('%Y_CENTER = ((Y_TOP - Y_BOTTOM)/2) * -1');
        expect(code).toContain('G21 G10 L20 P0 X[X_OFF] Y[Y_OFF]');
        expect(code.slice(-2)).toEqual(['G21 G90 G0 X0 Y0', 'G21 G0 G90 Z4']);
    });

    it.each([
        [BL, '22.5', '22.5'],
        [TL, '22.5', '-22.5'],
        [TR, '-22.5', '-22.5'],
        [BR, '-22.5', '22.5'],
    ])('uses the right plate offsets for direction %s', (direction, x, y) => {
        const code = get3AxisAutoRoutine(autoOptions({ direction }));
        expect(code).toContain(`%X_OFF = ${x}`);
        expect(code).toContain(`%Y_OFF = ${y}`);
    });

    it('prefixes centring moves with G20 when $13 reports inches', () => {
        const code = get3AxisAutoRoutine(autoOptions({ $13: '1' }));
        expect(code).toContain('G20 G91 G0 X[X_CENTER]');
        expect(code).toContain('G20 G0 Y[Y_CENTER]');
    });

    it('has no unit prefix on centring moves when $13 is metric', () => {
        const code = get3AxisAutoRoutine(autoOptions({ $13: '0' }));
        expect(code).toContain(' G91 G0 X[X_CENTER]');
    });

    it('uses a feed move back to zero when a probe move speed is set', () => {
        const code = get3AxisAutoRoutine(
            autoOptions({ probeMovementSpeedAuto: 800 }),
        );
        expect(code).toContain('%PROBE_MOVE_FEED=800');
        expect(code).toContain('G21 G90 G1 X0 Y0 F[PROBE_MOVE_FEED]');
    });

    it('limits the first Z probe to the soft limit when homing is enabled', () => {
        mockGetZDownTravel.mockReturnValue(18);

        const code = get3AxisAutoRoutine(autoOptions({ homingEnabled: true }));

        expect(mockGetZDownTravel).toHaveBeenCalledWith(25);
        expect(code).toContain('G38.2 Z-18 F200');
    });

    it('uses a shorter probe delay on grblHAL', () => {
        const code = get3AxisAutoRoutine(autoOptions({ firmware: 'grblHAL' }));
        expect(code).toContain('%PROBE_DELAY=0.05');
    });

    it('probes XY without setting Z', () => {
        const code = get3AxisAutoRoutine(autoOptions({ axes: XY }));

        expect(code[0]).toBe('; AZ Probe XY Auto');
        expect(code).not.toContain('G10 L20 P0 Z[Z_THICKNESS]');
        expect(code).toContain(' G10 L20 P0 X[posx/2]');
        expect(code).toContain(' G10 L20 P0 Y[posy/2]');
        expect(code[code.length - 1]).toBe('G21 G90 G0 X0 Y0');
    });

    it('probes Z only and retracts by the AutoZero retract', () => {
        const code = get3AxisAutoRoutine(autoOptions({ axes: Z_ONLY }));

        expect(code).toEqual([
            '; AZ Probe Z Auto',
            '%Z_THICKNESS = 5',
            '%PROBE_DELAY=0.15',
            'G21 G91',
            'G38.2 Z-25 F200',
            'G21 G91 G0 Z2',
            'G38.2 Z-5 F75',
            'G4 P[PROBE_DELAY]',
            'G10 L20 P0 Z[Z_THICKNESS]',
            'G4 P[PROBE_DELAY]',
            'G21 G91 G0 Z4',
        ]);
    });

    it('probes X only', () => {
        const code = get3AxisAutoRoutine(autoOptions({ axes: X_ONLY }));

        expect(code[0]).toBe('; AZ Probe X Auto');
        expect(code).toContain('G10 L20 P0 X[X_OFF]');
        expect(code.some((l) => /G38\.2 Y|G0 Y|L20 P0 Y/.test(l))).toBe(false);
    });

    it('probes Y only', () => {
        const code = get3AxisAutoRoutine(autoOptions({ axes: Y_ONLY }));

        expect(code[0]).toBe('; AZ Probe Y Auto');
        expect(code).toContain('G10 L20 P0 Y[Y_OFF]');
        expect(code.some((l) => l.includes('G38.2 X'))).toBe(false);
    });

    it('returns nothing when no axis is selected', () => {
        expect(get3AxisAutoRoutine(autoOptions({ axes: NONE }))).toEqual([]);
    });
});

//----------------------------------//
// ─── AutoZero: Tip ───────────────//
//----------------------------------//

describe('get3AxisAutoTipRoutine', () => {
    const tipOptions = (overrides: Record<string, any> = {}) =>
        makeOptions({
            plateType: 'AutoZero',
            probeType: 'Tip',
            ...overrides,
        });

    it('probes XYZ with the smaller tip moves', () => {
        const code = get3AxisAutoTipRoutine(tipOptions());

        expect(code[0]).toBe('; AZ Probe XYZ Tip');
        expect(code).toContain('G21 G91 G0 Z0.5');
        expect(code).toContain('G21 G91 G0 X-3');
        expect(code).toContain('G38.2 X15 F150');
        expect(code).toContain('G21 G10 L20 P0 X[X_OFF] Y[Y_OFF]');
        expect(code[code.length - 1]).toBe('G21 G0 G90 Z4');
    });

    it('probes XY', () => {
        const code = get3AxisAutoTipRoutine(tipOptions({ axes: XY }));
        expect(code[0]).toBe('; AZ Probe XY Tip');
        expect(code).not.toContain('G10 L20 P0 Z[Z_THICKNESS]');
    });

    it.each([
        [Z_ONLY, 'Z'],
        [X_ONLY, 'X'],
        [Y_ONLY, 'Y'],
    ])('builds a routine for a single axis (%j)', (axes) => {
        const code = get3AxisAutoTipRoutine(tipOptions({ axes }));
        expect(code.length).toBeGreaterThan(0);
        expect(code[0]).toMatch(/^; AZ Probe/);
    });

    it('limits the first Z probe to the soft limit when homing is enabled', () => {
        mockGetZDownTravel.mockReturnValue(10);
        const code = get3AxisAutoTipRoutine(
            tipOptions({ homingEnabled: true }),
        );
        expect(code).toContain('G38.2 Z-10 F200');
    });

    it('prefixes centring moves with G20 when $13 reports inches', () => {
        const code = get3AxisAutoTipRoutine(tipOptions({ $13: '1' }));
        expect(code).toContain('G20 G91 G0 X[X_CENTER]');
    });

    it('returns nothing when no axis is selected', () => {
        expect(get3AxisAutoTipRoutine(tipOptions({ axes: NONE }))).toEqual([]);
    });
});

//----------------------------------//
// ─── AutoZero: Diameter ──────────//
//----------------------------------//

describe('get3AxisAutoDiameterRoutine', () => {
    const diameterOptions = (overrides: Record<string, any> = {}) =>
        makeOptions({
            plateType: 'AutoZero',
            probeType: 'Diameter',
            toolDiameter: 6,
            ...overrides,
        });

    it('compensates the X/Y zero for the tool radius (metric)', () => {
        const code = get3AxisAutoDiameterRoutine(diameterOptions());

        expect(code[0]).toBe('; AZ Probe XYZ specific dia');
        // 22.5 - (6 / 2) = 19.5
        expect(code).toContain('G21 G10 L20 P0 X19.5');
        expect(code).toContain('G21 G10 L20 P0 Y19.5');
        expect(code[code.length - 1]).toBe('G21 G90 G0 Z4');
    });

    it('converts an imperial tool diameter to mm before compensating', () => {
        const code = get3AxisAutoDiameterRoutine(
            diameterOptions({ units: 'in', toolDiameter: 0.25 }),
        );
        // 0.25 in = 6.35 mm, so 22.5 - 3.175 = 19.325
        expect(code).toContain('G21 G10 L20 P0 X19.325');
    });

    it('probes XY', () => {
        const code = get3AxisAutoDiameterRoutine(diameterOptions({ axes: XY }));
        expect(code[0]).toBe('; AZ Probe XY specific dia');
        expect(code[code.length - 1]).toBe('G21 G90 G0 X0 Y0');
    });

    it('probes Z only', () => {
        const code = get3AxisAutoDiameterRoutine(
            diameterOptions({ axes: Z_ONLY }),
        );
        expect(code[0]).toBe('; AZ Probe Z specific dia');
        expect(code[code.length - 1]).toBe('G21 G91 G0 Z4');
    });

    it('probes X only', () => {
        const code = get3AxisAutoDiameterRoutine(
            diameterOptions({ axes: X_ONLY }),
        );
        expect(code[0]).toBe('; AZ Probe X specific dia');
        expect(code).toContain('G21 G10 L20 P0 X19.5');
    });

    it('probes Y only', () => {
        const code = get3AxisAutoDiameterRoutine(
            diameterOptions({ axes: Y_ONLY }),
        );
        expect(code[0]).toBe('; AZ Probe Y specific dia');
        expect(code).toContain('G21 G10 L20 P0 Y19.5');
    });

    it('limits the first Z probe to the soft limit when homing is enabled', () => {
        mockGetZDownTravel.mockReturnValue(9);
        const code = get3AxisAutoDiameterRoutine(
            diameterOptions({ homingEnabled: true }),
        );
        expect(mockGetZDownTravel).toHaveBeenCalledWith(25);
        expect(code).toContain('G38.2 Z-9 F200');
    });

    it('uses a feed move back to zero when a probe move speed is set', () => {
        const code = get3AxisAutoDiameterRoutine(
            diameterOptions({ probeMovementSpeedAuto: 600 }),
        );
        expect(code).toContain('G21 G90 G1 X0 Y0 F[PROBE_MOVE_FEED]');
    });

    it('returns nothing when no axis is selected', () => {
        expect(
            get3AxisAutoDiameterRoutine(diameterOptions({ axes: NONE })),
        ).toEqual([]);
    });
});

//----------------------------------//
// ─── BitZero ─────────────────────//
//----------------------------------//

describe('get3AxisBitZeroRoutine', () => {
    const bitZeroOptions = (overrides: Record<string, any> = {}) =>
        makeOptions({ plateType: 'BitZero', ...overrides });

    it('probes the bore for XYZ using the default BitZero thickness', () => {
        const code = get3AxisBitZeroRoutine(bitZeroOptions());

        expect(code[0]).toBe('; BitZero V2 Probe XYZ');
        expect(code).toContain('%BORE_DIAMETER=15');
        expect(code).toContain('%INSET_THICKNESS=13');
        expect(code).toContain('%SAFE_HEIGHT=15');
        expect(code).toContain('M5');
        expect(code).toContain('G10 L20 P0 X0');
        expect(code).toContain('G10 L20 P0 Y0');
        expect(code).toContain('G10 L20 P0 Z[INSET_THICKNESS]');
    });

    it('uses the configured BitZero thickness when set', () => {
        const code = get3AxisBitZeroRoutine(
            bitZeroOptions({
                zThickness: { ...makeOptions().zThickness, bitZero: 12 },
            }),
        );
        expect(code).toContain('%INSET_THICKNESS=12');
    });

    it.each([
        [BL, '1', '1'],
        [TL, '1', '-1'],
        [TR, '-1', '-1'],
        [BR, '-1', '1'],
    ])('moves diagonally the right way for direction %s', (direction, x, y) => {
        const code = get3AxisBitZeroRoutine(bitZeroOptions({ direction }));
        expect(code).toContain(`%X_MOD=${x}`);
        expect(code).toContain(`%Y_MOD=${y}`);
    });

    it('defaults to bottom left when no direction is given', () => {
        const options = bitZeroOptions();
        delete options.direction;
        const code = get3AxisBitZeroRoutine(options);
        expect(code).toContain('%X_MOD=1');
        expect(code).toContain('%Y_MOD=1');
    });

    it('probes XY', () => {
        const code = get3AxisBitZeroRoutine(bitZeroOptions({ axes: XY }));
        expect(code[0]).toBe('; BitZero V2 Probe XY');
        expect(code).not.toContain('G10 L20 P0 Z[INSET_THICKNESS]');
    });

    it('probes Z only using the Z-only thickness', () => {
        const code = get3AxisBitZeroRoutine(bitZeroOptions({ axes: Z_ONLY }));
        expect(code[0]).toBe('; BitZero V2 Probe Z');
        expect(code).toContain('%PROBE_THICKNESS=15.5');
        expect(code).toContain('G10 L20 P0 Z[PROBE_THICKNESS]');
    });

    it('uses the configured Z-only thickness when set', () => {
        const code = get3AxisBitZeroRoutine(
            bitZeroOptions({
                axes: Z_ONLY,
                zThickness: { ...makeOptions().zThickness, bitZeroZOnly: 14 },
            }),
        );
        expect(code).toContain('%PROBE_THICKNESS=14');
    });

    it('probes X only', () => {
        const code = get3AxisBitZeroRoutine(bitZeroOptions({ axes: X_ONLY }));
        expect(code[0]).toBe('; BitZero V2 Probe X');
    });

    it('probes Y only and goes to work zero Y', () => {
        const code = get3AxisBitZeroRoutine(bitZeroOptions({ axes: Y_ONLY }));
        expect(code[0]).toBe('; BitZero V2 Probe Y');
        expect(code[code.length - 1]).toBe(' G0 Y0');
    });

    it('prefixes moves with G20 when $13 reports inches', () => {
        const code = get3AxisBitZeroRoutine(
            bitZeroOptions({ axes: Y_ONLY, $13: '1' }),
        );
        expect(code[code.length - 1]).toBe('G20 G0 Y0');
    });

    it('uses a shorter probe delay on grblHAL', () => {
        const code = get3AxisBitZeroRoutine(
            bitZeroOptions({ firmware: 'grblHAL' }),
        );
        expect(code).toContain('%PROBE_DELAY=0.05');
    });

    it('returns nothing when no axis is selected', () => {
        expect(get3AxisBitZeroRoutine(bitZeroOptions({ axes: NONE }))).toEqual(
            [],
        );
    });
});

//----------------------------------//
// ─── getProbeCode (dispatcher) ───//
//----------------------------------//

describe('getProbeCode', () => {
    it.each([
        ['Auto', '; AZ Probe XYZ Auto - direction: 0'],
        ['Tip', '; AZ Probe XYZ Tip'],
        ['Diameter', '; AZ Probe XYZ specific dia'],
    ])('uses the AutoZero %s routine', (probeType, firstLine) => {
        const code = getProbeCode(
            makeOptions({ plateType: 'AutoZero', probeType }),
        );
        expect(code[0]).toBe(firstLine);
    });

    it('passes the direction to the AutoZero routine', () => {
        const code = getProbeCode(
            makeOptions({ plateType: 'AutoZero', probeType: 'Auto' }),
            TR,
        );
        expect(code[0]).toBe('; AZ Probe XYZ Auto - direction: 2');
        expect(code).toContain('%X_OFF = -22.5');
    });

    it('uses the BitZero routine for a BitZero plate', () => {
        const code = getProbeCode(makeOptions({ plateType: 'BitZero' }), BR);
        expect(code[0]).toBe('; BitZero V2 Probe XYZ');
        expect(code).toContain('%X_MOD=-1');
    });

    describe('standard block', () => {
        it('compensates X/Y thickness for the tool radius (bottom left)', () => {
            // tool 6.35 → radius 3.175; -(3.175 + 10) = -13.175
            const code = getProbeCode(makeOptions(), BL);

            expect(variable(code, 'X_THICKNESS')).toBe('-13.175');
            expect(variable(code, 'Y_THICKNESS')).toBe('-13.175');
            expect(variable(code, 'X_PROBE_DISTANCE')).toBe('30');
            expect(variable(code, 'Y_PROBE_DISTANCE')).toBe('30');
            expect(variable(code, 'Z_PROBE_DISTANCE')).toBe('-30');
            expect(variable(code, 'X_RETRACT_DISTANCE')).toBe('-2');
            expect(variable(code, 'Y_RETRACT_DISTANCE')).toBe('-2');
            expect(variable(code, 'Z_RETRACT_DISTANCE')).toBe('2');
            expect(variable(code, 'X_RETRACT_DIRECTION')).toBe('-1');
            expect(variable(code, 'Y_RETRACT_DIRECTION')).toBe('-1');
            // xyThickness + retract + radius = 10 + 2 + 3.175
            expect(variable(code, 'X_ADJUST')).toBe('15.175');
            // retract + block thickness = 2 + 15
            expect(variable(code, 'Z_ADJUST')).toBe('17');
        });

        it('flips the X/Y probe and retract directions for top right', () => {
            const code = getProbeCode(makeOptions(), TR);

            expect(variable(code, 'X_PROBE_DISTANCE')).toBe('-30');
            expect(variable(code, 'Y_PROBE_DISTANCE')).toBe('-30');
            expect(variable(code, 'X_RETRACT_DISTANCE')).toBe('2');
            expect(variable(code, 'Y_RETRACT_DISTANCE')).toBe('2');
            expect(variable(code, 'X_THICKNESS')).toBe('13.175');
            expect(variable(code, 'Y_THICKNESS')).toBe('13.175');
        });

        it('probes Z only and retracts by the final Z retract', () => {
            const code = getProbeCode(makeOptions({ axes: Z_ONLY }));

            expect(code[0]).toBe('; Initial Probe setup');
            expect(code).toContain('; Z-probe');
            expect(code[code.length - 1]).toBe('G91 G0 Z[Z_RETRACT_FINAL]');
            expect(code).not.toContain('; X-probe');
        });

        it('probes X only', () => {
            const code = getProbeCode(makeOptions({ axes: X_ONLY }));
            expect(code).toContain('; X-probe');
            expect(code).not.toContain('; Y-probe');
        });

        it('probes Y only', () => {
            const code = getProbeCode(makeOptions({ axes: Y_ONLY }));
            expect(code).toContain('; Y-probe');
            expect(code).not.toContain('; X-probe');
        });

        it('probes XY', () => {
            const code = getProbeCode(makeOptions({ axes: XY }));
            expect(code).toContain('; X-probe');
            expect(code).toContain('; Y-probe');
            expect(code).not.toContain('; Z-probe');
        });

        it('returns nothing when no axis is selected', () => {
            expect(getProbeCode(makeOptions({ axes: NONE }))).toEqual([]);
        });
    });

    describe('3D probe', () => {
        it('uses the tip diameter and no plate thickness for X/Y', () => {
            // tip 2 → radius 1; xyThickness ignored → -1
            const code = getProbeCode(
                makeOptions({ plateType: '3D Probe' }),
                BL,
            );

            expect(variable(code, 'X_THICKNESS')).toBe('-1');
            expect(variable(code, 'Y_THICKNESS')).toBe('-1');
            // xyRetract3D + retract + radius = 10 + 2 + 1
            expect(variable(code, 'X_ADJUST')).toBe('13');
            // retract + probe3D thickness + 5 mm offset = 2 + 7 + 5
            expect(variable(code, 'Z_ADJUST')).toBe('14');
            expect(variable(code, 'Z_THICKNESS')).toBe('7');
        });

        it('converts the 5 mm Z offset to inches in imperial', () => {
            const code = getProbeCode(
                makeOptions({ plateType: '3D Probe', units: 'in' }),
                BL,
            );
            // 2 + 7 + 0.197
            expect(variable(code, 'Z_ADJUST')).toBe('9.197');
        });
    });

    it('uses the Z probe thickness for a Z Probe plate', () => {
        const code = getProbeCode(
            makeOptions({ plateType: 'Z Probe', axes: Z_ONLY }),
        );
        expect(variable(code, 'Z_THICKNESS')).toBe('10');
    });

    it('defaults to the bottom left direction', () => {
        const code = getProbeCode(makeOptions());
        expect(variable(code, 'X_PROBE_DISTANCE')).toBe('30');
        expect(variable(code, 'Y_PROBE_DISTANCE')).toBe('30');
    });
});
