/**
 * Tests for features/Squaring/context/SquaringContext (XY Squaring wizard state)
 *
 * Feature: Tools → XY Squaring. The wizard marks three points on the
 * wasteboard by moving the machine along X and then Y, the user measures
 * the triangle, and the results say how far out of square the machine is.
 * - Mark step: Mark Point 1 → Move X-axis → Mark Point 2 → Move Y-axis →
 *   Mark Point 3. Each sub-step only works after the one before it.
 * - Move X/Y sends a relative G0 move (G91) in mm (G21) or inches (G20).
 *   The default move is 300 mm (12 in).
 * - Measure step: the three distances 1-2, 2-3 and 1-3.
 * - The triangle diagram shows / highlights points and arrows as you go.
 * - Back resets the steps; Restart clears everything.
 */

import { act, render, renderHook, screen } from '@testing-library/react';
import {
    SquaringProvider,
    useSquaring,
} from 'app/features/Squaring/context/SquaringContext';
import type { ReactNode } from 'react';

jest.mock('app/lib/controller', () => ({
    __esModule: true,
    default: { command: jest.fn() },
}));
const mockCommand = require('app/lib/controller').default.command;

const mockStoreValues: Record<string, unknown> = {};
jest.mock('app/store', () => ({
    __esModule: true,
    default: {
        get: (key: string, fallback?: unknown) =>
            key in mockStoreValues ? mockStoreValues[key] : fallback,
    },
}));

const wrapper = ({ children }: { children: ReactNode }) => (
    <SquaringProvider>{children}</SquaringProvider>
);

const setup = () => renderHook(() => useSquaring(), { wrapper });

const MARK = 1;
const MEASURE = 2;

// Go to the "Mark Reference Points" step
const toMarkStep = (result: { current: ReturnType<typeof useSquaring> }) => {
    act(() => result.current.goToNextMainStep());
};

const subSteps = (result: any) =>
    result.current.mainSteps[result.current.currentMainStep].subSteps;

const completed = (result: any) =>
    subSteps(result).map((s: any) => s.completed);

const visible = (result: any, type: 'circlePoints' | 'arrows') =>
    result.current.shapes[type]
        .filter((s: any) => s.show)
        .map((s: any) => s.id);

const active = (result: any, type: 'circlePoints' | 'arrows') =>
    result.current.shapes[type]
        .filter((s: any) => s.isActive)
        .map((s: any) => s.id);

beforeEach(() => {
    jest.clearAllMocks();
    for (const key of Object.keys(mockStoreValues)) {
        delete mockStoreValues[key];
    }
});

//----------------------------------//
// ─── Starting state ──────────────//
//----------------------------------//

describe('Squaring — starting state', () => {
    it('starts on the first step with nothing measured', () => {
        const { result } = setup();

        expect(result.current.currentMainStep).toBe(0);
        expect(result.current.currentSubStep).toBe(0);
        expect(result.current.triangle).toEqual({ a: 0, b: 0, c: 0 });
        expect(result.current.jogValues).toEqual({ x: 0, y: 0, z: 0 });
        expect(result.current.isCurrentStepComplete).toBe(false);
    });

    it('has the three main steps in order', () => {
        const { result } = setup();

        expect(result.current.mainSteps.map((s) => s.title)).toEqual([
            'Initial Setup',
            'Mark Reference Points',
            'Take Measurements',
        ]);
        expect(result.current.mainSteps[0].subSteps).toEqual([]);
    });

    it('lists the five marking sub-steps', () => {
        const { result } = setup();

        expect(
            result.current.mainSteps[MARK].subSteps.map((s) => s.buttonLabel),
        ).toEqual([
            'Mark Point 1',
            'Move X-axis',
            'Mark Point 2',
            'Move Y-axis',
            'Mark Point 3',
        ]);
    });

    it('lists the three measurements', () => {
        const { result } = setup();

        expect(
            result.current.mainSteps[MEASURE].subSteps.map(
                (s) => s.buttonLabel,
            ),
        ).toEqual([
            'Measure Distance 1-2',
            'Measure Distance 2-3',
            'Measure Distance 1-3',
        ]);
    });

    it('moves 300 mm on each axis by default', () => {
        const { result } = setup();
        const moves = result.current.mainSteps[MARK].subSteps.filter((s) =>
            s.buttonLabel.startsWith('Move'),
        );
        expect(moves.map((s) => s.value)).toEqual([300, 300]);
    });

    it('moves 12 in on each axis when the workspace is in inches', () => {
        mockStoreValues['workspace.units'] = 'in';
        const { result } = setup();
        const moves = result.current.mainSteps[MARK].subSteps.filter((s) =>
            s.buttonLabel.startsWith('Move'),
        );
        expect(moves.map((s) => s.value)).toEqual([12, 12]);
    });

    it('hides every point and arrow on the diagram', () => {
        const { result } = setup();

        expect(visible(result, 'circlePoints')).toEqual([]);
        expect(visible(result, 'arrows')).toEqual([]);
        expect(result.current.shapes.circlePoints.map((p) => p.label)).toEqual([
            '1',
            '2',
            '3',
        ]);
    });

    it('has no extra wizard parameters', () => {
        const { result } = setup();
        expect(result.current.getItemParams()).toBe('');
    });

    it('can only be used inside the wizard', () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        const Broken = () => {
            useSquaring();
            return null;
        };

        expect(() => render(<Broken />)).toThrow(
            'useSquaring must be used within a SquaringProvider',
        );
        (console.error as jest.Mock).mockRestore();
    });
});

//----------------------------------//
// ─── Moving the machine ──────────//
//----------------------------------//

describe('Squaring — moving the machine', () => {
    it('moves X with a relative mm move and remembers the distance', async () => {
        const { result } = setup();

        await act(async () => {
            await result.current.jogMachine('X', 300, 'mm');
        });

        expect(mockCommand).toHaveBeenCalledWith('gcode', 'G91 G21 G0 X300');
        expect(result.current.jogValues).toEqual({ x: 300, y: 0, z: 0 });
    });

    it('moves Y in inches with G20', async () => {
        const { result } = setup();

        await act(async () => {
            await result.current.jogMachine('Y', 12, 'in');
        });

        expect(mockCommand).toHaveBeenCalledWith('gcode', 'G91 G20 G0 Y12');
        expect(result.current.jogValues.y).toBe(12);
    });

    it('keeps the X distance when Y is moved', async () => {
        const { result } = setup();

        await act(async () => {
            await result.current.jogMachine('X', 250, 'mm');
        });
        await act(async () => {
            await result.current.jogMachine('Y', 400, 'mm');
        });

        expect(result.current.jogValues).toEqual({ x: 250, y: 400, z: 0 });
    });
});

//----------------------------------//
// ─── Step order ──────────────────//
//----------------------------------//

describe('Squaring — step order', () => {
    it('only enables the first sub-step at the start', () => {
        const { result } = setup();
        toMarkStep(result);

        expect(result.current.isStepEnabled(MARK, 0)).toBe(true);
        expect(result.current.isStepEnabled(MARK, 1)).toBe(false);
        expect(result.current.isStepEnabled(MARK, 4)).toBe(false);
    });

    it('treats earlier main steps as enabled and later ones as disabled', () => {
        const { result } = setup();
        toMarkStep(result);

        expect(result.current.isStepEnabled(0, 0)).toBe(true);
        expect(result.current.isStepEnabled(MEASURE, 0)).toBe(false);
    });

    it('completes sub-steps in order and moves to the next one', () => {
        const { result } = setup();
        toMarkStep(result);

        act(() => result.current.completeStep('Mark Point 1'));

        expect(completed(result)).toEqual([true, false, false, false, false]);
        expect(result.current.currentSubStep).toBe(1);
        expect(result.current.isStepEnabled(MARK, 1)).toBe(true);
    });

    it('ignores a sub-step clicked out of order', () => {
        const { result } = setup();
        toMarkStep(result);

        act(() => result.current.completeStep('Mark Point 2'));

        expect(completed(result)).toEqual([false, false, false, false, false]);
        expect(result.current.currentSubStep).toBe(0);
    });

    it('marks the main step complete when all sub-steps are done', () => {
        const { result } = setup();
        toMarkStep(result);

        for (const label of [
            'Mark Point 1',
            'Move X-axis',
            'Mark Point 2',
            'Move Y-axis',
        ]) {
            act(() => result.current.completeStep(label));
            expect(result.current.isCurrentStepComplete).toBe(false);
            expect(result.current.canGoToNextMainStep()).toBe(false);
        }
        act(() => result.current.completeStep('Mark Point 3'));

        expect(result.current.isCurrentStepComplete).toBe(true);
        expect(result.current.canGoToNextMainStep()).toBe(true);
        // stays on the last sub-step
        expect(result.current.currentSubStep).toBe(4);
    });

    it('can always leave a step with no sub-steps', () => {
        const { result } = setup();
        expect(result.current.canGoToNextMainStep()).toBe(true);
    });
});

//----------------------------------//
// ─── Step values ─────────────────//
//----------------------------------//

describe('Squaring — move distances', () => {
    it('changes the move distance of the current sub-step', () => {
        const { result } = setup();
        toMarkStep(result);
        act(() => result.current.completeStep('Mark Point 1'));

        act(() => result.current.updateStepValue('Move X-axis', 450));

        expect(subSteps(result)[1].value).toBe(450);
    });

    it('cannot change a sub-step that is not reached yet', () => {
        const { result } = setup();
        toMarkStep(result);

        act(() => result.current.updateStepValue('Move Y-axis', 999));

        expect(subSteps(result)[3].value).toBe(300);
    });
});

//----------------------------------//
// ─── Measurements ────────────────//
//----------------------------------//

describe('Squaring — measurements', () => {
    it('stores each side of the triangle', () => {
        const { result } = setup();

        act(() => result.current.updateTriangle('a', 300));
        act(() => result.current.updateTriangle('b', 400));
        act(() => result.current.updateTriangle('c', 500));

        expect(result.current.triangle).toEqual({ a: 300, b: 400, c: 500 });
    });
});

//----------------------------------//
// ─── Diagram ─────────────────────//
//----------------------------------//

// Note: no component reads `shapes` today (TriangleDiagram works out what to
// draw from the steps itself), so these tests describe the state only.
describe('Squaring — diagram shapes state', () => {
    const runMarking = (result: any, upTo: number) => {
        const labels = [
            'Mark Point 1',
            'Move X-axis',
            'Mark Point 2',
            'Move Y-axis',
            'Mark Point 3',
        ];
        for (const label of labels.slice(0, upTo)) {
            act(() => result.current.completeStep(label));
        }
    };

    it('shows and highlights point 1 after Mark Point 1', () => {
        const { result } = setup();
        toMarkStep(result);
        runMarking(result, 1);

        expect(visible(result, 'circlePoints')).toEqual([0]);
        expect(active(result, 'circlePoints')).toEqual([0]);
    });

    it('shows the X arrow after Move X-axis', () => {
        const { result } = setup();
        toMarkStep(result);
        runMarking(result, 2);

        expect(visible(result, 'arrows')).toEqual([0]);
        expect(active(result, 'arrows')).toEqual([0]);
        expect(active(result, 'circlePoints')).toEqual([]);
    });

    it('shows points 1 and 2 after Mark Point 2, with 2 highlighted', () => {
        const { result } = setup();
        toMarkStep(result);
        runMarking(result, 3);

        expect(visible(result, 'circlePoints')).toEqual([0, 1]);
        expect(active(result, 'circlePoints')).toEqual([1]);
    });

    it('shows the Y arrow after Move Y-axis', () => {
        const { result } = setup();
        toMarkStep(result);
        runMarking(result, 4);

        // the X arrow is never switched off, so both stay highlighted
        expect(active(result, 'arrows')).toEqual([0, 1]);
        expect(visible(result, 'arrows')).toEqual([0, 1]);
    });

    it('shows all three points after Mark Point 3, with 3 highlighted', () => {
        const { result } = setup();
        toMarkStep(result);
        runMarking(result, 5);

        expect(visible(result, 'circlePoints')).toEqual([0, 1, 2]);
        expect(active(result, 'circlePoints')).toEqual([2]);
    });

    it('does not change the diagram for a measurement', () => {
        const { result } = setup();
        toMarkStep(result);
        runMarking(result, 5);
        act(() => result.current.goToNextMainStep());
        const before = result.current.shapes;

        act(() => result.current.completeStep('Measure Distance 1-2'));

        expect(result.current.shapes).toBe(before);
    });
});

//----------------------------------//
// ─── Next / back / restart ───────//
//----------------------------------//

describe('Squaring — next, back and restart', () => {
    it('Next moves to the next main step and starts at its first sub-step', () => {
        const { result } = setup();

        act(() => result.current.onNext());

        expect(result.current.currentMainStep).toBe(MARK);
        expect(result.current.currentSubStep).toBe(0);
        expect(result.current.isCurrentStepComplete).toBe(false);
    });

    it('Next does nothing on the last main step', () => {
        const { result } = setup();
        act(() => result.current.goToNextMainStep());
        act(() => result.current.goToNextMainStep());

        act(() => result.current.goToNextMainStep());

        expect(result.current.currentMainStep).toBe(MEASURE);
    });

    it('Back goes to the previous step and clears both steps', () => {
        const { result } = setup();
        toMarkStep(result);
        act(() => result.current.completeStep('Mark Point 1'));
        act(() => result.current.completeStep('Move X-axis'));

        act(() => result.current.onPrevious());

        expect(result.current.currentMainStep).toBe(0);
        expect(result.current.currentSubStep).toBe(0);
        expect(
            result.current.mainSteps[MARK].subSteps.every((s) => !s.completed),
        ).toBe(true);
    });

    it('Back does nothing on the first step', () => {
        const { result } = setup();

        act(() => result.current.goToPreviousMainStep());

        expect(result.current.currentMainStep).toBe(0);
    });

    it('Restart clears everything', async () => {
        const { result } = setup();
        toMarkStep(result);
        act(() => result.current.completeStep('Mark Point 1'));
        await act(async () => {
            await result.current.jogMachine('X', 300, 'mm');
        });
        act(() => result.current.updateTriangle('a', 299));

        act(() => result.current.reset());

        expect(result.current.currentMainStep).toBe(0);
        expect(result.current.currentSubStep).toBe(0);
        expect(result.current.triangle).toEqual({ a: 0, b: 0, c: 0 });
        expect(result.current.jogValues).toEqual({ x: 0, y: 0, z: 0 });
        expect(visible(result, 'circlePoints')).toEqual([]);
        expect(
            result.current.mainSteps.flatMap((m) =>
                m.subSteps.map((s) => s.completed),
            ),
        ).not.toContain(true);
    });

    it('resetSquaring does the same as Restart', () => {
        const { result } = setup();
        act(() => result.current.goToNextMainStep());

        act(() => result.current.resetSquaring());

        expect(result.current.currentMainStep).toBe(0);
    });
});

//----------------------------------//
// ─── Inside a component ──────────//
//----------------------------------//

describe('Squaring — used by a component', () => {
    it('shares one state between components in the wizard', () => {
        const Mover = () => {
            const { jogMachine } = useSquaring();
            return (
                <button type="button" onClick={() => jogMachine('X', 5, 'mm')}>
                    move
                </button>
            );
        };
        const Reader = () => {
            const { jogValues } = useSquaring();
            return <span>x={jogValues.x}</span>;
        };
        render(
            <SquaringProvider>
                <Mover />
                <Reader />
            </SquaringProvider>,
        );

        act(() => screen.getByText('move').click());

        expect(screen.getByText('x=5')).toBeInTheDocument();
    });
});
