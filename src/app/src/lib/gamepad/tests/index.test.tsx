//The EventEmitter helps different parts of the application communicate with each other.
import GamepadManager, {
    shortcutComboBuilder,
    checkButtonHold,
    onGamepadButtonPress,
    runAction,
    deleteGamepadMacro,
} from '../index';
import store from 'app/store';
import shuttleEvents from '../../shuttleEvents';
import { toast } from '../../toaster';

jest.mock('app/lib/gamepad/gamepad.js/GamepadListener', () => {
    class MockGamepadListener {
        options: any;
        _listeners: Record<string, Array<(event: any) => void>>;
        started = false;
        updateCalls = 0;

        constructor(options: any) {
            this.options = options;
            this._listeners = {};
        }
        start() {
            this.started = true;
        }
        update() {
            this.updateCalls += 1;
        }
        on(name: string, cb: (event: any) => void) {
            if (!this._listeners[name]) this._listeners[name] = [];
            this._listeners[name].push(cb);
        }
        off(name: string, cb: (event: any) => void) {
            if (this._listeners[name]) {
                this._listeners[name] = this._listeners[name].filter(
                    (c) => c !== cb,
                );
            }
        }
        emit(name: string, payload?: unknown) {
            const event = { type: name, detail: payload };
            (this._listeners[name] || []).forEach((cb) => cb(event));
        }
    }
    return { __esModule: true, default: MockGamepadListener };
});

jest.mock('app/store', () => ({
    __esModule: true,
    default: { get: jest.fn(), set: jest.fn() },
}));

jest.mock('../../shuttleEvents', () => ({
    __esModule: true,
    default: {
        allShuttleControlEvents: {
            MACRO: jest.fn(),
            STOP_CONT_JOG: { callback: jest.fn(), payload: { test: true } },
        },
    },
}));

jest.mock('../../toaster', () => ({
    __esModule: true,
    toast: { info: jest.fn() },
}));

// Transparent pass-throughs so runAction/macro calls execute synchronously in tests
jest.mock('lodash/debounce', () => (fn: (...args: any[]) => void) => fn);
jest.mock('lodash/throttle', () => (fn: (...args: any[]) => void) => fn);

const mockedStore = store as unknown as { get: jest.Mock };

afterEach(() => {
    GamepadManager.cleanup();
    jest.clearAllMocks();
});

describe('shortcutComboBuilder', () => {
    //Checks buttons joins , with buttons and with empty inputs
    it('joins multiple keys with +', () => {
        expect(shortcutComboBuilder(['ctrl', 'shift', 'a'])).toBe(
            'ctrl+shift+a',
        );
    });

    it('returns the single key unchanged', () => {
        expect(shortcutComboBuilder(['a'])).toBe('a');
    });

    it('returns an empty string when called with no arguments', () => {
        expect(shortcutComboBuilder()).toBe('');
    });

    it('returns an empty string for an empty list', () => {
        expect(shortcutComboBuilder([])).toBe('');
    });
});

describe('checkButtonHold', () => {
    //Checks if a controller button is pressed
    const originalNavigator = global.navigator;

    afterEach(() => {
        Object.defineProperty(global, 'navigator', {
            value: originalNavigator,
            configurable: true,
        });
    });

    it('returns false when navigator is undefined', () => {
        Object.defineProperty(global, 'navigator', {
            value: undefined,
            configurable: true,
        });
        const profile = { id: ['gamepad-1'], modifier: { button: 0 } } as any;
        expect(checkButtonHold('modifier', profile)).toBe(false);
    });

    it('returns false when no connected gamepad matches the profile id', () => {
        Object.defineProperty(global, 'navigator', {
            value: {
                getGamepads: () => [{ id: 'other-gamepad', buttons: [] }],
            },
            configurable: true,
        });
        const profile = { id: ['gamepad-1'], modifier: { button: 0 } } as any;
        expect(checkButtonHold('modifier', profile)).toBe(false);
    });

    it('returns true when the modifier button is pressed', () => {
        Object.defineProperty(global, 'navigator', {
            value: {
                getGamepads: () => [
                    {
                        id: 'gamepad-1',
                        buttons: [{ pressed: true }, { pressed: false }],
                    },
                ],
            },
            configurable: true,
        });
        const profile = { id: ['gamepad-1'], modifier: { button: 0 } } as any;
        expect(checkButtonHold('modifier', profile)).toBe(true);
    });

    it('returns false when the lockout button is not pressed', () => {
        Object.defineProperty(global, 'navigator', {
            value: {
                getGamepads: () => [
                    {
                        id: 'gamepad-1',
                        buttons: [{ pressed: true }, { pressed: false }],
                    },
                ],
            },
            configurable: true,
        });
        const profile = { id: ['gamepad-1'], lockout: { button: 1 } } as any;
        expect(checkButtonHold('lockout', profile)).toBe(false);
    });

    it('returns undefined when the profile has no button configured for the type', () => {
        Object.defineProperty(global, 'navigator', {
            value: {
                getGamepads: () => [
                    { id: 'gamepad-1', buttons: [{ pressed: true }] },
                ],
            },
            configurable: true,
        });
        const profile = { id: ['gamepad-1'] } as any;
        expect(checkButtonHold('modifier', profile)).toBeUndefined();
    });
});

describe('onGamepadButtonPress', () => {
    //Main function converts physical button press into machine action
    it('returns null when the active gamepad instance is on hold', () => {
        const instance = GamepadManager.getInstance() as any;
        instance.shouldHold = true;

        const detail = {
            gamepad: { id: 'gamepad-1', buttons: [] },
            button: 0,
            pressed: true,
        } as any;
        expect(onGamepadButtonPress({ detail } as any)).toBeNull();
    });

    it('returns null when no profile matches the gamepad id', () => {
        mockedStore.get.mockReturnValue([]);
        const detail = {
            gamepad: { id: 'gamepad-1', buttons: [] },
            button: 0,
            pressed: true,
        } as any;
        expect(onGamepadButtonPress({ detail } as any)).toBeNull();
    });

    it('returns STOP_CONT_JOG when a JOG button is released', () => {
        mockedStore.get.mockReturnValue([
            {
                id: ['gamepad-1'],
                buttons: [{ value: 0, primaryAction: 'JOG_X' }],
            },
        ]);
        const detail = {
            gamepad: { id: 'gamepad-1', buttons: [{ pressed: false }] },
            button: 0,
            pressed: false,
        } as any;
        expect(onGamepadButtonPress({ detail } as any)).toBe('STOP_CONT_JOG');
    });

    it('returns null on release when the action is not a JOG action', () => {
        mockedStore.get.mockReturnValue([
            {
                id: ['gamepad-1'],
                buttons: [{ value: 0, primaryAction: 'MACRO_1' }],
            },
        ]);
        const detail = {
            gamepad: { id: 'gamepad-1', buttons: [] },
            button: 0,
            pressed: false,
        } as any;
        expect(onGamepadButtonPress({ detail } as any)).toBeNull();
    });

    it('returns null when the required lockout button is not pressed', () => {
        mockedStore.get.mockReturnValue([
            {
                id: ['gamepad-1'],
                lockout: { button: 1 },
                buttons: [{ value: 0, primaryAction: 'JOG_X' }],
            },
        ]);
        const detail = {
            gamepad: {
                id: 'gamepad-1',
                buttons: [{ pressed: true }, { pressed: false }],
            },
            button: 0,
            pressed: true,
        } as any;
        expect(onGamepadButtonPress({ detail } as any)).toBeNull();
    });

    it('returns the secondary action when the modifier button is held', () => {
        mockedStore.get.mockReturnValue([
            {
                id: ['gamepad-1'],
                modifier: { button: 1 },
                buttons: [
                    {
                        value: 0,
                        primaryAction: 'JOG_X',
                        secondaryAction: 'JOG_Y',
                    },
                ],
            },
        ]);
        const detail = {
            gamepad: {
                id: 'gamepad-1',
                buttons: [{ pressed: true }, { pressed: true }],
            },
            button: 0,
            pressed: true,
        } as any;
        expect(onGamepadButtonPress({ detail } as any)).toBe('JOG_Y');
    });

    it('returns the primary action when the modifier button is not held', () => {
        mockedStore.get.mockReturnValue([
            {
                id: ['gamepad-1'],
                modifier: { button: 1 },
                buttons: [
                    {
                        value: 0,
                        primaryAction: 'JOG_X',
                        secondaryAction: 'JOG_Y',
                    },
                ],
            },
        ]);
        const detail = {
            gamepad: {
                id: 'gamepad-1',
                buttons: [{ pressed: true }, { pressed: false }],
            },
            button: 0,
            pressed: true,
        } as any;
        expect(onGamepadButtonPress({ detail } as any)).toBe('JOG_X');
    });
});

describe('runAction', () => {
    // Excecutes an action
    it('invokes the mapped shuttle control event callback with its payload', () => {
        mockedStore.get.mockReturnValue([
            {
                id: ['gamepad-1'],
                buttons: [{ value: 0, primaryAction: 'STOP_CONT_JOG' }],
            },
        ]);
        const detail = {
            gamepad: { id: 'gamepad-1', buttons: [{ pressed: true }] },
            button: 0,
            pressed: true,
        } as any;

        runAction({ event: { detail } as any });

        expect(
            shuttleEvents.allShuttleControlEvents.STOP_CONT_JOG.callback,
        ).toHaveBeenCalledWith(null, { test: true });
    });

    it('falls back to the macro debounce when the action has no matching shuttle event', () => {
        mockedStore.get.mockReturnValue([
            {
                id: ['gamepad-1'],
                buttons: [{ value: 0, primaryAction: 'MY_CUSTOM_MACRO' }],
            },
        ]);
        const detail = {
            gamepad: { id: 'gamepad-1', buttons: [{ pressed: true }] },
            button: 0,
            pressed: true,
        } as any;

        runAction({ event: { detail } as any });

        expect(
            shuttleEvents.allShuttleControlEvents.MACRO,
        ).toHaveBeenCalledWith(null, { macroID: 'MY_CUSTOM_MACRO' });
    });

    it('does nothing when no action can be resolved', () => {
        mockedStore.get.mockReturnValue([]);
        const detail = {
            gamepad: { id: 'gamepad-1', buttons: [] },
            button: 0,
            pressed: true,
        } as any;

        runAction({ event: { detail } as any });

        expect(
            shuttleEvents.allShuttleControlEvents.MACRO,
        ).not.toHaveBeenCalled();
    });
});

describe('deleteGamepadMacro', () => {
    // Deletes macros from controller settings
    it('clears a macro assigned as a primaryAction across all profiles', () => {
        const profiles = [
            { buttons: [{ primaryAction: 'MACRO_1', secondaryAction: null }] },
        ];
        mockedStore.get.mockReturnValue(profiles);

        deleteGamepadMacro('MACRO_1');

        expect(profiles[0].buttons[0].primaryAction).toBeNull();
    });

    it('clears a macro assigned as a secondaryAction across all profiles', () => {
        const profiles = [
            { buttons: [{ primaryAction: null, secondaryAction: 'MACRO_2' }] },
        ];
        mockedStore.get.mockReturnValue(profiles);

        deleteGamepadMacro('MACRO_2');

        expect(profiles[0].buttons[0].secondaryAction).toBeNull();
    });

    it('leaves unrelated button assignments untouched', () => {
        const profiles = [
            {
                buttons: [
                    { primaryAction: 'OTHER', secondaryAction: 'ANOTHER' },
                ],
            },
        ];
        mockedStore.get.mockReturnValue(profiles);

        deleteGamepadMacro('MACRO_1');

        expect(profiles[0].buttons[0]).toEqual({
            primaryAction: 'OTHER',
            secondaryAction: 'ANOTHER',
        });
    });
});

describe('GamepadManager', () => {
    //Singleton Pattern is followed
    it('returns the same instance across repeated initialize calls', () => {
        const first = GamepadManager.initialize();
        const second = GamepadManager.initialize();
        expect(first).toBe(second);
    });

    it('getInstance lazily creates an instance if none exists', () => {
        expect(GamepadManager.getInstance()).toBeDefined();
    });

    it('getInstance returns the existing instance rather than creating a new one', () => {
        const first = GamepadManager.getInstance();
        const second = GamepadManager.getInstance();
        expect(first).toBe(second);
    });

    it('cleanup nullifies the instance so the next call creates a fresh one', () => {
        const first = GamepadManager.getInstance();
        GamepadManager.cleanup();
        const second = GamepadManager.getInstance();
        expect(second).not.toBe(first);
    });

    it('shows the profile name in the toast when a known gamepad connects', () => {
        mockedStore.get.mockReturnValue([
            { id: ['gamepad-1'], name: 'My LongMill Pendant' },
        ]);
        const instance = GamepadManager.initialize() as any;

        instance.emit('gamepad:connected', { gamepad: { id: 'gamepad-1' } });

        expect(toast.info).toHaveBeenCalledWith(
            'My LongMill Pendant Connected',
            {
                position: 'bottom-right',
            },
        );
    });

    it('shows a generic toast when an unrecognized gamepad connects', () => {
        mockedStore.get.mockReturnValue([]);
        const instance = GamepadManager.initialize() as any;

        instance.emit('gamepad:connected', {
            gamepad: { id: 'unknown-gamepad' },
        });

        expect(toast.info).toHaveBeenCalledWith(
            'New gamepad connected, add it as a profile in your preferences',
            { position: 'bottom-right' },
        );
    });

    it('shows a toast when the gamepad disconnects', () => {
        const instance = GamepadManager.initialize() as any;

        instance.emit('gamepad:disconnected');

        expect(toast.info).toHaveBeenCalledWith('Gamepad disconnected', {
            position: 'bottom-right',
        });
    });

    it('runs the resolved shuttle action when a button event fires', () => {
        mockedStore.get.mockReturnValue([
            {
                id: ['gamepad-1'],
                buttons: [{ value: 0, primaryAction: 'STOP_CONT_JOG' }],
            },
        ]);
        const instance = GamepadManager.initialize() as any;
        const detail = {
            gamepad: { id: 'gamepad-1', buttons: [{ pressed: true }] },
            button: 0,
            pressed: true,
        };

        instance.emit('gamepad:button', detail);

        expect(
            shuttleEvents.allShuttleControlEvents.STOP_CONT_JOG.callback,
        ).toHaveBeenCalled();
    });

    it('detaches listeners on cleanup so a stale instance no longer triggers them', () => {
        const instance = GamepadManager.initialize() as any;
        GamepadManager.cleanup();

        instance.emit('gamepad:disconnected');

        expect(toast.info).not.toHaveBeenCalled();
    });
});

describe('Gamepad (internal instance behavior)', () => {
    it('initializes with default axis/button options and starts listening', () => {
        const instance = GamepadManager.getInstance() as any;
        expect(instance.shouldHold).toBe(false);
        expect(instance.options).toEqual({
            axis: { precision: 2 },
            button: { analog: false },
        });
        expect(instance.started).toBe(true);
    });

    it('updateConfig applies a provided deadZone', () => {
        const instance = GamepadManager.getInstance() as any;
        instance.updateConfig({ deadZone: 0.25 });
        expect(instance.options.deadZone).toBe(0.25);
    });

    it('updateConfig applies a provided precision', () => {
        const instance = GamepadManager.getInstance() as any;
        instance.updateConfig({ precision: 3 });
        expect(instance.options.precision).toBe(3);
    });

    it('updateConfig leaves options unchanged when given an empty config', () => {
        const instance = GamepadManager.getInstance() as any;
        const before = { ...instance.options };
        instance.updateConfig({});
        expect(instance.options).toEqual(before);
    });

    it('holdListener sets shouldHold to true', () => {
        const instance = GamepadManager.getInstance() as any;
        instance.holdListener();
        expect(instance.shouldHold).toBe(true);
    });

    it('unholdListener sets shouldHold to false', () => {
        const instance = GamepadManager.getInstance() as any;
        instance.holdListener();
        instance.unholdListener();
        expect(instance.shouldHold).toBe(false);
    });

    it('update() delegates to the base class update', () => {
        const instance = GamepadManager.getInstance() as any;
        instance.update();
        expect(instance.updateCalls).toBe(1);
    });

    describe('onAxis', () => {
        it('emits axis events with computed degrees/distance when the lockout is held and value is outside the deadzone', () => {
            mockedStore.get.mockReturnValue([
                {
                    id: ['gamepad-1'],
                    lockout: { button: 0 },
                    joystickOptions: { zeroThreshold: 10 },
                },
            ]);
            const instance = GamepadManager.getInstance() as any;
            const emitSpy = jest.spyOn(instance, 'emit');

            const detail = {
                index: 2,
                axis: 0,
                value: 0.5,
                gamepad: {
                    id: 'gamepad-1',
                    buttons: [{ pressed: true }],
                    axes: [0.3, 0.4, -0.2, 0.6],
                },
            };

            instance.onAxis({ detail });

            expect(emitSpy).toHaveBeenCalledTimes(3);
            expect(emitSpy.mock.calls[0][0]).toBe('gamepad:axis');
            expect(emitSpy.mock.calls[1][0]).toBe('gamepad:2:axis');
            expect(emitSpy.mock.calls[2][0]).toBe('gamepad:2:axis:0');

            const firstPayload = emitSpy.mock.calls[0][1];
            expect(firstPayload.detail).toBe(detail);
            expect(typeof firstPayload.degrees.leftStick).toBe('number');
            expect(typeof firstPayload.degrees.rightStick).toBe('number');
            expect(firstPayload.degrees.leftStick).toBeGreaterThanOrEqual(0);
            expect(firstPayload.degrees.leftStick).toBeLessThan(360);
            expect(firstPayload.distance.leftStick).toBeCloseTo(0.5, 2);

            expect(emitSpy.mock.calls[2][1]).toBe(detail);
        });

        it('zeroes the value and still emits when inside the deadzone', () => {
            mockedStore.get.mockReturnValue([
                {
                    id: ['gamepad-1'],
                    lockout: { button: 0 },
                    joystickOptions: { zeroThreshold: 10 },
                },
            ]);
            const instance = GamepadManager.getInstance() as any;
            const emitSpy = jest.spyOn(instance, 'emit');

            const detail = {
                index: 1,
                axis: 0,
                value: 0.05,
                gamepad: {
                    id: 'gamepad-1',
                    buttons: [{ pressed: true }],
                    axes: [0, 0, 0, 0],
                },
            };

            instance.onAxis({ detail });

            expect(emitSpy).toHaveBeenCalledTimes(3);
            const firstPayload = emitSpy.mock.calls[0][1];
            expect(firstPayload.value).toBe(0);
            expect(emitSpy.mock.calls[2][1]).toBe(detail);
        });

        it('does not emit anything when the lockout button is required but not pressed', () => {
            mockedStore.get.mockReturnValue([
                { id: ['gamepad-1'], lockout: { button: 0 } },
            ]);
            const instance = GamepadManager.getInstance() as any;
            const emitSpy = jest.spyOn(instance, 'emit');

            const detail = {
                index: 0,
                axis: 0,
                value: 0.5,
                gamepad: {
                    id: 'gamepad-1',
                    buttons: [{ pressed: false }],
                    axes: [0, 0, 0, 0],
                },
            };

            instance.onAxis({ detail });

            expect(emitSpy).not.toHaveBeenCalled();
        });
    });
});
