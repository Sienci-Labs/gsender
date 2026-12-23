import { render, screen, within } from '@testing-library/react';
import { Maintenance } from '../Maintenance';

// ── Mocks: child components are tested separately ────

jest.mock('app/features/Stats/components/CardHeader.tsx', () => ({
    CardHeader: ({
        children,
        link,
        linkLabel,
    }: {
        children: React.ReactNode;
        link?: string;
        linkLabel?: string;
    }) => (
        <h3
            data-testid="card-header"
            data-link={link ?? ''}
            data-link-label={linkLabel ?? ''}
        >
            {children}
        </h3>
    ),
}));

jest.mock('app/features/Stats/components/MaintenanceList.tsx', () => ({
    MaintenanceList: () => <div data-testid="maintenance-list" />,
}));

jest.mock('app/features/Stats/components/MaintenancePreview.tsx', () => ({
    MaintenancePreview: (props: { limit?: number }) => (
        <div
            data-testid="maintenance-preview"
            data-limit={
                props.limit === undefined ? 'none' : String(props.limit)
            }
        />
    ),
}));

jest.mock('app/features/Stats/components/StatCard.tsx', () => ({
    StatCard: ({ children }: { children: React.ReactNode }) => (
        <div data-testid="stat-card">{children}</div>
    ),
}));

// ── Helpers ──────────────────────────────────────────

function renderMaintenance() {
    render(<Maintenance />);
    const [listCard, previewCard] = screen.getAllByTestId('stat-card');
    return { listCard, previewCard };
}

// ─────────────────────────────────────────────
// Layout
// ─────────────────────────────────────────────
describe('Maintenance - layout', () => {
    it('renders two stat cards', () => {
        // happy path
        render(<Maintenance />);
        expect(screen.getAllByTestId('stat-card')).toHaveLength(2);
    });

    it('shows the card headers in order: Maintenance, then Upcoming Maintenance', () => {
        // regression safety net
        render(<Maintenance />);
        const headers = screen
            .getAllByTestId('card-header')
            .map((h) => h.textContent);
        expect(headers).toEqual(['Maintenance', 'Upcoming Maintenance']);
    });

    it('card headers have no links (this is already the maintenance page)', () => {
        // edge case
        render(<Maintenance />);
        for (const h of screen.getAllByTestId('card-header')) {
            expect(h).toHaveAttribute('data-link', '');
            expect(h).toHaveAttribute('data-link-label', '');
        }
    });
});

// ─────────────────────────────────────────────
// Maintenance list card
// ─────────────────────────────────────────────
describe('Maintenance - list card', () => {
    it('shows the full maintenance list under the "Maintenance" header', () => {
        // happy path
        const { listCard } = renderMaintenance();
        expect(within(listCard).getByText('Maintenance')).toBeInTheDocument();
        expect(
            within(listCard).getByTestId('maintenance-list'),
        ).toBeInTheDocument();
    });

    it('does not show the preview in the list card', () => {
        // regression safety net
        const { listCard } = renderMaintenance();
        expect(
            within(listCard).queryByTestId('maintenance-preview'),
        ).not.toBeInTheDocument();
    });
});

// ─────────────────────────────────────────────
// Upcoming maintenance preview card
// ─────────────────────────────────────────────
describe('Maintenance - upcoming preview card', () => {
    it('shows the preview under the "Upcoming Maintenance" header', () => {
        // happy path
        const { previewCard } = renderMaintenance();
        expect(
            within(previewCard).getByText('Upcoming Maintenance'),
        ).toBeInTheDocument();
        expect(
            within(previewCard).getByTestId('maintenance-preview'),
        ).toBeInTheDocument();
    });

    it('limits the preview to 6 items', () => {
        // happy path
        const { previewCard } = renderMaintenance();
        expect(
            within(previewCard).getByTestId('maintenance-preview'),
        ).toHaveAttribute('data-limit', '6');
    });

    it('does not show the full list in the preview card', () => {
        // regression safety net
        const { previewCard } = renderMaintenance();
        expect(
            within(previewCard).queryByTestId('maintenance-list'),
        ).not.toBeInTheDocument();
    });
});

// ─────────────────────────────────────────────
// No duplicates
// ─────────────────────────────────────────────
describe('Maintenance - no duplicate components', () => {
    it.each(['maintenance-list', 'maintenance-preview'])(
        'renders %s exactly once',
        (testId) => {
            // regression safety net
            render(<Maintenance />);
            expect(screen.getAllByTestId(testId)).toHaveLength(1);
        },
    );
});
