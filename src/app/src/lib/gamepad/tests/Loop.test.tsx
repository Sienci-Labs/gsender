import Loop from '../gamepad.js/Loop';

describe('Loop', () => {
    let rafSpy;
    let cafSpy;
    let rafCallbacks;
    let nextFrameId;

    beforeEach(() => {
        rafCallbacks = new Map();
        nextFrameId = 1;

        rafSpy = jest
            .spyOn(window, 'requestAnimationFrame')
            .mockImplementation((cb) => {
                const id = nextFrameId++;
                rafCallbacks.set(id, cb);
                return id;
            });

        cafSpy = jest
            .spyOn(window, 'cancelAnimationFrame')
            .mockImplementation((id) => {
                rafCallbacks.delete(id);
            });
    });

    afterEach(() => {
        rafSpy.mockRestore();
        cafSpy.mockRestore();
    });

    // Manually invokes whatever callback was last registered via requestAnimationFrame,
    // simulating the browser firing the next frame.
    function triggerNextFrame() {
        const lastId = nextFrameId - 1;
        const cb = rafCallbacks.get(lastId);
        if (cb) cb();
    }

    describe('constructor', () => {
        it('stores the callback and initializes frame to null', () => {
            const callback = jest.fn();
            const loop = new Loop(callback);

            expect(loop.callback).toBe(callback);
            expect(loop.frame).toBeNull();
        });

        it('binds update to the instance', () => {
            const loop = new Loop(jest.fn());
            const { update } = loop;

            expect(() => update.call(undefined)).not.toThrow();
        });
    });

    describe('setCallback', () => {
        it('replaces the stored callback', () => {
            const loop = new Loop(jest.fn());
            const newCallback = jest.fn();

            loop.setCallback(newCallback);

            expect(loop.callback).toBe(newCallback);
        });

        it('uses the new callback on the next update tick', () => {
            const oldCallback = jest.fn();
            const newCallback = jest.fn();
            const loop = new Loop(oldCallback);
            loop.setCallback(newCallback);

            loop.update();

            expect(newCallback).toHaveBeenCalledTimes(1);
            expect(oldCallback).not.toHaveBeenCalled();
        });
    });

    describe('start', () => {
        it('schedules a frame via requestAnimationFrame', () => {
            const loop = new Loop(jest.fn());

            loop.start();

            expect(window.requestAnimationFrame).toHaveBeenCalledWith(
                loop.update,
            );
            expect(loop.frame).not.toBeNull();
        });

        it('does not schedule a second frame if already running', () => {
            const loop = new Loop(jest.fn());

            loop.start();
            const firstFrame = loop.frame;
            loop.start();

            expect(window.requestAnimationFrame).toHaveBeenCalledTimes(1);
            expect(loop.frame).toBe(firstFrame);
        });
    });

    describe('stop', () => {
        it('cancels the scheduled frame and clears it', () => {
            const loop = new Loop(jest.fn());
            loop.start();
            const scheduledFrame = loop.frame;

            loop.stop();

            expect(window.cancelAnimationFrame).toHaveBeenCalledWith(
                scheduledFrame,
            );
            expect(loop.frame).toBeNull();
        });

        it('does nothing if the loop was never started', () => {
            const loop = new Loop(jest.fn());

            loop.stop();

            expect(window.cancelAnimationFrame).not.toHaveBeenCalled();
            expect(loop.frame).toBeNull();
        });

        it('is safe to call twice in a row', () => {
            const loop = new Loop(jest.fn());
            loop.start();

            loop.stop();
            loop.stop();

            expect(window.cancelAnimationFrame).toHaveBeenCalledTimes(1);
        });
    });

    describe('update', () => {
        it('invokes the callback', () => {
            const callback = jest.fn();
            const loop = new Loop(callback);

            loop.update();

            expect(callback).toHaveBeenCalledTimes(1);
        });

        it('reschedules itself via requestAnimationFrame before calling the callback', () => {
            const callOrder = [];
            const callback = jest.fn(() => callOrder.push('callback'));
            window.requestAnimationFrame.mockImplementation((cb) => {
                callOrder.push('raf');
                return nextFrameId++;
            });
            const loop = new Loop(callback);

            loop.update();

            expect(callOrder).toEqual(['raf', 'callback']);
        });

        it('keeps looping across multiple simulated frames', () => {
            const callback = jest.fn();
            const loop = new Loop(callback);

            loop.start();
            triggerNextFrame();
            triggerNextFrame();
            triggerNextFrame();

            expect(callback).toHaveBeenCalledTimes(3);
            expect(window.requestAnimationFrame).toHaveBeenCalledTimes(4); // 1 from start() + 3 from update()
        });

        it('stops looping once stop() is called mid-sequence', () => {
            const callback = jest.fn();
            const loop = new Loop(callback);

            loop.start();
            triggerNextFrame();
            loop.stop();
            triggerNextFrame(); // no-op: frame was cancelled, callback map cleared

            expect(callback).toHaveBeenCalledTimes(1);
        });
    });
});
