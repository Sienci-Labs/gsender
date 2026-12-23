import { fireEvent, render, screen } from '@testing-library/react';
import api from 'app/api';
import { Confirm } from 'app/components/ConfirmationDialog/ConfirmationDialogLib.ts';
import { Alarms } from 'app/features/Stats/Alarms';
import { StatContext } from 'app/features/Stats/utils/StatContext.tsx';

// ── Mocks ────────────────────────────────────────────

jest.mock('app/api', () => ({
    __esModule: true,
    default: {
        alarmList: {
            clearAll: jest.fn(),
        },
    },
}));

jest.mock('app/components/ConfirmationDialog/ConfirmationDialogLib.ts', () => ({
    Confirm: jest.fn(),
}));

jest.mock('app/features/Stats/components/AlarmListing.tsx', () => ({
    AlarmListing: () => <div data-testid="alarm-listing" />,
}));

jest.mock('app/features/Stats/components/Diagnostic.tsx', () => ({
    Diagnostic: (props: { compactOnSmall?: boolean }) => (
        <div
            data-testid="diagnostic"
            data-compact={String(Boolean(props.compactOnSmall))}
        />
    ),
}));

jest.mock('app/features/Stats/components/CardHeader.tsx', () => ({
    CardHeader: ({ children }: { children: React.ReactNode }) => (
        <h3 data-testid="card-header">{children}</h3>
    ),
}));

jest.mock('app/features/Stats/components/StatCard', () => ({
    StatCard: ({ children }: { children: React.ReactNode }) => (
        <div data-testid="stat-card">{children}</div>
    ),
}));

// Simple real context so the component can read setAlarms
jest.mock('app/features/Stats/utils/StatContext.tsx', () => ({
    StatContext: require('react').createContext({}),
}));

const mockConfirm = Confirm as jest.Mock;
const mockClearAll = api.alarmList.clearAll as jest.Mock;

// ── Helpers ──────────────────────────────────────────

const mockSetAlarms = jest.fn();

function renderAlarms() {
    return render(
        <StatContext.Provider value={{ setAlarms: mockSetAlarms } as any}>
            <Alarms />
        </StatContext.Provider>,
    );
}

function clickClearButton() {
    fireEvent.click(
        screen.getByRole('button', { name: /clear alarms & errors/i }),
    );
}

// Options object passed to Confirm on the most recent call
function lastConfirmOptions() {
    const calls = mockConfirm.mock.calls;
    return calls[calls.length - 1][0];
}

beforeEach(() => {
    jest.clearAllMocks();
    mockClearAll.mockResolvedValue(undefined);
});

// ─────────────────────────────────────────────
// Layout
// ─────────────────────────────────────────────
describe('Alarms - layout', () => {
    it('renders the Alarms & Errors card with the alarm list', () => {
        // happy path
        renderAlarms();
        expect(screen.getByText('Alarms & Errors')).toBeInTheDocument();
        expect(screen.getByTestId('alarm-listing')).toBeInTheDocument();
    });

    it('renders the Diagnostic File card in compact mode', () => {
        // happy path
        renderAlarms();
        expect(screen.getByText('Diagnostic File')).toBeInTheDocument();
        expect(screen.getByTestId('diagnostic')).toHaveAttribute(
            'data-compact',
            'true',
        );
    });

    it('renders the Clear Alarms & Errors card with its warning text', () => {
        // happy path
        renderAlarms();
        expect(
            screen.getAllByTestId('card-header').map((h) => h.textContent),
        ).toContain('Clear Alarms & Errors');
        expect(
            screen.getByText(/this action\s+cannot be undone/i),
        ).toBeInTheDocument();
    });

    it('renders three stat cards', () => {
        // regression safety net
        renderAlarms();
        expect(screen.getAllByTestId('stat-card')).toHaveLength(3);
    });

    it('renders the Clear Alarms & Errors button', () => {
        // happy path
        renderAlarms();
        expect(
            screen.getByRole('button', { name: /clear alarms & errors/i }),
        ).toBeInTheDocument();
    });
});

// ─────────────────────────────────────────────
// Clear button and confirmation dialog
// ─────────────────────────────────────────────
describe('Alarms - clear confirmation', () => {
    it('does not open the confirmation dialog before the button is clicked', () => {
        // edge case
        renderAlarms();
        expect(mockConfirm).not.toHaveBeenCalled();
    });

    it('opens the confirmation dialog when the button is clicked', () => {
        // happy path
        renderAlarms();
        clickClearButton();
        expect(mockConfirm).toHaveBeenCalledTimes(1);
    });

    it('passes the correct title, message and button labels to the dialog', () => {
        // happy path
        renderAlarms();
        clickClearButton();
        expect(lastConfirmOptions()).toEqual(
            expect.objectContaining({
                title: 'Delete History',
                content:
                    'Are you sure you want to delete all alarm/error history?',
                confirmLabel: 'Confirm',
                cancelLabel: 'Cancel',
                onConfirm: expect.any(Function),
            }),
        );
    });

    it('does not clear anything just by opening the dialog (cancel path)', () => {
        // failure path - user opens the dialog and cancels
        renderAlarms();
        clickClearButton();
        expect(mockClearAll).not.toHaveBeenCalled();
        expect(mockSetAlarms).not.toHaveBeenCalled();
    });

    it('opens the dialog again on each click', () => {
        // edge case
        renderAlarms();
        clickClearButton();
        clickClearButton();
        expect(mockConfirm).toHaveBeenCalledTimes(2);
    });
});

// ─────────────────────────────────────────────
// Confirming the clear
// ─────────────────────────────────────────────
describe('Alarms - confirming clear', () => {
    it('clears alarms on the server when confirmed', async () => {
        // happy path
        renderAlarms();
        clickClearButton();
        await lastConfirmOptions().onConfirm();
        expect(mockClearAll).toHaveBeenCalledTimes(1);
    });

    it('empties the alarm list after the server clear succeeds', async () => {
        // happy path
        renderAlarms();
        clickClearButton();
        await lastConfirmOptions().onConfirm();
        expect(mockSetAlarms).toHaveBeenCalledTimes(1);
        expect(mockSetAlarms).toHaveBeenCalledWith([]);
    });

    it('waits for the server clear before emptying the list', async () => {
        // regression safety net - order matters
        let resolveClear: () => void = () => {};
        mockClearAll.mockReturnValue(
            new Promise<void>((resolve) => {
                resolveClear = resolve;
            }),
        );

        renderAlarms();
        clickClearButton();
        const pending = lastConfirmOptions().onConfirm();

        expect(mockClearAll).toHaveBeenCalledTimes(1);
        expect(mockSetAlarms).not.toHaveBeenCalled();

        resolveClear();
        await pending;
        expect(mockSetAlarms).toHaveBeenCalledWith([]);
    });

    it('does not empty the list if the server clear fails', async () => {
        // failure path
        mockClearAll.mockRejectedValue(new Error('Network error'));

        renderAlarms();
        clickClearButton();
        await expect(lastConfirmOptions().onConfirm()).rejects.toThrow(
            'Network error',
        );
        expect(mockSetAlarms).not.toHaveBeenCalled();
    });
});
