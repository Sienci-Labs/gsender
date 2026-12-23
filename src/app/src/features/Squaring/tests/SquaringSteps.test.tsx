/**
 * Tests for the XY Squaring wizard screens
 *
 * Feature: Tools → XY Squaring.
 * - Landing: what to prepare; the wizard can move on straight away.
 * - MarkingStep: Mark Point / Move X / Move Y buttons. Only the current
 *   sub-step can be clicked, and not while the machine is moving. Move
 *   buttons jog the machine by the distance in the box.
 * - MeasurementStep: type the three distances and confirm each one.
 * - ResultsStep: says whether the machine is square, slightly out, or needs
 *   adjustment, and can write new steps/mm ($100, $101) to the machine.
 * - TriangleDiagram: the picture of the three points and lines.
 * - XYSquaring: the wizard set-up; index: the page that shows it.
 *
 * The wizard state (SquaringContext) has its own tests
 * (SquaringContext.test.tsx), so here it is a stand-in each test sets up.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import Squaring from 'app/features/Squaring';
import TriangleDiagram from 'app/features/Squaring/components/TriangleDiagram';
import Landing from 'app/features/Squaring/Steps/Landing';
import MarkingStep from 'app/features/Squaring/Steps/MarkingStep';
import MeasurementStep from 'app/features/Squaring/Steps/MeasurementStep';
import ResultsStep from 'app/features/Squaring/Steps/ResultsStep';
import { useXYSquaringWizard } from 'app/features/Squaring/Steps/XYSquaring';

// ─── Wizard state stand-in ───────────────────────────────────────────
let mockCtx: any = {};
jest.mock('app/features/Squaring/context/SquaringContext', () => ({
    useSquaring: () => mockCtx,
    SquaringProvider: ({ children }: any) => (
        <div data-testid="squaring-provider">{children}</div>
    ),
}));

// ─── App services ────────────────────────────────────────────────────
let mockActiveState = 'Idle';
jest.mock('app/hooks/useTypedSelector', () => ({
    useTypedSelector: (selector: (state: any) => unknown) =>
        selector({
            controller: { state: { status: { activeState: mockActiveState } } },
        }),
}));

let mockUnits: string | undefined = 'mm';
jest.mock('app/hooks/useWorkspaceState', () => ({
    useWorkspaceState: () => ({ units: mockUnits }),
}));

jest.mock('app/lib/controller', () => ({
    __esModule: true,
    default: { command: jest.fn() },
}));
const mockCommand = require('app/lib/controller').default.command;

jest.mock('app/lib/toaster', () => ({
    toast: { info: jest.fn() },
}));
const { toast: mockToast } = require('app/lib/toaster');

jest.mock('app/store', () => ({
    __esModule: true,
    default: { get: (_key: string, fallback: unknown) => fallback },
}));

let mockSteps = { $100: '200', $101: '200' };
jest.mock('app/store/redux', () => {
    const reduxStore = {
        getState: () => ({
            controller: { settings: { settings: mockSteps } },
        }),
    };
    return { __esModule: true, default: reduxStore, store: reduxStore };
});

// Simple stand-in for the Radix confirm dialog
jest.mock('app/components/shadcn/AlertDialog', () => {
    const pass = ({ children }: any) => <div>{children}</div>;
    return {
        AlertDialog: pass,
        AlertDialogTrigger: pass,
        AlertDialogContent: ({ children }: any) => (
            <div role="alertdialog">{children}</div>
        ),
        AlertDialogHeader: pass,
        AlertDialogFooter: pass,
        AlertDialogTitle: ({ children }: any) => <h2>{children}</h2>,
        AlertDialogCancel: ({ children }: any) => (
            <button type="button">{children}</button>
        ),
        AlertDialogAction: ({ children, onClick, ...rest }: any) => (
            <button
                type="button"
                onClick={onClick}
                data-testid={rest['data-testid']}
            >
                {children}
            </button>
        ),
    };
});

// The wizard and jog panel have their own tests
let mockWizardProps: any = null;
jest.mock('app/components/Wizard/WizardManager', () => ({
    WizardManager: (props: any) => {
        mockWizardProps = props;
        return <div data-testid="wizard" />;
    },
}));
jest.mock('app/components/Wizard/hooks/UseValidations.tsx', () => ({
    useValidations: () => ({
        connectionValidation: { id: 'connection' },
        activeStateCheck: { id: 'active-state' },
    }),
}));
jest.mock('app/features/Jogging', () => ({
    Jogging: () => <div data-testid="jogging" />,
}));

const mockNavigate = jest.fn();
jest.mock('react-router', () => ({
    useNavigate: () => mockNavigate,
}));

// ─── Wizard state helpers ────────────────────────────────────────────
const markingSubSteps = (completedCount = 0) =>
    [
        {
            buttonLabel: 'Mark Point 1',
            label: 'tools:squaring.subSteps.markPoint1.label',
            description: 'tools:squaring.subSteps.markPoint1.description',
            buttonVariant: 'secondary',
        },
        {
            buttonLabel: 'Move X-axis',
            label: 'tools:squaring.subSteps.moveXAxis.label',
            description: 'tools:squaring.subSteps.moveXAxis.description',
            value: 300,
        },
        {
            buttonLabel: 'Mark Point 2',
            label: 'tools:squaring.subSteps.markPoint2.label',
            description: 'tools:squaring.subSteps.markPoint2.description',
        },
        {
            buttonLabel: 'Move Y-axis',
            label: 'tools:squaring.subSteps.moveYAxis.label',
            description: 'tools:squaring.subSteps.moveYAxis.description',
            value: 300,
        },
        {
            buttonLabel: 'Mark Point 3',
            label: 'tools:squaring.subSteps.markPoint3.label',
            description: 'tools:squaring.subSteps.markPoint3.description',
        },
    ].map((step, i) => ({
        ...step,
        completed: i < completedCount,
        output: null,
    }));

const measureSubSteps = (completedCount = 0) =>
    [
        {
            buttonLabel: 'Measure Distance 1-2',
            label: 'tools:squaring.subSteps.measure12.label',
            description: 'tools:squaring.subSteps.measure12.description',
        },
        {
            buttonLabel: 'Measure Distance 2-3',
            label: 'tools:squaring.subSteps.measure23.label',
            description: 'tools:squaring.subSteps.measure23.description',
        },
        {
            buttonLabel: 'Measure Distance 1-3',
            label: 'tools:squaring.subSteps.measure13.label',
            description: 'tools:squaring.subSteps.measure13.description',
        },
    ].map((step, i) => ({ ...step, completed: i < completedCount }));

const makeCtx = (overrides: Record<string, any> = {}) => ({
    mainSteps: [
        { title: 'Initial Setup', description: '', subSteps: [] },
        { title: 'Mark', description: '', subSteps: markingSubSteps() },
        { title: 'Measure', description: '', subSteps: measureSubSteps() },
    ],
    currentMainStep: 1,
    currentSubStep: 0,
    triangle: { a: 0, b: 0, c: 0 },
    jogValues: { x: 0, y: 0, z: 0 },
    isCurrentStepComplete: false,
    completeStep: jest.fn(),
    updateStepValue: jest.fn(),
    updateTriangle: jest.fn(),
    jogMachine: jest.fn(),
    ...overrides,
});

const withMarking = (completedCount: number, currentSubStep: number) => {
    const ctx = makeCtx({ currentSubStep });
    ctx.mainSteps[1].subSteps = markingSubSteps(completedCount);
    return ctx;
};

const withMeasure = (completedCount: number, currentSubStep: number) => {
    const ctx = makeCtx({ currentMainStep: 2, currentSubStep });
    ctx.mainSteps[2].subSteps = measureSubSteps(completedCount);
    return ctx;
};

beforeEach(() => {
    jest.clearAllMocks();
    mockCtx = makeCtx();
    mockActiveState = 'Idle';
    mockUnits = 'mm';
    mockSteps = { $100: '200', $101: '200' };
    mockWizardProps = null;
});

const button = (name: string | RegExp) => screen.getByRole('button', { name });

//----------------------------------//
// ─── Landing ─────────────────────//
//----------------------------------//

describe('Landing', () => {
    it('lists what to prepare', () => {
        render(<Landing onComplete={jest.fn()} />);

        expect(
            screen.getByText("3 squares of tape marked with an 'X'"),
        ).toBeInTheDocument();
        expect(
            screen.getByText('A long ruler or measuring tape'),
        ).toBeInTheDocument();
        expect(
            screen.getByText(/Use the jog buttons to position your CNC/),
        ).toBeInTheDocument();
    });

    it('lets the wizard move on straight away', () => {
        const onComplete = jest.fn();
        render(<Landing onComplete={onComplete} />);
        expect(onComplete).toHaveBeenCalledTimes(1);
    });
});

//----------------------------------//
// ─── MarkingStep ─────────────────//
//----------------------------------//

describe('MarkingStep', () => {
    it('shows the instruction for the current sub-step', () => {
        render(<MarkingStep onComplete={jest.fn()} />);

        expect(screen.getByText('Instructions')).toBeInTheDocument();
        expect(
            screen.getByText(/Stick the first tape to the wasteboard/),
        ).toBeInTheDocument();
    });

    it('lists all five sub-steps', () => {
        render(<MarkingStep onComplete={jest.fn()} />);

        for (const name of [
            'Mark Point 1',
            'Move X-axis',
            'Mark Point 2',
            'Move Y-axis',
            'Mark Point 3',
        ]) {
            expect(button(name)).toBeInTheDocument();
        }
    });

    it('only the current sub-step can be clicked', () => {
        render(<MarkingStep onComplete={jest.fn()} />);

        expect(button('Mark Point 1')).toBeEnabled();
        expect(button('Move X-axis')).toBeDisabled();
        expect(button('Mark Point 3')).toBeDisabled();
    });

    it('Mark Point completes the sub-step without moving', () => {
        render(<MarkingStep onComplete={jest.fn()} />);

        fireEvent.click(button('Mark Point 1'));

        expect(mockCtx.completeStep).toHaveBeenCalledWith('Mark Point 1');
        expect(mockCtx.jogMachine).not.toHaveBeenCalled();
    });

    it('Move X-axis jogs X by the distance in the box', () => {
        mockCtx = withMarking(1, 1);
        render(<MarkingStep onComplete={jest.fn()} />);

        fireEvent.click(button('Move X-axis'));

        expect(mockCtx.jogMachine).toHaveBeenCalledWith('X', 300, 'mm');
        expect(mockCtx.completeStep).toHaveBeenCalledWith('Move X-axis');
    });

    it('Move Y-axis jogs Y', () => {
        mockCtx = withMarking(3, 3);
        render(<MarkingStep onComplete={jest.fn()} />);

        fireEvent.click(button('Move Y-axis'));

        expect(mockCtx.jogMachine).toHaveBeenCalledWith('Y', 300, 'mm');
    });

    it('moves in inches when the workspace is in inches', () => {
        mockUnits = 'in';
        mockCtx = withMarking(1, 1);
        render(<MarkingStep onComplete={jest.fn()} />);

        fireEvent.click(button('Move X-axis'));

        expect(mockCtx.jogMachine).toHaveBeenCalledWith('X', 300, 'in');
    });

    it('uses mm when no units are set', () => {
        mockUnits = undefined;
        mockCtx = withMarking(1, 1);
        render(<MarkingStep onComplete={jest.fn()} />);

        fireEvent.click(button('Move X-axis'));

        expect(mockCtx.jogMachine).toHaveBeenCalledWith('X', 300, 'mm');
    });

    it('blocks the buttons while the machine is moving', () => {
        mockActiveState = 'Run';
        mockCtx = withMarking(1, 1);
        render(<MarkingStep onComplete={jest.fn()} />);

        expect(button('Move X-axis')).toBeDisabled();
    });

    it('completed sub-steps cannot be clicked again', () => {
        mockCtx = withMarking(2, 2);
        render(<MarkingStep onComplete={jest.fn()} />);

        expect(button('Mark Point 1')).toBeDisabled();
        expect(button('Move X-axis')).toBeDisabled();
        expect(button('Mark Point 2')).toBeEnabled();
    });

    it('shows a distance box for each move, editable only when current', () => {
        mockCtx = withMarking(1, 1);
        render(<MarkingStep onComplete={jest.fn()} />);

        const xBox = screen.getByTestId('sq-move-distance-input-1');
        const yBox = screen.getByTestId('sq-move-distance-input-3');
        expect(xBox).toHaveValue(300);
        expect(xBox).toBeEnabled();
        expect(yBox).toBeDisabled();
    });

    it('saves a new move distance', () => {
        mockCtx = withMarking(1, 1);
        render(<MarkingStep onComplete={jest.fn()} />);
        const xBox = screen.getByTestId('sq-move-distance-input-1');

        fireEvent.focus(xBox);
        fireEvent.change(xBox, { target: { value: '450' } });
        fireEvent.blur(xBox);

        expect(mockCtx.updateStepValue).toHaveBeenCalledWith(
            'Move X-axis',
            450,
        );
    });

    it('tells the wizard when all sub-steps are done', () => {
        const onComplete = jest.fn();
        mockCtx = withMarking(5, 4);
        mockCtx.isCurrentStepComplete = true;

        render(<MarkingStep onComplete={onComplete} />);

        expect(onComplete).toHaveBeenCalled();
    });

    it('does not tell the wizard before then', () => {
        const onComplete = jest.fn();
        render(<MarkingStep onComplete={onComplete} />);
        expect(onComplete).not.toHaveBeenCalled();
    });
});

//----------------------------------//
// ─── MeasurementStep ─────────────//
//----------------------------------//

describe('MeasurementStep', () => {
    const box = (key: string) =>
        screen.getByTestId(`sq-measure-distance-input-${key}`);
    // Button's testId prop does not reach the page (no data-testid), so the
    // Confirm / Update buttons are found by their text, in order.
    const confirm = (key: string) =>
        screen.getAllByRole('button', { name: /^(Confirm|Update)$/ })[
            ['1-2', '2-3', '1-3'].indexOf(key)
        ];

    const type = (key: string, value: string) => {
        const input = box(key);
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value } });
        fireEvent.blur(input);
    };

    it('shows the three measurements and the first instruction', () => {
        mockCtx = withMeasure(0, 0);
        render(<MeasurementStep onComplete={jest.fn()} />);

        expect(screen.getByText('Measure Distance 1-2')).toBeInTheDocument();
        expect(screen.getByText('Measure Distance 2-3')).toBeInTheDocument();
        expect(screen.getByText('Measure Distance 1-3')).toBeInTheDocument();
        expect(
            screen.getByText(/Measure the distance between points 1 and 2/),
        ).toBeInTheDocument();
    });

    it('Confirm is off until a distance is typed', () => {
        mockCtx = withMeasure(0, 0);
        render(<MeasurementStep onComplete={jest.fn()} />);

        expect(confirm('1-2')).toBeDisabled();
        expect(box('1-2')).toHaveAttribute('placeholder', 'Enter measurement');
    });

    it.each([
        ['1-2', 'Measure Distance 1-2', 'a'],
        ['2-3', 'Measure Distance 2-3', 'b'],
        ['1-3', 'Measure Distance 1-3', 'c'],
    ])('saves %s as side %s', (key, label, side) => {
        mockCtx = withMeasure(3, 2);
        render(<MeasurementStep onComplete={jest.fn()} />);

        type(key, '301.5');
        fireEvent.click(confirm(key));

        expect(mockCtx.updateTriangle).toHaveBeenCalledWith(side, 301.5);
        expect(mockCtx.completeStep).toHaveBeenCalledWith(label);
    });

    it.each(['0', '-5'])('does not accept %s', (value) => {
        mockCtx = withMeasure(0, 0);
        render(<MeasurementStep onComplete={jest.fn()} />);

        type('1-2', value);

        expect(confirm('1-2')).toBeDisabled();
        fireEvent.click(confirm('1-2'));
        expect(mockCtx.updateTriangle).not.toHaveBeenCalled();
    });

    it('locks measurements that are not reached yet', () => {
        mockCtx = withMeasure(0, 0);
        render(<MeasurementStep onComplete={jest.fn()} />);

        expect(box('1-2')).toBeEnabled();
        expect(box('2-3')).toBeDisabled();
        expect(box('1-3')).toBeDisabled();
    });

    it('shows Update instead of Confirm for a measurement already done', () => {
        mockCtx = withMeasure(1, 1);
        render(<MeasurementStep onComplete={jest.fn()} />);

        expect(confirm('1-2')).toHaveTextContent('Update');
        expect(confirm('2-3')).toHaveTextContent('Confirm');
        // a done measurement can still be changed
        expect(box('1-2')).toBeEnabled();
    });

    it('tells the wizard when all three are done', () => {
        const onComplete = jest.fn();
        mockCtx = withMeasure(3, 2);
        mockCtx.isCurrentStepComplete = true;

        render(<MeasurementStep onComplete={onComplete} />);

        expect(onComplete).toHaveBeenCalled();
    });

    it('shows inches next to the boxes in an imperial workspace', () => {
        mockUnits = 'in';
        mockCtx = withMeasure(0, 0);
        render(<MeasurementStep onComplete={jest.fn()} />);
        expect(screen.getAllByText('in').length).toBeGreaterThan(0);
    });
});

//----------------------------------//
// ─── ResultsStep ─────────────────//
//----------------------------------//

describe('ResultsStep', () => {
    const results = (
        triangle: { a: number; b: number; c: number },
        jogValues = { x: 0, y: 0, z: 0 },
    ) => {
        mockCtx = makeCtx({ triangle, jogValues });
        return render(<ResultsStep />);
    };

    it('says the machine is square for a perfect 3-4-5 triangle', () => {
        results({ a: 300, b: 400, c: 500 });

        expect(
            screen.getByText('Your machine is properly squared!'),
        ).toBeInTheDocument();
        expect(screen.getByText('0.00°')).toBeInTheDocument();
    });

    it('shows the measured sides', () => {
        results({ a: 300, b: 400, c: 500 });

        expect(screen.getByText('Bottom Edge (1-2)')).toBeInTheDocument();
        expect(screen.getByText('300mm')).toBeInTheDocument();
        expect(screen.getByText('400mm')).toBeInTheDocument();
        expect(screen.getByText('500mm')).toBeInTheDocument();
    });

    it('says the machine is slightly out when the diagonal is under 2 mm off', () => {
        // hypotenuse 500, measured 501 → 1 mm off, angle about 0.14°
        results({ a: 300, b: 400, c: 501 });

        expect(
            screen.getByText('Your machine is slightly out of square'),
        ).toBeInTheDocument();
        expect(
            screen.getByText(/The deviation is minor \(1.00mm\)/),
        ).toBeInTheDocument();
    });

    it('says the machine needs adjustment when the diagonal is far off', () => {
        results({ a: 300, b: 400, c: 510 });

        expect(
            screen.getByText('Your machine needs adjustment'),
        ).toBeInTheDocument();
        expect(screen.getByText(/on the diagonal/)).toHaveTextContent(
            '10.00mm',
        );
    });

    it('says the measurements are impossible for a broken triangle', () => {
        results({ a: 300, b: 400, c: 800 });

        expect(
            screen.getByText("These measurements aren't possible"),
        ).toBeInTheDocument();
        expect(screen.getByText('—')).toBeInTheDocument();
    });

    it('offers no steps/mm change when the moves matched the measurements', () => {
        results({ a: 300, b: 400, c: 500 }, { x: 300, y: 400, z: 0 });

        expect(screen.queryByText('Update EEPROM Values')).toBeNull();
    });

    describe('steps/mm adjustment', () => {
        // moved 300 mm but measured 297 mm → X steps too low
        const showAdjustment = () =>
            results({ a: 297, b: 400, c: 495.2 }, { x: 300, y: 400, z: 0 });

        it('recommends new steps/mm when a move was off', () => {
            showAdjustment();

            expect(screen.getAllByText('Current: 200')).toHaveLength(2);
            // 200 × 300 / 297
            expect(screen.getAllByText('Recommended: 202.020').length).toBe(1);
            expect(screen.getAllByText('Recommended: 200.000').length).toBe(1);
        });

        it('writes $100 and $101 after confirming, then reads them back', () => {
            showAdjustment();

            fireEvent.click(screen.getByTestId('sq-update-step-per-mm'));

            expect(mockCommand).toHaveBeenCalledWith('gcode', [
                '$100=202.020',
                '$101=200.000',
                '$$',
            ]);
            expect(mockToast.info).toHaveBeenCalledWith(
                'Updated EEPROM values',
                { position: 'bottom-right' },
            );
        });

        it('does not show the adjustment for impossible measurements', () => {
            results({ a: 297, b: 400, c: 900 }, { x: 300, y: 400, z: 0 });
            expect(screen.queryByTestId('sq-update-step-per-mm')).toBeNull();
        });

        it('logs an error if sending the new values fails', () => {
            const errorSpy = jest
                .spyOn(console, 'error')
                .mockImplementation(() => {});
            mockCommand.mockImplementationOnce(() => {
                throw new Error('offline');
            });
            showAdjustment();

            fireEvent.click(screen.getByTestId('sq-update-step-per-mm'));

            expect(errorSpy).toHaveBeenCalledWith(
                'Failed to update EEPROM:',
                expect.any(Error),
            );
            expect(mockToast.info).not.toHaveBeenCalled();
            errorSpy.mockRestore();
        });
    });
});

//----------------------------------//
// ─── TriangleDiagram ─────────────//
//----------------------------------//

describe('TriangleDiagram', () => {
    const pointNumbers = (container: HTMLElement) =>
        [...container.querySelectorAll('div.stroke-black')].map(
            (d) => d.textContent,
        );

    it('shows point 1 while it is being marked', () => {
        mockCtx = makeCtx({ currentMainStep: 1, currentSubStep: 0 });
        mockCtx.mainSteps[1].subSteps = markingSubSteps(0);
        mockCtx.mainSteps[1].subSteps[0].buttonLabel = 'Mark Point 1';
        const { container } = render(<TriangleDiagram />);

        // the current Mark Point is counted, so point 1 shows and pulses
        expect(pointNumbers(container)).toEqual(['1']);
        expect(container.querySelector('.animate-pulse')).not.toBeNull();
    });

    it('shows points as they are marked', () => {
        mockCtx = withMarking(3, 3);
        const { container } = render(<TriangleDiagram />);
        expect(pointNumbers(container)).toEqual(['1', '2']);
    });

    it('shows the X move arrow and distance', () => {
        mockCtx = withMarking(1, 1);
        const { container } = render(<TriangleDiagram />);

        expect(container.textContent).toContain('300mm X-axis');
        expect(container.querySelector('line')).not.toBeNull();
    });

    it('shows the Y move arrow and distance', () => {
        mockCtx = withMarking(3, 3);
        const { container } = render(<TriangleDiagram />);
        expect(container.textContent).toContain('300mm Y-axis');
    });

    it('shows all points and "Measure" labels in the measuring step', () => {
        mockCtx = withMeasure(0, 0);
        const { container } = render(<TriangleDiagram />);

        expect(pointNumbers(container)).toEqual(['1', '2', '3']);
        expect(container.textContent).toContain('Measure 1-2');
        expect(container.textContent).toContain('Measure 2-3');
        expect(container.textContent).toContain('Measure 1-3');
        // the line being measured pulses
        expect(container.querySelector('path.animate-pulse')).not.toBeNull();
    });

    it('shows measured lengths in green', () => {
        mockCtx = withMeasure(2, 2);
        mockCtx.triangle = { a: 300, b: 400, c: 0 };
        const { container } = render(<TriangleDiagram />);

        expect(container.textContent).toContain('300mm');
        expect(container.textContent).toContain('400mm');
        expect(
            container.querySelectorAll('path.stroke-green-500'),
        ).toHaveLength(2);
    });

    it.each([
        [1, 'Measure Distance 2-3'],
        [2, 'Measure Distance 1-3'],
    ])('pulses the line being measured (%s)', (sub) => {
        mockCtx = withMeasure(sub, sub);
        const { container } = render(<TriangleDiagram />);
        expect(container.querySelectorAll('path.animate-pulse')).toHaveLength(
            1,
        );
    });

    it('shows no labels or arrows on the results step', () => {
        mockCtx = makeCtx({ currentMainStep: 0 });
        const { container } = render(<TriangleDiagram />);

        expect(pointNumbers(container)).toEqual(['1', '2', '3']);
        expect(container.querySelector('text')).toBeNull();
        expect(container.querySelector('line')).toBeNull();
    });
});

//----------------------------------//
// ─── Wizard set-up and page ──────//
//----------------------------------//

describe('XY Squaring wizard set-up', () => {
    const getWizard = () => {
        let wizard: any = null;
        const Probe = () => {
            wizard = useXYSquaringWizard();
            return null;
        };
        render(<Probe />);
        return wizard;
    };

    it('needs a connection and an idle machine', () => {
        const wizard = getWizard();

        expect(wizard.id).toBe('xy-squaring');
        expect(wizard.validations.map((v: any) => v.id)).toEqual([
            'connection',
            'active-state',
        ]);
        expect(wizard.helpUrl).toBe(
            'https://resources.sienci.com/view/gs-calibration-tools/',
        );
    });

    it('has three steps and ends on the results', () => {
        const [subWizard] = getWizard().subWizards;

        expect(subWizard.steps.map((s: any) => s.id)).toEqual([
            'landing',
            'mark-locations',
            'first-location',
        ]);
        expect(subWizard.steps[0].component).toBe(Landing);
        expect(subWizard.steps[1].component).toBe(MarkingStep);
        expect(subWizard.steps[2].component).toBe(MeasurementStep);
        expect(subWizard.completionPage).toBe(ResultsStep);
    });

    it('shows the jog panel first, then the diagram', () => {
        const [subWizard] = getWizard().subWizards;

        expect(subWizard.steps[0].secondaryContent[0].props).toEqual({
            hideRotary: true,
        });
        expect(subWizard.steps[1].secondaryContent[0].content).toBe(
            TriangleDiagram,
        );
        expect(subWizard.steps[2].secondaryContent[0].content).toBe(
            TriangleDiagram,
        );
    });
});

describe('Squaring page', () => {
    const historyLength = window.history.length;

    afterEach(() => {
        Object.defineProperty(window.history, 'length', {
            configurable: true,
            value: historyLength,
        });
    });

    it('shows the wizard inside the squaring state', () => {
        render(<Squaring />);

        expect(screen.getByTestId('squaring-provider')).toContainElement(
            screen.getByTestId('wizard'),
        );
        expect(mockWizardProps.wizard.id).toBe('xy-squaring');
    });

    it('goes back when leaving, if there is a page to go back to', () => {
        Object.defineProperty(window.history, 'length', {
            configurable: true,
            value: 3,
        });
        render(<Squaring />);

        act(() => mockWizardProps.onExit());

        expect(mockNavigate).toHaveBeenCalledWith(-1);
    });

    it('goes home when leaving with no history', () => {
        Object.defineProperty(window.history, 'length', {
            configurable: true,
            value: 1,
        });
        render(<Squaring />);

        act(() => mockWizardProps.onExit());

        expect(mockNavigate).toHaveBeenCalledWith('/');
    });
});
