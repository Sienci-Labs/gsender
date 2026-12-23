import { fireEvent, render, screen } from '@testing-library/react';
import { useSelector } from 'react-redux';
import About from '../About';
import useGetReleaseNotes from '../utils/useGetReleaseNotes';

// ── Mocks ────────────────────────────────────────────

jest.mock('../utils/useGetReleaseNotes', () => ({
    __esModule: true,
    default: jest.fn(),
}));

jest.mock('react-redux', () => ({
    useSelector: jest.fn(),
}));

jest.mock('app/features/Stats/components/UpdateGSender.tsx', () => ({
    UpdateGSender: ({ notes }: { notes?: string[] }) => (
        <div data-testid="update-gsender">
            {notes ? notes.join(' | ') : 'no-notes'}
        </div>
    ),
}));

jest.mock('app-root/package.json', () => ({
    version: '9.9.9-test',
}));

// Render the markdown source as plain text so tests can check its content
jest.mock('react-markdown', () => ({
    __esModule: true,
    default: ({ children }: { children: string }) => (
        <div data-testid="release-markdown">{children}</div>
    ),
}));

const mockUseGetReleaseNotes = useGetReleaseNotes as jest.Mock;
const mockUseSelector = useSelector as jest.Mock;

// ── Helpers ──────────────────────────────────────────

const mockFetchReleaseNotes = jest.fn();

const sampleReleases = [
    {
        version: '1.5.0',
        date: '2026-10-01',
        notes: ['Added planning lines', 'Fixed jog bug'],
    },
    {
        version: '1.4.9',
        date: '2026-09-01',
        notes: ['Improved probing'],
    },
];

function setReleaseNotes({
    releaseNotes = sampleReleases,
    status = 'success',
}: {
    releaseNotes?: any[];
    status?: string;
} = {}) {
    mockUseGetReleaseNotes.mockReturnValue({
        releaseNotes,
        status,
        fetchReleaseNotes: mockFetchReleaseNotes,
    });
}
function setStore({ hasUpdate = false, releaseNotes = [] as string[] } = {}) {
    const mockState = { gSenderInfo: { hasUpdate, releaseNotes } };
    mockUseSelector.mockImplementation((selector: (s: any) => any) =>
        selector(mockState),
    );
}

beforeEach(() => {
    jest.clearAllMocks();
    setReleaseNotes();
    setStore();
});

// ─────────────────────────────────────────────
// Static Information
// ─────────────────────────────────────────────
describe('About - static info', () => {
    it('renders the gSender name, companu and Version', () => {
        // happy path
        render(<About />);
        expect(
            screen.getByRole('heading', { name: 'gSender' }),
        ).toBeInTheDocument();
        expect(screen.getByText('By Sienci Labs')).toBeInTheDocument();
        expect(screen.getByText('Version 9.9.9-test')).toBeInTheDocument();
    });

    it('renders the gSender logo and Canada flag Images', () => {
        // happy path
        render(<About />);
        expect(screen.getByAltText('gSender Logo')).toBeInTheDocument();
        expect(screen.getByAltText('Canada Flag')).toBeInTheDocument();
        expect(screen.getByText('Made in Canada')).toBeInTheDocument();
    });

    it('shows the current year in the copyright', () => {
        // for regression - year must be hardcoded
        render(<About />);
        const year = new Date().getFullYear();
        expect(
            screen.getByText(`Copyright © ${year} Sienci Labs Inc.`),
        ).toBeInTheDocument();
    });

    it('links to the GPLv3 license in a new tab ', () => {
        // happy path
        render(<About />);
        const link = screen.getByRole('link', { name: 'GNU GPLv3 License' });
        expect(link).toHaveAttribute(
            'href',
            'https://github.com/Sienci-Labs/gsender/blob/master/LICENSE',
        );
        expect(link).toHaveAttribute('target', '_blank');
        expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    });

    it('renders the GSender description', () => {
        // happy path
        render(<About />);
        expect(
            screen.getByText(/free and feature-packed CNC control software/i),
        ).toBeInTheDocument();
    });
});

// ─────────────────────────────────────────────
// Team list
// ─────────────────────────────────────────────
describe('About - team', () => {
    // Names change over time, so these tests check the list's structure,
    // not specific people.
    const getMembers = (container: HTMLElement) =>
        Array.from(container.querySelectorAll('strong')).filter((el) =>
            el.parentElement?.textContent?.includes(`${el.textContent} (`),
        );

    it('renders the gSender Team heading', () => {
        render(<About />);
        expect(
            screen.getByRole('heading', { name: 'gSender Team' }),
        ).toBeInTheDocument();
    });

    it('shows at least one team member in bold with a title in brackets', () => {
        const { container } = render(<About />);
        const members = getMembers(container);
        expect(members.length).toBeGreaterThan(0);
        members.forEach((el) => {
            expect(el.parentElement?.textContent).toMatch(/\(.+\)/);
        });
    });

    it('separates members with commas but has no trailing comma', () => {
        // edge case
        const { container } = render(<About />);
        const members = getMembers(container);
        const first = members[0].parentElement;
        const last = members[members.length - 1].parentElement;
        if (members.length > 1) {
            expect(first?.textContent?.endsWith(', ')).toBe(true);
        }
        expect(last?.textContent?.endsWith(', ')).toBe(false);
    });
});
// ─────────────────────────────────────────────
// Release notes states
// ─────────────────────────────────────────────
describe('About - release notes', () => {
    it('shows the Release Notes section and GitHub link when there is no update', () => {
        // happy path
        render(<About />);
        expect(
            screen.getByRole('heading', { name: 'Release Notes' }),
        ).toBeInTheDocument();
        const link = screen.getByRole('link', {
            name: /see all latest updates made/i,
        });
        expect(link).toHaveAttribute(
            'href',
            'https://github.com/Sienci-Labs/gsender',
        );
        expect(link).toHaveAttribute('target', '_blank');
    });

    it('shows a loading spinner while release notes are loading', () => {
        // edge case
        setReleaseNotes({ status: 'loading', releaseNotes: [] });
        const { container } = render(<About />);
        expect(container.querySelector('.animate-spin')).toBeInTheDocument();
        expect(
            screen.queryByTestId('release-markdown'),
        ).not.toBeInTheDocument();
    });

    it('calls fetchReleaseNotes when Retry is clicked after an error', () => {
        // failure path
        setReleaseNotes({ status: 'error', releaseNotes: [] });
        render(<About />);
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect(mockFetchReleaseNotes).toHaveBeenCalledTimes(1);
    });

    it('shows "No release notes found" when the list is empty', () => {
        // edge case
        setReleaseNotes({ status: 'success', releaseNotes: [] });
        render(<About />);
        expect(screen.getByText('No release notes found')).toBeInTheDocument();
    });

    it('calls fetchReleaseNotes when Retry is clicked on an empty list', () => {
        // edge case
        setReleaseNotes({ status: 'success', releaseNotes: [] });
        render(<About />);
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect(mockFetchReleaseNotes).toHaveBeenCalledTimes(1);
    });

    it('renders one markdown block per release', () => {
        // happy path
        render(<About />);
        expect(screen.getAllByTestId('release-markdown')).toHaveLength(2);
    });

    it('formats each release as a version/date heading and bullet notes', () => {
        // happy path
        render(<About />);
        const [first, second] = screen.getAllByTestId('release-markdown');
        expect(first.textContent).toBe(
            '### 1.5.0 (2026-10-01)\n\n- Added planning lines\n- Fixed jog bug',
        );
        expect(second.textContent).toBe(
            '### 1.4.9 (2026-09-01)\n\n- Improved probing',
        );
    });

    it('renders a release with no notes as a heading only', () => {
        // edge case
        setReleaseNotes({
            releaseNotes: [{ version: '2.0.0', date: '2026-10-20', notes: [] }],
        });
        render(<About />);
        expect(screen.getByTestId('release-markdown').textContent).toBe(
            '### 2.0.0 (2026-10-20)\n\n',
        );
    });

    it('does not show UpdateGSender when there is no update', () => {
        // regression safety net
        render(<About />);
        expect(screen.queryByTestId('update-gsender')).not.toBeInTheDocument();
    });
});

// ─────────────────────────────────────────────
// Update available
// ─────────────────────────────────────────────
describe('About - update available', () => {
    it('shows UpdateGSender with the update release notes', () => {
        // happy path
        setStore({ hasUpdate: true, releaseNotes: ['New feature', 'Bug fix'] });
        render(<About />);
        expect(screen.getByTestId('update-gsender')).toHaveTextContent(
            'New feature | Bug fix',
        );
    });

    it('hides the Release Notes section when an update is available', () => {
        // happy path
        setStore({ hasUpdate: true, releaseNotes: ['New feature'] });
        render(<About />);
        expect(
            screen.queryByRole('heading', { name: 'Release Notes' }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByTestId('release-markdown'),
        ).not.toBeInTheDocument();
    });

    it('still shows the team and version when an update is available', () => {
        // regression safety net
        setStore({ hasUpdate: true });
        render(<About />);
        expect(screen.getByText('Version 9.9.9-test')).toBeInTheDocument();
        expect(
            screen.getByRole('heading', { name: 'gSender Team' }),
        ).toBeInTheDocument();
    });
});
