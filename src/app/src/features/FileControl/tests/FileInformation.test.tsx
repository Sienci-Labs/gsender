import { render, screen } from '@testing-library/react';

// --- Shared mocks ---

let mockFileState: any = {};
let mockUnits = 'mm';

jest.mock('app/hooks/useTypedSelector', () => ({
    useTypedSelector: (selector: any) => selector({ file: mockFileState }),
}));

jest.mock('app/hooks/useWorkspaceState', () => ({
    useWorkspaceState: () => ({ units: mockUnits }),
}));

import Info from '../FileInformation/Info';
import LoadingAnimation from '../FileInformation/LoadingAnimation';
import Size from '../FileInformation/Size';

describe('LoadingAnimation', () => {
    it('renders without crashing', () => {
        const { container } = render(<LoadingAnimation />);
        expect(container.firstChild).toBeInTheDocument();
    });
});

describe('Size', () => {
    const makeBBox = () => ({
        delta: { x: 100, y: 50, z: 10, a: 0 },
        min: { x: 0, y: 0, z: 0, a: 0 },
        max: { x: 100, y: 50, z: 10, a: 0 },
    });

    beforeEach(() => {
        mockUnits = 'mm';
        mockFileState = { bbox: makeBBox(), usedAxes: ['X', 'Y', 'Z'] };
    });

    it('renders X, Y, Z rows with delta/min/max values in mm (no conversion)', () => {
        render(<Size />);

        expect(screen.getAllByText('100.00').length).toBeGreaterThan(0);
        expect(screen.getAllByText('50.00').length).toBeGreaterThan(0);
        expect(screen.getAllByText('10.00').length).toBeGreaterThan(0);
    });

    it('does not render an A row when usedAxes does not include "A"', () => {
        mockFileState = { bbox: makeBBox(), usedAxes: ['X', 'Y', 'Z'] };
        render(<Size />);

        expect(screen.queryByText('A')).not.toBeInTheDocument();
    });

    it('renders an A row when usedAxes includes "A"', () => {
        mockFileState = {
            bbox: {
                ...makeBBox(),
                delta: { ...makeBBox().delta, a: 45 },
                min: { ...makeBBox().min, a: 0 },
                max: { ...makeBBox().max, a: 45 },
            },
            usedAxes: ['X', 'Y', 'Z', 'A'],
        };
        render(<Size />);

        expect(screen.getByText('A')).toBeInTheDocument();
        expect(screen.getAllByText('45.00').length).toBeGreaterThan(0);
    });

    it('converts x/y/z values to inches when units is "in", but leaves the A axis unconverted', () => {
        mockUnits = 'in';
        mockFileState = {
            bbox: {
                delta: { x: 25.4, y: 25.4, z: 25.4, a: 45 },
                min: { x: 0, y: 0, z: 0, a: 0 },
                max: { x: 25.4, y: 25.4, z: 25.4, a: 45 },
            },
            usedAxes: ['X', 'Y', 'Z', 'A'],
        };
        render(<Size />);

        expect(screen.getAllByText('1.00').length).toBeGreaterThan(0);
        expect(screen.getAllByText('45.00').length).toBeGreaterThan(0);
    });
});

describe('Info', () => {
    beforeEach(() => {
        mockUnits = 'mm';
        mockFileState = {
            toolSet: ['T1', 'T2'],
            movementSet: ['F100', 'F200'],
            spindleSet: ['S1000', 'S2000'],
            estimatedTime: 90,
            fileModal: 'G21',
        };
    });

    it('renders a feedrate range when min and max differ', () => {
        render(<Info />);

        expect(screen.getByText('100-200 mm/min')).toBeInTheDocument();
    });

    it('renders a single feedrate value when min equals max', () => {
        mockFileState.movementSet = ['F150', 'F150'];
        render(<Info />);

        expect(screen.getByText('150 mm/min')).toBeInTheDocument();
    });

    it('renders spindle speed range', () => {
        render(<Info />);

        expect(screen.getByText('1000-2000 RPM')).toBeInTheDocument();
    });

    it('renders "None" for spindle speed when spindleSet is empty', () => {
        mockFileState.spindleSet = [];
        render(<Info />);

        expect(screen.getByText('None')).toBeInTheDocument();
    });

    it('renders tool count and list', () => {
        render(<Info />);

        expect(screen.getByText('2 (1,2)')).toBeInTheDocument();
    });

    it('renders "None" for tools when toolSet is empty', () => {
        mockFileState.toolSet = [];
        render(<Info />);

        const noneEls = screen.getAllByText('None');
        expect(noneEls.length).toBeGreaterThan(0);
    });

    describe('convertFeedrate', () => {
        it('converts inches-file feedrate to mm when user prefers mm', () => {
            mockFileState.fileModal = 'G20';
            mockFileState.movementSet = ['F10', 'F10'];
            mockUnits = 'mm';
            render(<Info />);

            expect(screen.getByText('254 mm/min')).toBeInTheDocument();
        });

        it('converts mm-file feedrate to inches when user prefers inches', () => {
            mockFileState.fileModal = 'G21';
            mockFileState.movementSet = ['F254', 'F254'];
            mockUnits = 'in';
            render(<Info />);

            expect(screen.getByText('10 in/min')).toBeInTheDocument();
        });

        it('does not convert when file units match user preference', () => {
            mockFileState.fileModal = 'G21';
            mockFileState.movementSet = ['F100', 'F100'];
            mockUnits = 'mm';
            render(<Info />);

            expect(screen.getByText('100 mm/min')).toBeInTheDocument();
        });
    });

    describe('formatEstimatedTime', () => {
        it('formats under a minute as seconds', () => {
            mockFileState.estimatedTime = 45;
            render(<Info />);

            expect(screen.getByText('45s')).toBeInTheDocument();
        });

        it('formats under an hour as minutes and seconds', () => {
            mockFileState.estimatedTime = 125;
            render(<Info />);

            expect(screen.getByText('2m 5s')).toBeInTheDocument();
        });

        it('formats an hour or more as hours and minutes', () => {
            mockFileState.estimatedTime = 3725;
            render(<Info />);

            expect(screen.getByText('1h 2m')).toBeInTheDocument();
        });
    });
});
