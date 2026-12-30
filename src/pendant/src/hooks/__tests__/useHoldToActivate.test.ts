import { act, renderHook } from '@testing-library/react';
import store from 'app/store';
import {
    getHoldDuration,
    HOLD_MS,
    useHoldToActivate,
} from '../useHoldToActivate';
import { setQuickTap } from '../useQuickTap';

const press = { pointerType: 'touch', button: 0 } as React.PointerEvent;

describe('useHoldToActivate', () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    it('fires once the full duration is held', () => {
        const onActivate = jest.fn();
        const { result } = renderHook(() =>
            useHoldToActivate(onActivate, { durationMs: 1000 }),
        );

        act(() => result.current.bind.onPointerDown(press));
        act(() => {
            jest.advanceTimersByTime(500);
        });
        expect(result.current.holding).toBe(true);
        expect(result.current.progress).toBeGreaterThan(0.3);
        expect(result.current.progress).toBeLessThan(0.7);
        expect(onActivate).not.toHaveBeenCalled();

        act(() => {
            jest.advanceTimersByTime(600);
        });
        expect(onActivate).toHaveBeenCalledTimes(1);
        expect(result.current.holding).toBe(false);
        expect(result.current.progress).toBe(0);
    });

    it('does nothing when released early', () => {
        const onActivate = jest.fn();
        const { result } = renderHook(() =>
            useHoldToActivate(onActivate, { durationMs: 1000 }),
        );

        act(() => result.current.bind.onPointerDown(press));
        act(() => {
            jest.advanceTimersByTime(900);
        });
        act(() => result.current.bind.onPointerUp());
        act(() => {
            jest.advanceTimersByTime(1000);
        });

        expect(onActivate).not.toHaveBeenCalled();
        expect(result.current.progress).toBe(0);
    });

    it('cancels when the pointer leaves or the browser cancels it', () => {
        const onActivate = jest.fn();
        const { result } = renderHook(() =>
            useHoldToActivate(onActivate, { durationMs: 1000 }),
        );

        act(() => result.current.bind.onPointerDown(press));
        act(() => result.current.bind.onPointerLeave());
        act(() => result.current.bind.onPointerDown(press));
        act(() => result.current.bind.onPointerCancel());
        act(() => {
            jest.advanceTimersByTime(2000);
        });

        expect(onActivate).not.toHaveBeenCalled();
    });

    it('drains progress back instead of snapping to zero', () => {
        const { result } = renderHook(() =>
            useHoldToActivate(jest.fn(), { durationMs: 1000 }),
        );

        act(() => result.current.bind.onPointerDown(press));
        act(() => {
            jest.advanceTimersByTime(600);
        });
        act(() => result.current.bind.onPointerUp());
        expect(result.current.holding).toBe(false);
        expect(result.current.progress).toBeGreaterThan(0.4);
        expect(result.current.showProgress).toBe(true);

        act(() => {
            jest.advanceTimersByTime(100);
        });
        expect(result.current.progress).toBeGreaterThan(0);
        expect(result.current.progress).toBeLessThan(0.5);

        act(() => {
            jest.advanceTimersByTime(200);
        });
        expect(result.current.progress).toBe(0);
        expect(result.current.showProgress).toBe(false);
    });

    it('shows the hint after a tap, then hides it', () => {
        const { result } = renderHook(() =>
            useHoldToActivate(jest.fn(), { hint: 'Hold to zero X' }),
        );

        act(() => result.current.bind.onPointerDown(press));
        act(() => {
            jest.advanceTimersByTime(100);
        });
        act(() => result.current.bind.onPointerUp());
        expect(result.current.hintVisible).toBe(true);

        act(() => {
            jest.advanceTimersByTime(1600);
        });
        expect(result.current.hintVisible).toBe(false);
    });

    it('shows no hint after a long release, a cancel, or with hint off', () => {
        const { result } = renderHook(() =>
            useHoldToActivate(jest.fn(), { durationMs: 1000 }),
        );
        act(() => result.current.bind.onPointerDown(press));
        act(() => {
            jest.advanceTimersByTime(500);
        });
        act(() => result.current.bind.onPointerUp());
        expect(result.current.hintVisible).toBe(false);

        act(() => result.current.bind.onPointerDown(press));
        act(() => result.current.bind.onPointerCancel());
        expect(result.current.hintVisible).toBe(false);

        const off = renderHook(() =>
            useHoldToActivate(jest.fn(), { hint: false }),
        );
        act(() => off.result.current.bind.onPointerDown(press));
        act(() => off.result.current.bind.onPointerUp());
        expect(off.result.current.hintVisible).toBe(false);
    });

    it('calls onTap for a tap instead of showing the hint', () => {
        const onTap = jest.fn();
        const onActivate = jest.fn();
        const { result } = renderHook(() =>
            useHoldToActivate(onActivate, { onTap }),
        );

        act(() => result.current.bind.onPointerDown(press));
        act(() => result.current.bind.onPointerUp());
        expect(onTap).toHaveBeenCalledTimes(1);
        expect(result.current.hintVisible).toBe(false);
        expect(onActivate).not.toHaveBeenCalled();
    });

    it('ignores presses while disabled and secondary mouse buttons', () => {
        const onActivate = jest.fn();
        const { result, rerender } = renderHook(
            ({ disabled }) =>
                useHoldToActivate(onActivate, { durationMs: 1000, disabled }),
            { initialProps: { disabled: true } },
        );

        act(() => result.current.bind.onPointerDown(press));
        act(() => {
            jest.advanceTimersByTime(1500);
        });
        expect(result.current.holding).toBe(false);

        rerender({ disabled: false });
        act(() =>
            result.current.bind.onPointerDown({
                pointerType: 'mouse',
                button: 2,
            } as React.PointerEvent),
        );
        act(() => {
            jest.advanceTimersByTime(1500);
        });
        expect(onActivate).not.toHaveBeenCalled();
    });

    describe('hold duration setting', () => {
        afterEach(() => {
            store.set('workspace.pendantHoldDuration', HOLD_MS);
        });

        it('defaults to 700 ms and clamps to 200-3000', () => {
            store.set('workspace.pendantHoldDuration', 700);
            expect(getHoldDuration()).toBe(700);
            store.set('workspace.pendantHoldDuration', 50);
            expect(getHoldDuration()).toBe(200);
            store.set('workspace.pendantHoldDuration', 99999);
            expect(getHoldDuration()).toBe(3000);
            store.set('workspace.pendantHoldDuration', 'abc');
            expect(getHoldDuration()).toBe(HOLD_MS);
        });

        it('holds for the configured duration', () => {
            store.set('workspace.pendantHoldDuration', 2000);
            const onActivate = jest.fn();
            const { result } = renderHook(() => useHoldToActivate(onActivate));

            act(() => result.current.bind.onPointerDown(press));
            act(() => {
                jest.advanceTimersByTime(1500);
            });
            expect(onActivate).not.toHaveBeenCalled();
            act(() => {
                jest.advanceTimersByTime(600);
            });
            expect(onActivate).toHaveBeenCalledTimes(1);
        });

        it('picks up a changed setting on the next press', () => {
            store.set('workspace.pendantHoldDuration', 2000);
            const onActivate = jest.fn();
            const { result } = renderHook(() => useHoldToActivate(onActivate));

            act(() => {
                store.set('workspace.pendantHoldDuration', 300);
            });
            act(() => result.current.bind.onPointerDown(press));
            act(() => {
                jest.advanceTimersByTime(400);
            });
            expect(onActivate).toHaveBeenCalledTimes(1);
        });
    });

    describe('quick tap', () => {
        afterEach(() => setQuickTap(false));

        it('fires on release instead of needing a hold', () => {
            setQuickTap(true);
            const onActivate = jest.fn();
            const { result } = renderHook(() => useHoldToActivate(onActivate));

            act(() => result.current.bind.onPointerDown(press));
            expect(result.current.holding).toBe(false);
            expect(onActivate).not.toHaveBeenCalled();
            act(() => result.current.bind.onPointerUp());
            expect(onActivate).toHaveBeenCalledTimes(1);
            expect(result.current.hintVisible).toBe(false);
        });

        it('does not fire when the press is cancelled or the control is disabled', () => {
            setQuickTap(true);
            const onActivate = jest.fn();
            const { result, rerender } = renderHook(
                ({ disabled }) => useHoldToActivate(onActivate, { disabled }),
                { initialProps: { disabled: false } },
            );

            act(() => result.current.bind.onPointerDown(press));
            act(() => result.current.bind.onPointerLeave());
            act(() => result.current.bind.onPointerUp());
            expect(onActivate).not.toHaveBeenCalled();

            rerender({ disabled: true });
            act(() => result.current.bind.onPointerDown(press));
            act(() => result.current.bind.onPointerUp());
            expect(onActivate).not.toHaveBeenCalled();
        });

        it('alwaysHold still needs the full hold', () => {
            setQuickTap(true);
            const onActivate = jest.fn();
            const { result } = renderHook(() =>
                useHoldToActivate(onActivate, {
                    alwaysHold: true,
                    durationMs: 1000,
                }),
            );

            act(() => result.current.bind.onPointerDown(press));
            act(() => result.current.bind.onPointerUp());
            expect(onActivate).not.toHaveBeenCalled();

            act(() => result.current.bind.onPointerDown(press));
            act(() => {
                jest.advanceTimersByTime(1100);
            });
            expect(onActivate).toHaveBeenCalledTimes(1);
        });
    });

    describe('two-stage hold', () => {
        afterEach(() => setQuickTap(false));

        const setup = () => {
            const onActivate = jest.fn();
            const onLongActivate = jest.fn();
            const hook = renderHook(() =>
                useHoldToActivate(onActivate, {
                    durationMs: 1000,
                    onLongActivate,
                }),
            );
            return { onActivate, onLongActivate, ...hook };
        };

        it('releasing between the stages fires onActivate', () => {
            const { result, onActivate, onLongActivate } = setup();
            act(() => result.current.bind.onPointerDown(press));
            act(() => {
                jest.advanceTimersByTime(1400);
            });
            expect(onActivate).not.toHaveBeenCalled();
            act(() => result.current.bind.onPointerUp());
            expect(onActivate).toHaveBeenCalledTimes(1);
            expect(onLongActivate).not.toHaveBeenCalled();
        });

        it('holding to twice the duration fires onLongActivate only', () => {
            const { result, onActivate, onLongActivate } = setup();
            act(() => result.current.bind.onPointerDown(press));
            act(() => {
                jest.advanceTimersByTime(2100);
            });
            expect(onLongActivate).toHaveBeenCalledTimes(1);
            act(() => result.current.bind.onPointerUp());
            expect(onActivate).not.toHaveBeenCalled();
        });

        it('releasing before the first stage does nothing', () => {
            const { result, onActivate, onLongActivate } = setup();
            act(() => result.current.bind.onPointerDown(press));
            act(() => {
                jest.advanceTimersByTime(600);
            });
            act(() => result.current.bind.onPointerUp());
            expect(onActivate).not.toHaveBeenCalled();
            expect(onLongActivate).not.toHaveBeenCalled();
        });

        it('in quick tap a tap fires onActivate and one duration fires onLongActivate', () => {
            setQuickTap(true);
            const first = setup();
            act(() => first.result.current.bind.onPointerDown(press));
            act(() => first.result.current.bind.onPointerUp());
            expect(first.onActivate).toHaveBeenCalledTimes(1);
            expect(first.onLongActivate).not.toHaveBeenCalled();

            const second = setup();
            act(() => second.result.current.bind.onPointerDown(press));
            act(() => {
                jest.advanceTimersByTime(1100);
            });
            expect(second.onLongActivate).toHaveBeenCalledTimes(1);
            expect(second.onActivate).not.toHaveBeenCalled();
        });
    });
});
