import { render, screen, within } from '@testing-library/react';
import { StatParent } from '../StatParent';

// ── Mocks ────────────────────────────────────────────

jest.mock('app/features/Stats/components/StatMenu.tsx', () => ({
    StatMenu: () => <nav data-testid="stat-menu" />,
}));

jest.mock('app/features/Stats/utils/StatContext.tsx', () => ({
    StatsProvider: ({ children }: { children: React.ReactNode }) => (
        <div data-testid="stats-provider">{children}</div>
    ),
}));

// The router decides which sub-page (Jobs, Alarms, ...) renders in the Outlet
jest.mock('react-router', () => ({
    Outlet: () => <div data-testid="outlet">Current stats page</div>,
}));

// ─────────────────────────────────────────────
// Provider
// ─────────────────────────────────────────────
describe('StatParent - provider', () => {
    it('wraps the page in StatsProvider', () => {
        // happy path
        render(<StatParent />);
        expect(screen.getByTestId('stats-provider')).toBeInTheDocument();
    });

    it('puts the page content and the menu inside the provider', () => {
        // regression safety net - child pages need StatContext
        render(<StatParent />);
        const provider = screen.getByTestId('stats-provider');
        expect(within(provider).getByTestId('outlet')).toBeInTheDocument();
        expect(within(provider).getByTestId('stat-menu')).toBeInTheDocument();
    });

    it('uses a single provider', () => {
        // edge case
        render(<StatParent />);
        expect(screen.getAllByTestId('stats-provider')).toHaveLength(1);
    });
});

// ─────────────────────────────────────────────
// Page content and menu
// ─────────────────────────────────────────────
describe('StatParent - content', () => {
    it('renders the current stats sub-page through the Outlet', () => {
        // happy path
        render(<StatParent />);
        expect(screen.getByText('Current stats page')).toBeInTheDocument();
    });

    it('renders the stats menu', () => {
        // happy path
        render(<StatParent />);
        expect(screen.getByTestId('stat-menu')).toBeInTheDocument();
    });

    it('shows the page content before the menu', () => {
        // regression safety net
        render(<StatParent />);
        const outlet = screen.getByTestId('outlet');
        const menu = screen.getByTestId('stat-menu');
        expect(
            outlet.compareDocumentPosition(menu) &
                Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
    });

    it('keeps the content and menu in the same scrollable area', () => {
        // regression safety net
        render(<StatParent />);
        const outlet = screen.getByTestId('outlet');
        const menu = screen.getByTestId('stat-menu');
        expect(outlet.parentElement).toBe(menu.parentElement);
        expect(outlet.parentElement).toHaveClass('overflow-y-auto');
    });

    it.each(['outlet', 'stat-menu'])('renders %s exactly once', (testId) => {
        // regression safety net
        render(<StatParent />);
        expect(screen.getAllByTestId(testId)).toHaveLength(1);
    });
});
