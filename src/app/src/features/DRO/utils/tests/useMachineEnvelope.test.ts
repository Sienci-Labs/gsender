/**
 * Tests for features/DRO/utils/useMachineEnvelope
 *
 * Feature: the machine's travel limits (how far each axis can move).
 * Worked out from the controller settings ($130–$132 travel, $22 homing,
 * $23 home direction). Used to stop Go To and DRO entries from sending the
 * machine past its ends. Returns null until the machine has homed, because
 * before that the machine position can't be trusted.
 */

import { renderHook } from '@testing-library/react';
import { useMachineEnvelope } from '../useMachineEnvelope';

let mockState: any = {};
jest.mock('app/hooks/useTypedSelector', () => ({
    useTypedSelector: (selector: (state: any) => unknown) =>
        selector(mockState),
}));

const makeState = (overrides: Record<string, any> = {}) => ({
    controller: {
        type: 'grblHAL',
        homingFlag: false,
        hasHomed: true,
        settings: {
            settings: {
                $22: '1',
                $23: '0',
                $130: '800',
                $131: '600',
                $132: '120',
            },
        },
        ...overrides,
    },
});

beforeEach(() => {
    mockState = makeState();
});

describe('useMachineEnvelope', () => {
    it('returns null before the machine has homed', () => {
        mockState = makeState({ hasHomed: false });
        const { result } = renderHook(() => useMachineEnvelope());
        expect(result.current).toBeNull();
    });

    it('returns null when homing is disabled', () => {
        mockState = makeState({
            settings: { settings: { $22: '0', $130: '800' } },
        });
        const { result } = renderHook(() => useMachineEnvelope());
        expect(result.current).toBeNull();
    });

    it('runs negative from home when grblHAL does not zero on home', () => {
        // $22 = 1: homing on, bit 3 (zero on home) off
        const { result } = renderHook(() => useMachineEnvelope());

        expect(result.current).toEqual({
            x: { min: -800, max: 0 },
            y: { min: -600, max: 0 },
            z: { min: -120, max: 0 },
        });
    });

    it('uses $22 bit 3 to decide zero-on-home on grblHAL', () => {
        // $22 = 9: homing on (bit 0) + zero on home (bit 3); $23 = 3 means
        // X and Y home at their negative end, so they run 0 → +travel
        mockState = makeState({
            settings: {
                settings: {
                    $22: '9',
                    $23: '3',
                    $130: '800',
                    $131: '600',
                    $132: '120',
                },
            },
        });
        const { result } = renderHook(() => useMachineEnvelope());

        expect(result.current).toEqual({
            x: { min: 0, max: 800 },
            y: { min: 0, max: 600 },
            z: { min: -120, max: 0 },
        });
    });

    it('uses the homing flag to decide zero-on-home on Grbl', () => {
        mockState = makeState({
            type: 'Grbl',
            homingFlag: true,
            settings: {
                settings: {
                    $22: '1',
                    $23: '1',
                    $130: '800',
                    $131: '600',
                    $132: '120',
                },
            },
        });
        const { result } = renderHook(() => useMachineEnvelope());

        expect(result.current?.x).toEqual({ min: 0, max: 800 });
        expect(result.current?.y).toEqual({ min: -600, max: 0 });
    });

    it('handles missing settings', () => {
        mockState = { controller: { type: 'Grbl', hasHomed: true } };
        const { result } = renderHook(() => useMachineEnvelope());
        expect(result.current).toBeNull();
    });

    it('returns the same object while the inputs do not change', () => {
        const { result, rerender } = renderHook(() => useMachineEnvelope());
        const first = result.current;
        rerender();
        expect(result.current).toBe(first);
    });
});
