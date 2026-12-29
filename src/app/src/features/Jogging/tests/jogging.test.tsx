import { convertValue } from '../utils/units';
import JogHelper from '../utils/jogHelper';
import controller from 'app/lib/controller';
import store from 'app/store';
import {
    stopContinuousJog,
    cancelJog,
    xPlusJog,
    xMinusJog,
    yPlusJog,
    yMinusJog,
    zPlusJog,
    zMinusJog,
    aPlusJog,
    aMinusJog,
    xPlusYPlus,
    xPlusYMinus,
    xMinusYPlus,
    xMinusYMinus,
} from '../utils/Jogging';

jest.mock('lodash', () => ({
    throttle: (fn: Function) => fn,
    map: (obj: object, fn: Function) =>
        Object.entries(obj).map(([k, v]) => fn(v, k)),
}));

jest.mock('app/lib/controller', () => ({
    command: jest.fn(),
    state: {},
}));

jest.mock('app/store', () => ({
    get: jest.fn(),
}));

// ─── convertValue

describe('convertValue', () => {
    it('returns same value when fromUnit and toUnit are both mm', () => {
        expect(convertValue(10, 'mm', 'mm')).toBe(10);
    });
    it('returns same value when fromUnit and toUnit are both in', () => {
        expect(convertValue(5, 'in', 'in')).toBe(5);
    });
    it('converts inches to mm correctly', () => {
        expect(convertValue(1, 'in', 'mm')).toBe(25.4);
    });
    it('converts 0 inches to 0 mm', () => {
        expect(convertValue(0, 'in', 'mm')).toBe(0);
    });
    it('converts mm to inches correctly', () => {
        expect(convertValue(25.4, 'mm', 'in')).toBe(1);
    });
    it('converts 0 mm to 0 inches', () => {
        expect(convertValue(0, 'mm', 'in')).toBe(0);
    });
    it('respects custom precision', () => {
        expect(convertValue(1, 'mm', 'in', 2)).toBe(0.04);
    });
    it('defaults to 3 decimal precision', () => {
        expect(convertValue(1, 'mm', 'in')).toBe(0.039);
    });
    it('handles negative inch to mm conversion', () => {
        expect(convertValue(-1, 'in', 'mm')).toBe(-25.4);
    });
    it('handles negative mm to inch conversion', () => {
        expect(convertValue(-25.4, 'mm', 'in')).toBe(-1);
    });
    // line 25 — inch passthrough rounding
    it('rounds inch value with custom precision', () => {
        expect(convertValue(1.23456, 'in', 'in', 2)).toBe(1.23);
    });
    it('rounds inch value to 0 decimal places', () => {
        expect(convertValue(1.9, 'in', 'in', 0)).toBe(2);
    });
});

// ─── JogHelper ──────────────────

describe('JogHelper', () => {
    let jogCB: jest.Mock;
    let startContinuousJogCB: jest.Mock;
    let stopContinuousJogCB: jest.Mock;
    let jogHelper: JogHelper;

    beforeEach(() => {
        jest.useFakeTimers({ legacyFakeTimers: false });
        jogCB = jest.fn();
        startContinuousJogCB = jest.fn();
        stopContinuousJogCB = jest.fn();
        (store.get as jest.Mock).mockImplementation(
            (key: string, defaultVal: any) => {
                if (key === 'widgets.axes.jog.threshold') return 200;
                return defaultVal;
            },
        );
        jogHelper = new JogHelper({
            jogCB,
            startContinuousJogCB,
            stopContinuousJogCB,
        });
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    it('initializes with correct default values', () => {
        expect(jogHelper.timeoutFunction).toBeNull();
        expect(jogHelper.startTime).toBe(0);
        expect(jogHelper.didPress).toBe(false);
        expect(jogHelper.currentCoordinates).toBeNull();
        expect(jogHelper.feedrate).toBe(3000);
    });
    it('sets state correctly on keydown', () => {
        jogHelper.onKeyDown({ X: 1 }, 3000);
        expect(jogHelper.didPress).toBe(true);
        expect(jogHelper.currentCoordinates).toEqual({ X: 1 });
        expect(jogHelper.feedrate).toBe(3000);
        expect(jogHelper.timeoutFunction).not.toBeNull();
    });
    it('ignores repeated keydown while key is already held', () => {
        jogHelper.onKeyDown({ X: 1 }, 3000);
        jogHelper.onKeyDown({ X: 1 }, 3000);
        jest.advanceTimersByTime(300);
        expect(startContinuousJogCB).toHaveBeenCalledTimes(1);
    });
    it('starts continuous jog after timeout threshold', () => {
        jogHelper.onKeyDown({ X: 1 }, 3000);
        jest.advanceTimersByTime(250); // > 200ms timeout
        expect(startContinuousJogCB).toHaveBeenCalledWith({ X: 1 }, 3000);
    });
    it('does not start continuous jog before timeout threshold', () => {
        // this is the failign tets case
        jogHelper.onKeyDown({ X: 1 }, 3000);
        jest.advanceTimersByTime(100);
        expect(startContinuousJogCB).not.toHaveBeenCalled();
    });
    it('stops continuous jog on keyup after long press', () => {
        jogHelper.onKeyDown({ X: 1 }, 3000);
        jest.advanceTimersByTime(300);
        jogHelper.onKeyUp();
        expect(stopContinuousJogCB).toHaveBeenCalled();
        expect(jogCB).not.toHaveBeenCalled();
    });
    it('resets state after keyup', () => {
        jogHelper.onKeyDown({ X: 1 }, 3000);
        jest.advanceTimersByTime(100);
        jogHelper.onKeyUp();
        expect(jogHelper.didPress).toBe(false);
        expect(jogHelper.currentCoordinates).toBeNull();
        expect(jogHelper.timeoutFunction).toBeNull();
    });
    it('does nothing on keyup if no keydown was registered', () => {
        jogHelper.onKeyUp();
        expect(jogCB).not.toHaveBeenCalled();
        expect(stopContinuousJogCB).not.toHaveBeenCalled();
    });
    it('updates timeout threshold correctly', () => {
        jogHelper.updateThreshold(300);
        expect(jogHelper.timeout).toBe(400);
    });
    // lines 108-111 — short press triggers jogCB

    it('passes correct coordinates and feedrate to jog on short press', () => {
        // mock store so timeout = 200ms (default)
        (store.get as jest.Mock).mockImplementation(
            (key: string, defaultVal: any) => defaultVal,
        );
        // recreate jogHelper with correct timeout
        jogHelper = new JogHelper({
            jogCB,
            startContinuousJogCB,
            stopContinuousJogCB,
        });

        const now = 1000000;
        jest.setSystemTime(now);
        jogHelper.onKeyDown({ Y: -1 }, 5000);
        jest.setSystemTime(now + 100);
        jogHelper.onKeyUp();
        expect(jogCB).toHaveBeenCalledWith({ Y: -1 }, 5000);
    });

    it('passes correct coordinates and feedrate to continuous jog', () => {
        jogHelper.onKeyDown({ Z: 1 }, 1500);
        jest.advanceTimersByTime(300);
        expect(startContinuousJogCB).toHaveBeenCalledWith({ Z: 1 }, 1500);
    });
});

// ─── Jogging direction functions ─────────────────────────────────────────────

describe('Jogging direction functions', () => {
    beforeEach(() => {
        (controller.command as jest.Mock).mockClear();
        (controller as any).state = {};
        (store.get as jest.Mock).mockImplementation(
            (key: string, defaultVal: any) => {
                if (key === 'workspace.units') return 'mm';
                if (key === 'workspace.preventJoggingPastLimits') return false;
                return defaultVal;
            },
        );
    });

    it('xPlusJog sends positive X command', () => {
        xPlusJog(10, 3000);
        expect(controller.command).toHaveBeenCalledWith(
            'jog:feed',
            { X: 10 },
            3000,
            'mm',
        );
    });
    it('xMinusJog sends negative X command', () => {
        xMinusJog(10, 3000);
        expect(controller.command).toHaveBeenCalledWith(
            'jog:feed',
            { X: -10 },
            3000,
            'mm',
        );
    });
    it('yPlusJog sends positive Y command', () => {
        yPlusJog(10, 3000);
        expect(controller.command).toHaveBeenCalledWith(
            'jog:feed',
            { Y: 10 },
            3000,
            'mm',
        );
    });
    it('yMinusJog sends negative Y command', () => {
        yMinusJog(10, 3000);
        expect(controller.command).toHaveBeenCalledWith(
            'jog:feed',
            { Y: -10 },
            3000,
            'mm',
        );
    });
    it('zPlusJog sends positive Z command', () => {
        zPlusJog(5, 1000);
        expect(controller.command).toHaveBeenCalledWith(
            'jog:feed',
            { Z: 5 },
            1000,
            'mm',
        );
    });
    it('zMinusJog sends negative Z command', () => {
        zMinusJog(5, 1000);
        expect(controller.command).toHaveBeenCalledWith(
            'jog:feed',
            { Z: -5 },
            1000,
            'mm',
        );
    });
    it('aPlusJog sends positive A command in normal mode', () => {
        aPlusJog(10, 3000);
        expect(controller.command).toHaveBeenCalledWith(
            'jog:feed',
            { A: 10 },
            3000,
            'mm',
        );
    });
    it('aMinusJog sends negative A command in normal mode', () => {
        aMinusJog(10, 3000);
        expect(controller.command).toHaveBeenCalledWith(
            'jog:feed',
            { A: -10 },
            3000,
            'mm',
        );
    });
    it('aPlusJog sends Y command in rotary mode', () => {
        aPlusJog(10, 3000, false, true);
        expect(controller.command).toHaveBeenCalledWith(
            'jog:feed',
            { Y: 10 },
            3000,
            'mm',
        );
    });
    it('aMinusJog sends negative Y command in rotary mode', () => {
        aMinusJog(10, 3000, false, true);
        expect(controller.command).toHaveBeenCalledWith(
            'jog:feed',
            { Y: -10 },
            3000,
            'mm',
        );
    });
    it('xPlusYPlus sends positive X and Y command', () => {
        xPlusYPlus(10, 3000);
        expect(controller.command).toHaveBeenCalledWith(
            'jog:feed',
            { X: 10, Y: 10 },
            3000,
            'mm',
        );
    });
    it('xPlusYMinus sends positive X negative Y command', () => {
        xPlusYMinus(10, 3000);
        expect(controller.command).toHaveBeenCalledWith(
            'jog:feed',
            { X: 10, Y: -10 },
            3000,
            'mm',
        );
    });
    it('xMinusYPlus sends negative X positive Y command', () => {
        xMinusYPlus(10, 3000);
        expect(controller.command).toHaveBeenCalledWith(
            'jog:feed',
            { X: -10, Y: 10 },
            3000,
            'mm',
        );
    });
    it('xMinusYMinus sends negative X and Y command', () => {
        xMinusYMinus(10, 3000);
        expect(controller.command).toHaveBeenCalledWith(
            'jog:feed',
            { X: -10, Y: -10 },
            3000,
            'mm',
        );
    });
    it('passes "in" units when workspace units are inches', () => {
        (store.get as jest.Mock).mockImplementation(
            (key: string, defaultVal: any) => {
                if (key === 'workspace.units') return 'in';
                if (key === 'workspace.preventJoggingPastLimits') return false;
                return defaultVal;
            },
        );
        xPlusJog(1, 100);
        expect(controller.command).toHaveBeenCalledWith(
            'jog:feed',
            { X: 1 },
            100,
            'in',
        );
    });
    it('xPlusJog in continuous mode calls jog:start', () => {
        xPlusJog(10, 3000, true);
        expect(controller.command).toHaveBeenCalledWith(
            'jog:start',
            { X: 10 },
            3000,
            'mm',
        );
    });
    it('xMinusJog in continuous mode calls jog:start with negative X', () => {
        xMinusJog(10, 3000, true);
        expect(controller.command).toHaveBeenCalledWith(
            'jog:start',
            { X: -10 },
            3000,
            'mm',
        );
    });
    it('stopContinuousJog sends jog:stop command', () => {
        stopContinuousJog();
        expect(controller.command).toHaveBeenCalledWith('jog:stop');
    });
    it('cancelJog sends jog:cancel when state is JOG', () => {
        cancelJog('Jog', 'Grbl');
        expect(controller.command).toHaveBeenCalledWith('jog:cancel');
    });
    it('cancelJog sends reset when state is not IDLE or JOG', () => {
        cancelJog('Alarm', 'Grbl');
        expect(controller.command).toHaveBeenCalledWith('reset');
    });
    it('cancelJog sends reset:soft for grblHAL firmware', () => {
        cancelJog('Alarm', 'grblHAL');
        expect(controller.command).toHaveBeenCalledWith('reset:soft');
    });
    it('cancelJog does nothing when state is IDLE', () => {
        cancelJog('Idle', 'Grbl');
        expect(controller.command).not.toHaveBeenCalled();
    });
});

// ─── preventJoggingPastLimits — single axis (lines 28-45) ───────────────────

describe('Jogging with preventJoggingPastLimits enabled', () => {
    beforeEach(() => {
        (controller.command as jest.Mock).mockClear();
        (store.get as jest.Mock).mockImplementation(
            (key: string, defaultVal: any) => {
                if (key === 'workspace.units') return 'mm';
                if (key === 'workspace.preventJoggingPastLimits') return true;
                return defaultVal;
            },
        );
    });

    it('blocks xMinusJog when X limit switch is triggered', () => {
        (controller as any).state = { status: { pinState: { X: true } } };
        xMinusJog(10, 3000);
        expect(controller.command).not.toHaveBeenCalled();
    });
    it('allows xPlusJog when X limit switch is triggered', () => {
        (controller as any).state = { status: { pinState: { X: true } } };
        xPlusJog(10, 3000);
        expect(controller.command).toHaveBeenCalled();
    });
    it('blocks yMinusJog when Y limit switch is triggered', () => {
        (controller as any).state = { status: { pinState: { Y: true } } };
        yMinusJog(10, 3000);
        expect(controller.command).not.toHaveBeenCalled();
    });
    it('blocks zPlusJog when Z limit switch is triggered', () => {
        (controller as any).state = { status: { pinState: { Z: true } } };
        zPlusJog(5, 1000);
        expect(controller.command).not.toHaveBeenCalled();
    });
    it('allows zMinusJog when Z limit switch is triggered', () => {
        (controller as any).state = { status: { pinState: { Z: true } } };
        zMinusJog(5, 1000);
        expect(controller.command).toHaveBeenCalled();
    });
    it('blocks aMinusJog when A limit switch is triggered', () => {
        (controller as any).state = { status: { pinState: { A: true } } };
        aMinusJog(10, 3000);
        expect(controller.command).not.toHaveBeenCalled();
    });
});

// ─── preventJoggingPastLimits — diagonal/continuous (lines 65-76) ───────────

describe('Jogging diagonal with preventJoggingPastLimits enabled', () => {
    beforeEach(() => {
        (controller.command as jest.Mock).mockClear();
        (store.get as jest.Mock).mockImplementation(
            (key: string, defaultVal: any) => {
                if (key === 'workspace.units') return 'mm';
                if (key === 'workspace.preventJoggingPastLimits') return true;
                return defaultVal;
            },
        );
    });

    it('blocks xPlusYMinus continuous diagonal when Y limit is triggered', () => {
        (controller as any).state = { status: { pinState: { Y: true } } };
        xPlusYMinus(10, 3000, true);
        expect(controller.command).toHaveBeenCalledWith(
            'jog:start',
            { X: 10 },
            3000,
            'mm',
        );
    });
    it('blocks full continuous diagonal when both X and Y limits triggered', () => {
        (controller as any).state = {
            status: { pinState: { X: true, Y: true } },
        };
        xMinusYMinus(10, 3000, true);
        expect(controller.command).not.toHaveBeenCalled();
    });
    it('allows continuous diagonal when no limits triggered', () => {
        (controller as any).state = { status: { pinState: {} } };
        xPlusYPlus(10, 3000, true);
        expect(controller.command).toHaveBeenCalledWith(
            'jog:start',
            { X: 10, Y: 10 },
            3000,
            'mm',
        );
    });
});
