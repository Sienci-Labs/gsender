import GamepadListener from '../gamepad.js/GamepadListener';
import GamepadHandler from '../gamepad.js/GamepadHandler';
import Loop from '../gamepad.js/Loop';

// GamepadHandler and Loop are separate units already covered by their own
// test suites — mock them here so GamepadListener tests only exercise
// GamepadListener's own wiring/dispatch logic.
jest.mock('../gamepad.js/GamepadHandler', () => {
    return jest.fn().mockImplementation(() => ({
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
        update: jest.fn(),
    }));
});

jest.mock('../gamepad.js/Loop', () => {
    return jest.fn().mockImplementation((update) => ({
        update,
        start: jest.fn(),
        stop: jest.fn(),
    }));
});

describe('GamepadListener', () => {
    let originalGetGamepads;

    beforeEach(() => {
        jest.clearAllMocks();
        originalGetGamepads = navigator.getGamepads;
        Object.defineProperty(navigator, 'getGamepads', {
            value: jest.fn(() => [null, null, null, null]),
            writable: true,
            configurable: true,
        });
    });

    afterEach(() => {
        Object.defineProperty(navigator, 'getGamepads', {
            value: originalGetGamepads,
            writable: true,
            configurable: true,
        });
    });

    describe('constructor', () => {
        it('throws if the browser does not support the gamepad API', () => {
            Object.defineProperty(navigator, 'getGamepads', {
                value: undefined,
                writable: true,
                configurable: true,
            });

            expect(() => new GamepadListener()).toThrow(
                'This browser does not support gamepad API.',
            );
        });

        it('initializes a handlers array of length 4, all null', () => {
            const listener = new GamepadListener();

            expect(listener.handlers).toEqual([null, null, null, null]);
        });

        it('creates a Loop bound to its own update method', () => {
            const listener = new GamepadListener();

            expect(Loop).toHaveBeenCalledWith(listener.update);
        });

        it('registers a window "error" listener that stops the loop', () => {
            const addEventListenerSpy = jest.spyOn(window, 'addEventListener');
            const listener = new GamepadListener();

            expect(addEventListenerSpy).toHaveBeenCalledWith(
                'error',
                listener.stop,
            );
        });

        it('stores the passed-in options', () => {
            const options = { axis: { deadZone: 0.1 } };
            const listener = new GamepadListener(options);

            expect(listener.options).toBe(options);
        });
    });

    describe('start / stop', () => {
        it('start() delegates to loop.start()', () => {
            const listener = new GamepadListener();

            listener.start();

            expect(listener.loop.start).toHaveBeenCalledTimes(1);
        });

        it('stop() delegates to loop.stop()', () => {
            const listener = new GamepadListener();

            listener.stop();

            expect(listener.loop.stop).toHaveBeenCalledTimes(1);
        });
    });

    describe('update', () => {
        it('calls discover for all 4 gamepad slots with the right gamepad and index', () => {
            const listener = new GamepadListener();
            const gp0 = { id: 'gp0' };
            const gp2 = { id: 'gp2' };
            navigator.getGamepads.mockReturnValue([gp0, null, gp2, null]);
            listener.discover = jest.fn();

            listener.update();

            expect(listener.discover).toHaveBeenCalledTimes(4);
            expect(listener.discover).toHaveBeenNthCalledWith(1, gp0, 0);
            expect(listener.discover).toHaveBeenNthCalledWith(2, null, 1);
            expect(listener.discover).toHaveBeenNthCalledWith(3, gp2, 2);
            expect(listener.discover).toHaveBeenNthCalledWith(4, null, 3);
        });
    });

    describe('discover', () => {
        it('registers a new handler when a gamepad appears in an empty slot', () => {
            const listener = new GamepadListener();
            const gamepad = { id: 'test' };

            listener.discover(gamepad, 0);

            expect(GamepadHandler).toHaveBeenCalledWith(
                0,
                gamepad,
                listener.options,
            );
            expect(listener.handlers[0]).not.toBeNull();
            expect(listener.handlers[0].update).toHaveBeenCalledWith(gamepad);
        });

        it('does not re-register an existing handler, and just updates it', () => {
            const listener = new GamepadListener();
            const gamepad = { id: 'test' };
            listener.discover(gamepad, 0);
            const existingHandler = listener.handlers[0];

            listener.discover(gamepad, 0);

            expect(GamepadHandler).toHaveBeenCalledTimes(1);
            expect(listener.handlers[0]).toBe(existingHandler);
            expect(existingHandler.update).toHaveBeenCalledTimes(2);
        });

        it('removes the handler when a previously-present gamepad disappears', () => {
            const listener = new GamepadListener();
            const gamepad = { id: 'test' };
            listener.discover(gamepad, 0);
            jest.spyOn(listener, 'removeGamepad');

            listener.discover(null, 0);

            expect(listener.removeGamepad).toHaveBeenCalledWith(0);
            expect(listener.handlers[0]).toBeNull();
        });

        it('does nothing when a slot has no gamepad and no existing handler', () => {
            const listener = new GamepadListener();
            jest.spyOn(listener, 'removeGamepad');

            listener.discover(null, 0);

            expect(GamepadHandler).not.toHaveBeenCalled();
            expect(listener.removeGamepad).not.toHaveBeenCalled();
        });
    });

    describe('registerHandler', () => {
        it('wires axis/button listeners onto the new handler', () => {
            const listener = new GamepadListener();
            const gamepad = { id: 'test' };

            listener.registerHandler(0, gamepad);

            const handler = listener.handlers[0];
            expect(handler.addEventListener).toHaveBeenCalledWith(
                'axis',
                listener.onAxis,
            );
            expect(handler.addEventListener).toHaveBeenCalledWith(
                'button',
                listener.onButton,
            );
        });

        it('emits gamepad:connected and gamepad:{index}:connected', () => {
            const listener = new GamepadListener();
            const generalCb = jest.fn();
            const specificCb = jest.fn();
            listener.addEventListener('gamepad:connected', generalCb);
            listener.addEventListener('gamepad:0:connected', specificCb);
            const gamepad = { id: 'test' };

            listener.registerHandler(0, gamepad);

            expect(generalCb).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: 'gamepad:connected',
                    detail: { index: 0, gamepad },
                }),
            );
            expect(specificCb).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: 'gamepad:0:connected',
                    detail: { index: 0, gamepad },
                }),
            );
        });
    });

    describe('removeGamepad', () => {
        it('removes axis/button listeners and nulls the slot', () => {
            const listener = new GamepadListener();
            const gamepad = { id: 'test' };
            listener.registerHandler(0, gamepad);
            const handler = listener.handlers[0];

            listener.removeGamepad(0);

            expect(handler.removeEventListener).toHaveBeenCalledWith(
                'axis',
                listener.onAxis,
            );
            expect(handler.removeEventListener).toHaveBeenCalledWith(
                'button',
                listener.onButton,
            );
            expect(listener.handlers[0]).toBeNull();
        });

        it('emits gamepad:disconnected and gamepad:{index}:disconnected', () => {
            const listener = new GamepadListener();
            const gamepad = { id: 'test' };
            listener.registerHandler(0, gamepad);
            const generalCb = jest.fn();
            const specificCb = jest.fn();
            listener.addEventListener('gamepad:disconnected', generalCb);
            listener.addEventListener('gamepad:0:disconnected', specificCb);

            listener.removeGamepad(0);

            expect(generalCb).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: 'gamepad:disconnected',
                    detail: { index: 0 },
                }),
            );
            expect(specificCb).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: 'gamepad:0:disconnected',
                    detail: { index: 0 },
                }),
            );
        });
    });

    describe('onAxis', () => {
        it('re-emits at general, per-gamepad, and per-axis granularity', () => {
            const listener = new GamepadListener();
            const generalCb = jest.fn();
            const perGamepadCb = jest.fn();
            const perAxisCb = jest.fn();
            listener.addEventListener('gamepad:axis', generalCb);
            listener.addEventListener('gamepad:0:axis', perGamepadCb);
            listener.addEventListener('gamepad:0:axis:1', perAxisCb);
            const detail = { index: 0, axis: 1, value: 0.75 };

            listener.onAxis({ detail });

            expect(generalCb).toHaveBeenCalledWith(
                expect.objectContaining({ detail }),
            );
            expect(perGamepadCb).toHaveBeenCalledWith(
                expect.objectContaining({ detail }),
            );
            expect(perAxisCb).toHaveBeenCalledWith(
                expect.objectContaining({ detail }),
            );
        });
    });

    describe('onButton', () => {
        it('re-emits at general, per-gamepad, and per-button granularity', () => {
            const listener = new GamepadListener();
            const generalCb = jest.fn();
            const perGamepadCb = jest.fn();
            const perButtonCb = jest.fn();
            listener.addEventListener('gamepad:button', generalCb);
            listener.addEventListener('gamepad:0:button', perGamepadCb);
            listener.addEventListener('gamepad:0:button:2', perButtonCb);
            const detail = { index: 0, button: 2, pressed: true, value: 1 };

            listener.onButton({ detail });

            expect(generalCb).toHaveBeenCalledWith(
                expect.objectContaining({ detail }),
            );
            expect(perGamepadCb).toHaveBeenCalledWith(
                expect.objectContaining({ detail }),
            );
            expect(perButtonCb).toHaveBeenCalledWith(
                expect.objectContaining({ detail }),
            );
        });
    });
});
