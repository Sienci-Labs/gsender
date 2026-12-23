/**
 * Tests for the Movement Tuning wizard state and helpers
 *
 * Feature: Tools → Movement Tuning.
 * - MovementTuningContext: remembers the chosen axis, which steps are done,
 *   the distance to move and the distance the user measured.
 * - utils: which firmware setting belongs to each axis ($100/$101/$102),
 *   and the new steps/mm value.
 */

import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import {
    calculateNewStepsPerMM,
    getEEPROMSettingKey,
} from 'app/features/MovementTuning/utils';
import {
    MovementTuningProvider,
    useMovementTuning,
} from 'app/features/MovementTuning/utils/MovementTuningContext';

let mockUnits: string | undefined = 'mm';
jest.mock('app/hooks/useWorkspaceState', () => ({
    useWorkspaceState: () => ({ units: mockUnits }),
}));

const wrapper = ({ children }: { children: ReactNode }) => (
    <MovementTuningProvider>{children}</MovementTuningProvider>
);

const setup = () => renderHook(() => useMovementTuning(), { wrapper });

beforeEach(() => {
    mockUnits = 'mm';
});

//----------------------------------//
// ─── Helpers ─────────────────────//
//----------------------------------//

describe('getEEPROMSettingKey', () => {
    it.each([
        ['x', '$100'],
        ['y', '$101'],
        ['z', '$102'],
    ] as const)('axis %s uses %s', (axis, key) => {
        expect(getEEPROMSettingKey(axis)).toBe(key);
    });
});

describe('calculateNewStepsPerMM', () => {
    it('raises steps/mm when the machine moved too little', () => {
        expect(
            calculateNewStepsPerMM({
                originalStepsPerMM: 200,
                givenDistanceMoved: 100,
                actualDistanceMoved: 98,
            }),
        ).toBe(204.08);
    });

    it('lowers steps/mm when the machine moved too far', () => {
        expect(
            calculateNewStepsPerMM({
                originalStepsPerMM: 200,
                givenDistanceMoved: 100,
                actualDistanceMoved: 102,
            }),
        ).toBe(196.08);
    });

    it('keeps the same value when the move was exact', () => {
        expect(
            calculateNewStepsPerMM({
                originalStepsPerMM: 200,
                givenDistanceMoved: 100,
                actualDistanceMoved: 100,
            }),
        ).toBe(200);
    });

    it('returns 0 instead of dividing by zero', () => {
        expect(
            calculateNewStepsPerMM({
                originalStepsPerMM: 200,
                givenDistanceMoved: 100,
                actualDistanceMoved: 0,
            }),
        ).toBe(0);
    });

    it('works for a downward Z move (negative distances)', () => {
        expect(
            calculateNewStepsPerMM({
                originalStepsPerMM: 400,
                givenDistanceMoved: -50,
                actualDistanceMoved: -49,
            }),
        ).toBe(408.16);
    });
});

//----------------------------------//
// ─── Context ─────────────────────//
//----------------------------------//

describe('MovementTuningContext', () => {
    it('starts on X with nothing done and 100 mm to move', () => {
        const { result } = setup();

        expect(result.current.status).toBe('initial');
        expect(result.current.selectedAxis).toBe('x');
        expect(result.current.markLocationCompleted).toBe(false);
        expect(result.current.moveAxisCompleted).toBe(false);
        expect(result.current.setTravelCompleted).toBe(false);
        expect(result.current.moveDistance).toBe(100);
        expect(result.current.measuredDistance).toBe(100);
    });

    it('starts with 4 inches in an imperial workspace', () => {
        mockUnits = 'in';
        const { result } = setup();

        expect(result.current.moveDistance).toBe(4);
        expect(result.current.measuredDistance).toBe(4);
    });

    it('saves changes', () => {
        const { result } = setup();

        act(() => {
            result.current.setStatus?.('started');
            result.current.setSelectedAxis?.('y');
            result.current.setMarkLocationCompleted?.(true);
            result.current.setMoveAxisCompleted?.(true);
            result.current.setSetTravelCompleted?.(true);
            result.current.setMoveDistance?.(250);
            result.current.setMeasuredDistance?.(248.5);
        });

        expect(result.current.status).toBe('started');
        expect(result.current.selectedAxis).toBe('y');
        expect(result.current.markLocationCompleted).toBe(true);
        expect(result.current.moveAxisCompleted).toBe(true);
        expect(result.current.setTravelCompleted).toBe(true);
        expect(result.current.moveDistance).toBe(250);
        expect(result.current.measuredDistance).toBe(248.5);
    });

    it('getItemParams gives the chosen axis (used for the pictures)', () => {
        const { result } = setup();
        expect(result.current.getItemParams()).toBe('x');

        act(() => result.current.setSelectedAxis?.('z'));

        expect(result.current.getItemParams()).toBe('z');
    });

    it('reset puts everything back', () => {
        const { result } = setup();
        act(() => {
            result.current.setStatus?.('started');
            result.current.setSelectedAxis?.('z');
            result.current.setMarkLocationCompleted?.(true);
            result.current.setMoveAxisCompleted?.(true);
            result.current.setSetTravelCompleted?.(true);
            result.current.setMoveDistance?.(-50);
            result.current.setMeasuredDistance?.(-49);
        });

        act(() => result.current.reset());

        expect(result.current.status).toBe('initial');
        expect(result.current.selectedAxis).toBe('x');
        expect(result.current.markLocationCompleted).toBe(false);
        expect(result.current.moveAxisCompleted).toBe(false);
        expect(result.current.setTravelCompleted).toBe(false);
        expect(result.current.moveDistance).toBe(100);
        expect(result.current.measuredDistance).toBe(100);
    });

    it('reset uses inches in an imperial workspace', () => {
        mockUnits = 'in';
        const { result } = setup();
        act(() => result.current.setMoveDistance?.(10));

        act(() => result.current.reset());

        expect(result.current.moveDistance).toBe(4);
    });

    describe('onPrevious (Back button)', () => {
        it('undoes Move Axis first', () => {
            const { result } = setup();
            act(() => {
                result.current.setMarkLocationCompleted?.(true);
                result.current.setMoveAxisCompleted?.(true);
            });

            act(() => result.current.onPrevious());

            expect(result.current.moveAxisCompleted).toBe(false);
            expect(result.current.markLocationCompleted).toBe(true);
        });

        it('then undoes Mark First Location', () => {
            const { result } = setup();
            act(() => result.current.setMarkLocationCompleted?.(true));

            act(() => result.current.onPrevious());

            expect(result.current.markLocationCompleted).toBe(false);
        });

        it('does nothing when no step is done', () => {
            const { result } = setup();

            act(() => result.current.onPrevious());

            expect(result.current.markLocationCompleted).toBe(false);
            expect(result.current.moveAxisCompleted).toBe(false);
        });
    });

    it('onNext does nothing', () => {
        const { result } = setup();
        expect(() => act(() => result.current.onNext())).not.toThrow();
        expect(result.current.selectedAxis).toBe('x');
    });

    it('gives safe defaults outside the provider', () => {
        const { result } = renderHook(() => useMovementTuning());

        expect(result.current.selectedAxis).toBe('x');
        expect(result.current.moveDistance).toBe(0);
        expect(result.current.getItemParams()).toBe('');
        expect(() => {
            result.current.reset();
            result.current.onNext();
            result.current.onPrevious();
        }).not.toThrow();
    });
});
