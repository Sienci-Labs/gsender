/**
 * Tests for two small helpers in lib/
 *
 * - datetime: turns times into text, like "01:02:03", "05m 07s" or
 *   "02d 03h", for job time and stats. Also splits a date into
 *   ["2026-12-16", "14:30:00"].
 * - softLimitState: decides when to check the loaded file against the
 *   machine's soft limits. The check runs only when the warning is on,
 *   a file is loaded, the machine is connected and homed, soft limits
 *   ($20) and homing ($22) are on and the travel ($130-$132) is known.
 *   The actual limit maths is in softLimitCheck, which has its own tests.
 */

import {
    convertISOStringToDateAndTime,
    convertMillisecondsToTimeStamp,
    convertSecondsToDHMS,
    convertSecondsToTimeStamp,
} from 'app/lib/datetime';
import {
    isSoftLimitWarningEnabled,
    SOFT_LIMIT_WARNING_KEY,
    selectSoftLimitViolations,
} from 'app/lib/softLimitState';

// ─── Mocks ───────────────────────────────────────────────────────────
let mockWarningSetting: unknown = false;
jest.mock('app/store', () => ({
    __esModule: true,
    default: { get: jest.fn(() => mockWarningSetting) },
}));
const mockSettings = require('app/store').default;

// RapidPosition pulls in the whole app store, so only its bit helper is kept
jest.mock('app/features/DRO/utils/RapidPosition', () => ({
    isBitSetInNumber: (value: string, bit: number) =>
        (Number(value) & (1 << bit)) !== 0,
}));

jest.mock('app/lib/softLimitCheck', () => ({
    computeSoftLimitViolations: jest.fn(() => [{ axis: 'x' }]),
}));
const {
    computeSoftLimitViolations: mockCompute,
} = require('app/lib/softLimitCheck');

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;

beforeEach(() => {
    jest.clearAllMocks();
});

//----------------------------------//
// ─── convertMillisecondsToTimeStamp
//----------------------------------//

describe('convertMillisecondsToTimeStamp', () => {
    it.each([
        [0, '00:00:00'],
        [5 * SEC, '00:00:05'],
        [1 * HOUR + 2 * MIN + 3 * SEC, '01:02:03'],
        [23 * HOUR + 59 * MIN + 59 * SEC, '23:59:59'],
        [1500, '00:00:01'], // part seconds are dropped
    ])('%s ms is "%s"', (ms, text) => {
        expect(convertMillisecondsToTimeStamp(ms)).toBe(text);
    });

    it('shows days and hours from 24 hours up', () => {
        expect(convertMillisecondsToTimeStamp(24 * HOUR)).toBe('01d 00h');
        expect(convertMillisecondsToTimeStamp(51 * HOUR + 30 * MIN)).toBe(
            '02d 03h',
        );
    });

    it('shows "-" for a negative time', () => {
        expect(convertMillisecondsToTimeStamp(-1)).toBe('-');
    });

    describe('short form', () => {
        it.each([
            [2 * HOUR + 5 * MIN, '02hr 05m'],
            [5 * MIN + 7 * SEC, '05m 07s'],
            [9 * SEC, '09s'],
            [0, '00s'],
        ])('%s ms is "%s"', (ms, text) => {
            expect(convertMillisecondsToTimeStamp(ms, true)).toBe(text);
        });

        it('still uses days from 24 hours up', () => {
            expect(convertMillisecondsToTimeStamp(30 * HOUR, true)).toBe(
                '01d 06h',
            );
        });
    });
});

//----------------------------------//
// ─── convertSecondsToDHMS ────────//
//----------------------------------//

describe('convertSecondsToDHMS', () => {
    it.each([
        [0, [0, 0, 0, 0]],
        [59, [0, 0, 0, 59]],
        [3661, [0, 1, 1, 1]],
        [90061, [1, 1, 1, 1]], // 1 day, 1 hour, 1 minute, 1 second
        [61.9, [0, 0, 1, 1]], // part seconds are dropped
    ])('%s seconds is %j', (seconds, parts) => {
        expect(convertSecondsToDHMS(seconds)).toEqual(parts);
    });

    it('gives all zeros for a negative time', () => {
        expect(convertSecondsToDHMS(-5)).toEqual([0, 0, 0, 0]);
    });
});

//----------------------------------//
// ─── convertSecondsToTimeStamp ───//
//----------------------------------//

describe('convertSecondsToTimeStamp (time left in a job)', () => {
    it('shows the time left', () => {
        expect(convertSecondsToTimeStamp(125, 1000)).toBe('00:02:05');
    });

    it('shows "-" before the job starts', () => {
        expect(convertSecondsToTimeStamp(125, 0)).toBe('-');
    });

    it('shows "-" when the time is unknown', () => {
        expect(convertSecondsToTimeStamp(undefined as any, 1000)).toBe('-');
    });

    it.each([0, -3])('shows "Finishing Soon" at %s seconds', (seconds) => {
        expect(convertSecondsToTimeStamp(seconds, 1000)).toBe('Finishing Soon');
    });
});

//----------------------------------//
// ─── convertISOStringToDateAndTime
//----------------------------------//

describe('convertISOStringToDateAndTime', () => {
    it('splits a date into date and time', () => {
        // no "Z", so it is read as local time and the result does not
        // depend on the computer's time zone
        expect(convertISOStringToDateAndTime('2026-12-16T14:30:05')).toEqual([
            '2026-12-16',
            '14:30:05',
        ]);
    });

    it.each(['not a date', ''])('gives ["-", "-"] for "%s"', (text) => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        expect(convertISOStringToDateAndTime(text)).toEqual(['-', '-']);
        warn.mockRestore();
    });
});

//----------------------------------//
// ─── isSoftLimitWarningEnabled ───//
//----------------------------------//

describe('isSoftLimitWarningEnabled', () => {
    it('reads the visualizer setting, off by default', () => {
        mockWarningSetting = false;

        expect(isSoftLimitWarningEnabled()).toBe(false);
        expect(mockSettings.get).toHaveBeenCalledWith(
            'widgets.visualizer.showSoftLimitWarning',
            false,
        );
        expect(SOFT_LIMIT_WARNING_KEY).toBe(
            'widgets.visualizer.showSoftLimitWarning',
        );
    });

    it.each([
        [true, true],
        [1, true],
        [undefined, false],
    ])('setting %s gives %s', (value, result) => {
        mockWarningSetting = value;
        expect(isSoftLimitWarningEnabled()).toBe(result);
    });
});

//----------------------------------//
// ─── selectSoftLimitViolations ───//
//----------------------------------//

describe('selectSoftLimitViolations', () => {
    const BBOX = {
        min: { x: 0, y: 0, z: -10 },
        max: { x: 100, y: 50, z: 0 },
    };

    // A state where the check should run
    const readyState = (): any => ({
        connection: { isConnected: true },
        file: { fileLoaded: true, bbox: BBOX },
        controller: {
            type: 'Grbl',
            hasHomed: true,
            homingFlag: false,
            wco: { x: -400, y: -300, z: -5 },
            settings: {
                settings: {
                    $20: '1',
                    $22: '1',
                    $23: '3',
                    $130: '800',
                    $131: '600',
                    $132: '120',
                },
            },
        },
    });

    it('runs the check with the file box, offsets and travel', () => {
        const result = selectSoftLimitViolations(readyState(), true);

        expect(result).toEqual([{ axis: 'x' }]);
        expect(mockCompute).toHaveBeenCalledWith({
            bbox: BBOX,
            wco: { x: -400, y: -300, z: -5 },
            maxTravel: { x: 800, y: 600, z: 120 },
            homingDirMask: 3,
            forceSetOrigin: false,
        });
    });

    describe('skips the check (returns no warnings)', () => {
        const skipped = (change: (s: any) => void, enabled = true) => {
            const state = readyState();
            change(state);
            expect(selectSoftLimitViolations(state, enabled)).toEqual([]);
            expect(mockCompute).not.toHaveBeenCalled();
        };

        it('when the warning is off', () => skipped(() => {}, false));

        it('when not connected', () =>
            skipped((s) => {
                s.connection.isConnected = false;
            }));

        it('when no file is loaded', () =>
            skipped((s) => {
                s.file.fileLoaded = false;
            }));

        it('when the machine has not homed', () =>
            skipped((s) => {
                s.controller.hasHomed = false;
            }));

        it('when soft limits are off ($20=0)', () =>
            skipped((s) => {
                s.controller.settings.settings.$20 = '0';
            }));

        it('when homing is off ($22=0)', () =>
            skipped((s) => {
                s.controller.settings.settings.$22 = '0';
            }));

        it('when $22 is missing', () =>
            skipped((s) => {
                delete s.controller.settings.settings.$22;
            }));

        it.each(['$130', '$131', '$132'])('when %s is missing', (key) =>
            skipped((s) => {
                delete s.controller.settings.settings[key];
            }),
        );

        it('when the file has no box', () =>
            skipped((s) => {
                s.file.bbox = undefined;
            }));

        it('when the box has no max', () =>
            skipped((s) => {
                s.file.bbox = { min: BBOX.min };
            }));

        it('when there are no settings at all', () =>
            skipped((s) => {
                delete s.controller.settings;
            }));
    });

    describe('zero on home (forceSetOrigin)', () => {
        it('uses the homing flag on Grbl', () => {
            const state = readyState();
            state.controller.homingFlag = true;

            selectSoftLimitViolations(state, true);

            expect(mockCompute.mock.calls[0][0].forceSetOrigin).toBe(true);
        });

        it.each([
            ['9', true], // bit 3 set (8 + 1)
            ['1', false],
        ])('uses bit 3 of $22=%s on grblHAL', ($22, expected) => {
            const state = readyState();
            state.controller.type = 'grblHAL';
            state.controller.homingFlag = !expected; // ignored on grblHAL
            state.controller.settings.settings.$22 = $22;

            selectSoftLimitViolations(state, true);

            expect(mockCompute.mock.calls[0][0].forceSetOrigin).toBe(expected);
        });
    });

    it('uses zero offsets and mask when they are missing or bad', () => {
        const state = readyState();
        state.controller.wco = { x: 'oops', y: undefined };
        delete state.controller.settings.settings.$23;

        selectSoftLimitViolations(state, true);

        const args = mockCompute.mock.calls[0][0];
        expect(args.wco).toEqual({ x: 0, y: 0, z: 0 });
        expect(args.homingDirMask).toBe(0);
    });

    it('uses zero offsets when there is no wco at all', () => {
        const state = readyState();
        delete state.controller.wco;

        selectSoftLimitViolations(state, true);

        expect(mockCompute.mock.calls[0][0].wco).toEqual({ x: 0, y: 0, z: 0 });
    });
});
