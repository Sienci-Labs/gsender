import { fireEvent, render, screen } from '@testing-library/react';
import { Confirm } from 'app/components/ConfirmationDialog/ConfirmationDialogLib.ts';
import { GRBL, JOB_STATUS, JOB_TYPES } from 'app/constants';
import { StatContext } from 'app/features/Stats/utils/StatContext.tsx';
import { convertMillisecondsToTimeStamp } from 'app/lib/datetime';
import { Jobs } from '../Jobs';

// ── Mocks ────────────────────────────────────────────

jest.mock('app/components/ConfirmationDialog/ConfirmationDialogLib.ts', () => ({
    Confirm: jest.fn(),
}));

// Capture the props given to SortableTable (columns, data, ...)
const mockSortableTable = jest.fn((_props: any) => (
    <div data-testid="sortable-table" />
));
jest.mock('app/components/SortableTable', () => ({
    __esModule: true,
    default: (props: any) => mockSortableTable(props),
}));

jest.mock('app/features/Stats/components/CardHeader.tsx', () => ({
    CardHeader: ({ children }: { children: React.ReactNode }) => (
        <h3 data-testid="card-header">{children}</h3>
    ),
}));

jest.mock('app/features/Stats/components/StatCard.tsx', () => ({
    StatCard: ({ children }: { children: React.ReactNode }) => (
        <div data-testid="stat-card">{children}</div>
    ),
}));

jest.mock('app/features/Stats/components/JobsPerComPort.tsx', () => ({
    JobsPerComPort: () => <div data-testid="jobs-per-com-port" />,
}));

jest.mock('app/features/Stats/components/RunTimePerComPort.tsx', () => ({
    RunTimePerComPort: () => <div data-testid="run-time-per-com-port" />,
}));

jest.mock('app/features/Stats/utils/StatContext.tsx', () => ({
    StatContext: require('react').createContext({}),
}));

jest.mock('app/lib/datetime', () => ({
    convertMillisecondsToTimeStamp: jest.fn((ms: number) => `TS(${ms})`),
}));

jest.mock('lucide-react', () => ({
    CheckCircle: (props: any) => (
        <span data-testid="icon-complete" data-color={props.color} />
    ),
    XCircle: (props: any) => (
        <span data-testid="icon-incomplete" data-color={props.color} />
    ),
}));

const mockConfirm = Confirm as jest.Mock;
const mockConvert = convertMillisecondsToTimeStamp as jest.Mock;

// ── Helpers ──────────────────────────────────────────

const sampleJobs = [
    {
        type: JOB_TYPES.JOB,
        file: 'part-1.nc',
        path: null,
        totalLines: 1200,
        port: 'COM3',
        controller: GRBL,
        startTime: new Date('2026-10-01T10:00:00'),
        endTime: new Date('2026-10-01T10:05:00'),
        jobStatus: JOB_STATUS.COMPLETE,
        duration: 300000,
    },
];

// Any status value other than COMPLETE (e.g. stopped / incomplete)
const NOT_COMPLETE = Object.values(JOB_STATUS).find(
    (v) => v !== JOB_STATUS.COMPLETE,
);

const mockClearJobHistory = jest.fn();

function renderJobs(context: any = {}) {
    const value = {
        jobs: sampleJobs,
        clearJobHistory: mockClearJobHistory,
        ...context,
    };
    return render(
        <StatContext.Provider value={value}>
            <Jobs />
        </StatContext.Provider>,
    );
}

function tableProps() {
    const calls = mockSortableTable.mock.calls;
    return calls[calls.length - 1][0];
}

function column(key: string) {
    return tableProps().columns.find((c: any) => c.accessorKey === key);
}

// Render what a column's cell() returns for a given value
function renderCell(key: string, value: any) {
    const cell = column(key).cell;
    return render(<>{cell({ renderValue: () => value })}</>);
}

function lastConfirmOptions() {
    const calls = mockConfirm.mock.calls;
    return calls[calls.length - 1][0];
}

beforeEach(() => {
    jest.clearAllMocks();
    mockClearJobHistory.mockResolvedValue(undefined);
});

// ─────────────────────────────────────────────
// Layout
// ─────────────────────────────────────────────
describe('Jobs - layout', () => {
    it('renders the Job History card with the table', () => {
        // happy path
        renderJobs();
        expect(screen.getByText('Job History')).toBeInTheDocument();
        expect(screen.getByTestId('sortable-table')).toBeInTheDocument();
    });

    it('renders the Clear button', () => {
        // happy path
        renderJobs();
        expect(
            screen.getByRole('button', { name: /clear/i }),
        ).toBeInTheDocument();
    });

    it('renders the Jobs per CNC and Run Time per CNC panels', () => {
        // happy path
        renderJobs();
        expect(screen.getByText('Jobs per CNC')).toBeInTheDocument();
        expect(screen.getByTestId('jobs-per-com-port')).toBeInTheDocument();
        expect(screen.getByText('Run Time per CNC')).toBeInTheDocument();
        expect(screen.getByTestId('run-time-per-com-port')).toBeInTheDocument();
    });
});

// ─────────────────────────────────────────────
// SortableTable props
// ─────────────────────────────────────────────
describe('Jobs - table setup', () => {
    it('passes the jobs from context to the table', () => {
        // happy path
        renderJobs();
        expect(tableProps().data).toBe(sampleJobs);
    });

    it('passes an empty list when there are no jobs', () => {
        // edge case
        renderJobs({ jobs: [] });
        expect(tableProps().data).toEqual([]);
    });

    it('sets the search placeholder and table height', () => {
        // happy path
        renderJobs();
        expect(tableProps().searchPlaceholder).toBe('Search past jobs...');
        expect(tableProps().height).toBe('h-[calc(100vh-260px)]');
    });

    it('provides one default row with safe empty values', () => {
        // regression safety net
        renderJobs();
        const defaults = tableProps().defaultData;
        expect(defaults).toHaveLength(1);
        expect(defaults[0]).toEqual(
            expect.objectContaining({
                type: JOB_TYPES.JOB,
                file: '',
                path: null,
                totalLines: 0,
                port: '',
                controller: GRBL,
                endTime: null,
                jobStatus: JOB_STATUS.COMPLETE,
                duration: 0,
            }),
        );
        expect(defaults[0].startTime).toBeInstanceOf(Date);
    });

    it('defines five columns in the expected order', () => {
        // regression safety net
        renderJobs();
        expect(tableProps().columns.map((c: any) => c.accessorKey)).toEqual([
            'file',
            'duration',
            'totalLines',
            'startTime',
            'jobStatus',
        ]);
    });

    it.each([
        ['file', 'File Name', 400],
        ['duration', 'Duration', 90],
        ['totalLines', '# Lines', 50],
        ['startTime', 'Start Time', 100],
        ['jobStatus', 'Status', 20],
    ])('column "%s" has header "%s" and size %s', (key, header, size) => {
        // happy path
        renderJobs();
        const col = column(key);
        expect(col.header()).toBe(header);
        expect(col.size).toBe(size);
    });

    it('uses the default cell for # Lines (no custom renderer)', () => {
        // edge case
        renderJobs();
        expect(column('totalLines').cell).toBeUndefined();
    });
});

// ─────────────────────────────────────────────
// Cell renderers
// ─────────────────────────────────────────────
describe('Jobs - cell renderers', () => {
    it('shows the file name and lets long names wrap', () => {
        // happy path
        renderJobs();
        renderCell('file', 'very_long_file_name_without_spaces.gcode');
        const el = screen.getByText('very_long_file_name_without_spaces.gcode');
        expect(el).toHaveClass('break-all');
    });

    it('formats duration with convertMillisecondsToTimeStamp', () => {
        // happy path
        renderJobs();
        renderCell('duration', 300000);
        expect(mockConvert).toHaveBeenCalledWith(300000);
        expect(screen.getByText('TS(300000)')).toBeInTheDocument();
    });

    it('converts a string duration to a number before formatting', () => {
        // edge case
        renderJobs();
        renderCell('duration', '4500');
        expect(mockConvert).toHaveBeenCalledWith(4500);
    });

    it('shows the start time in en-US local format', () => {
        // happy path
        renderJobs();
        const iso = '2026-10-01T10:00:00';
        renderCell('startTime', iso);
        expect(
            screen.getByText(new Date(iso).toLocaleString('en-US')),
        ).toBeInTheDocument();
    });

    it('shows "Invalid Date" for a bad start time', () => {
        // failure path - documents current behavior
        renderJobs();
        renderCell('startTime', 'not-a-date');
        expect(screen.getByText('Invalid Date')).toBeInTheDocument();
    });

    it('shows a green check for a complete job', () => {
        // happy path
        renderJobs();
        renderCell('jobStatus', JOB_STATUS.COMPLETE);
        expect(screen.getByTestId('icon-complete')).toHaveAttribute(
            'data-color',
            'green',
        );
        expect(screen.queryByTestId('icon-incomplete')).not.toBeInTheDocument();
    });

    it('shows a red X for a job that is not complete', () => {
        // failure path
        renderJobs();
        renderCell('jobStatus', NOT_COMPLETE);
        expect(screen.getByTestId('icon-incomplete')).toHaveAttribute(
            'data-color',
            'red',
        );
        expect(screen.queryByTestId('icon-complete')).not.toBeInTheDocument();
    });

    it('shows a red X for an unknown status', () => {
        // edge case
        renderJobs();
        renderCell('jobStatus', 'SOMETHING_ELSE');
        expect(screen.getByTestId('icon-incomplete')).toBeInTheDocument();
    });
});

// ─────────────────────────────────────────────
// Clear job history
// ─────────────────────────────────────────────
describe('Jobs - clear job history', () => {
    it('does not open the confirmation dialog before Clear is clicked', () => {
        // edge case
        renderJobs();
        expect(mockConfirm).not.toHaveBeenCalled();
    });

    it('opens the confirmation dialog with the right text', () => {
        // happy path
        renderJobs();
        fireEvent.click(screen.getByRole('button', { name: /clear/i }));
        expect(mockConfirm).toHaveBeenCalledTimes(1);
        expect(lastConfirmOptions()).toEqual(
            expect.objectContaining({
                title: 'Delete Job History',
                content: 'Are you sure you want to delete all job history?',
                confirmLabel: 'Confirm',
                cancelLabel: 'Cancel',
                onConfirm: expect.any(Function),
            }),
        );
    });

    it('does not clear anything just by opening the dialog (cancel path)', () => {
        // failure path
        renderJobs();
        fireEvent.click(screen.getByRole('button', { name: /clear/i }));
        expect(mockClearJobHistory).not.toHaveBeenCalled();
    });

    it('clears job history when confirmed', async () => {
        // happy path
        renderJobs();
        fireEvent.click(screen.getByRole('button', { name: /clear/i }));
        await lastConfirmOptions().onConfirm();
        expect(mockClearJobHistory).toHaveBeenCalledTimes(1);
    });

    it('does not crash when clearJobHistory is missing from context', async () => {
        // edge case - uses optional chaining
        renderJobs({ clearJobHistory: undefined });
        fireEvent.click(screen.getByRole('button', { name: /clear/i }));
        await expect(lastConfirmOptions().onConfirm()).resolves.toBeUndefined();
    });

    it('passes a failure from clearJobHistory back to the caller', async () => {
        // failure path
        mockClearJobHistory.mockRejectedValue(new Error('Server error'));
        renderJobs();
        fireEvent.click(screen.getByRole('button', { name: /clear/i }));
        await expect(lastConfirmOptions().onConfirm()).rejects.toThrow(
            'Server error',
        );
    });
});
