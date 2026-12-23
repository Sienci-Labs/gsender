// Unit test case for EventEmitter.js

import EventEmitter from '../gamepad.js/EventEmitter';

describe('EventEmitter', () => {
    let emitter;

    beforeEach(() => {
        emitter = new EventEmitter();
    });

    describe('constructor', () => {
        it('initializes with an empty _events object', () => {
            expect(emitter._events).toEqual({});
        });

        it('aliases on to addEventListener', () => {
            expect(emitter.on).toBe(emitter.addEventListener);
        });

        it('aliases off to removeEventListener', () => {
            expect(emitter.off).toBe(emitter.removeEventListener);
        });
    });

    describe('addEventListener', () => {
        it('creates a new event array when the event name is unregistered', () => {
            const callback = jest.fn();
            emitter.addEventListener('move', callback);

            expect(emitter._events.move).toEqual([callback]);
        });

        it('appends to an existing event array', () => {
            const callback1 = jest.fn();
            const callback2 = jest.fn();
            emitter.addEventListener('move', callback1);
            emitter.addEventListener('move', callback2);

            expect(emitter._events.move).toEqual([callback1, callback2]);
        });

        it('does not add the same callback twice for the same event', () => {
            const callback = jest.fn();
            emitter.addEventListener('move', callback);
            emitter.addEventListener('move', callback);

            expect(emitter._events.move).toEqual([callback]);
        });

        it('allows the same callback to be registered under different event names', () => {
            const callback = jest.fn();
            emitter.addEventListener('move', callback);
            emitter.addEventListener('press', callback);

            expect(emitter._events.move).toEqual([callback]);
            expect(emitter._events.press).toEqual([callback]);
        });

        it('works via the on alias', () => {
            const callback = jest.fn();
            emitter.on('move', callback);

            expect(emitter._events.move).toEqual([callback]);
        });
    });

    describe('removeEventListener', () => {
        it('removes a registered callback', () => {
            const callback = jest.fn();
            emitter.addEventListener('move', callback);
            emitter.removeEventListener('move', callback);

            expect(emitter._events.move).toBeUndefined();
        });

        it('deletes the event key entirely once its callback list is empty', () => {
            const callback = jest.fn();
            emitter.addEventListener('move', callback);
            emitter.removeEventListener('move', callback);

            expect(Object.hasOwn(emitter._events, 'move')).toBe(false);
        });

        it('keeps remaining callbacks when only one of several is removed', () => {
            const callback1 = jest.fn();
            const callback2 = jest.fn();
            emitter.addEventListener('move', callback1);
            emitter.addEventListener('move', callback2);
            emitter.removeEventListener('move', callback1);

            expect(emitter._events.move).toEqual([callback2]);
        });

        it('is a no-op when the event name was never registered', () => {
            expect(() => {
                emitter.removeEventListener('unknown', jest.fn());
            }).not.toThrow();
            expect(emitter._events.unknown).toBeUndefined();
        });

        it('is a no-op when the callback was never registered for that event', () => {
            const registered = jest.fn();
            const unregistered = jest.fn();
            emitter.addEventListener('move', registered);
            emitter.removeEventListener('move', unregistered);

            expect(emitter._events.move).toEqual([registered]);
        });

        it('works via the off alias', () => {
            const callback = jest.fn();
            emitter.on('move', callback);
            emitter.off('move', callback);

            expect(emitter._events.move).toBeUndefined();
        });
    });

    describe('emit', () => {
        it('does nothing when there are no listeners for the event', () => {
            expect(() => emitter.emit('move', { x: 1 })).not.toThrow();
        });

        it('calls a registered callback with a { type, detail } event object', () => {
            const callback = jest.fn();
            emitter.addEventListener('move', callback);
            emitter.emit('move', { x: 1, y: 2 });

            expect(callback).toHaveBeenCalledTimes(1);
            expect(callback).toHaveBeenCalledWith({
                type: 'move',
                detail: { x: 1, y: 2 },
            });
        });

        it('calls all registered callbacks for the same event, in registration order', () => {
            const order = [];
            const callback1 = jest.fn(() => order.push('first'));
            const callback2 = jest.fn(() => order.push('second'));
            emitter.addEventListener('move', callback1);
            emitter.addEventListener('move', callback2);
            emitter.emit('move', {});

            expect(callback1).toHaveBeenCalledTimes(1);
            expect(callback2).toHaveBeenCalledTimes(1);
            expect(order).toEqual(['first', 'second']);
        });

        it('does not call callbacks registered for a different event', () => {
            const moveCallback = jest.fn();
            const pressCallback = jest.fn();
            emitter.addEventListener('move', moveCallback);
            emitter.addEventListener('press', pressCallback);
            emitter.emit('move', {});

            expect(moveCallback).toHaveBeenCalledTimes(1);
            expect(pressCallback).not.toHaveBeenCalled();
        });

        it('does not call a callback after it has been removed', () => {
            const callback = jest.fn();
            emitter.addEventListener('move', callback);
            emitter.removeEventListener('move', callback);
            emitter.emit('move', {});

            expect(callback).not.toHaveBeenCalled();
        });

        it('routes callback invocation through handle', () => {
            const callback = jest.fn();
            const handleSpy = jest.spyOn(emitter, 'handle');
            emitter.addEventListener('move', callback);
            emitter.emit('move', { x: 5 });

            expect(handleSpy).toHaveBeenCalledTimes(1);
            expect(handleSpy).toHaveBeenCalledWith(callback, {
                type: 'move',
                detail: { x: 5 },
            });
        });

        it('passes undefined detail through when emit is called without data', () => {
            const callback = jest.fn();
            emitter.addEventListener('move', callback);
            emitter.emit('move');

            expect(callback).toHaveBeenCalledWith({
                type: 'move',
                detail: undefined,
            });
        });

        it('throws when a callback removes itself mid-emit (documents unfixed bug — see bug report to Kieran/Walid)', () => {
            const results = [];
            const callback1 = jest.fn(() => {
                results.push('cb1');
                emitter.removeEventListener('move', callback1);
            });
            const callback2 = jest.fn(() => results.push('cb2'));
            emitter.addEventListener('move', callback1);
            emitter.addEventListener('move', callback2);

            expect(() => {
                emitter.emit('move', {});
            }).toThrow(TypeError);

            expect(results).toEqual(['cb1']);
        });
    });

    describe('handle', () => {
        it('invokes the callback with the given event', () => {
            const callback = jest.fn();
            const event = { type: 'move', detail: { x: 1 } };
            emitter.handle(callback, event);

            expect(callback).toHaveBeenCalledWith(event);
        });

        it('does not swallow the callback return value or throw on its own', () => {
            const callback = jest.fn(() => 'result');
            expect(() =>
                emitter.handle(callback, { type: 'x', detail: {} }),
            ).not.toThrow();
        });
    });
});
