/* Unit tests for Stats > JobResultsChart:
1. EmptyDataPlaceholder
2. When the pie chart vs the "No data" placeholder is shown
3. Data and options passed to the pie chart
4. Chart.js plugin registration */

import { render, screen } from '@testing-library/react';
import { Chart as ChartJS } from 'chart.js';
import { StatContext } from 'app/features/Stats/utils/StatContext.tsx';
import { EmptyDataPlaceholder, JobResultsChart } from '../JobResultsChart';

// ── Mocks ────────────────────────────────────────────

jest.mock('chart.js', () => ({
    Chart: { register: jest.fn() },
    ArcElement: 'ArcElement',
    Tooltip: 'Tooltip',
    Legend: 'Legend',
}));

// Capture the props given to <Pie> so the tests can check data/options
const mockPie = jest.fn((_props: any) => <div data-testid="pie-chart" />);
jest.mock('react-chartjs-2', () => ({
    Pie: (props: any) => mockPie(props),
}));

jest.mock('app/features/Stats/utils/StatContext.tsx', () => ({
    StatContext: require('react').createContext({}),
}));

// register() runs once when the module loads, so save its calls before any clearing
const registerCalls = [...(ChartJS.register as jest.Mock).mock.calls];

// ── Helpers ──────────────────────────────────────────

const sampleJobs = [{ id: 1 }, { id: 2 }, { id: 3 }];

function renderChart({
    isConnected = true,
    filteredJobs = sampleJobs as any[],
    completeJobs = 2,
    incompleteJobs = 1,
} = {}) {
    const value = {
        isConnected,
        filteredJobs,
        jobStats: { completeJobs, incompleteJobs },
    } as any;

    return render(
        <StatContext.Provider value={value}>
            <JobResultsChart />
        </StatContext.Provider>,
    );
}

function lastPieProps() {
    const calls = mockPie.mock.calls;
    return calls[calls.length - 1][0];
}

beforeEach(() => {
    mockPie.mockClear();
});

// ─────────────────────────────────────────────
// Chart.js registration
// ─────────────────────────────────────────────
describe('JobResultsChart - Chart.js setup', () => {
    it('registers the ArcElement, Tooltip and Legend plugins once', () => {
        // happy path
        expect(registerCalls).toHaveLength(1);
        expect(registerCalls[0]).toEqual(['ArcElement', 'Tooltip', 'Legend']);
    });
});

// ─────────────────────────────────────────────
// EmptyDataPlaceholder
// ─────────────────────────────────────────────
describe('EmptyDataPlaceholder', () => {
    it('shows the "No data to display" message', () => {
        // happy path
        render(<EmptyDataPlaceholder />);
        expect(screen.getByText('No data to display')).toBeInTheDocument();
    });
});

// ─────────────────────────────────────────────
// Placeholder vs chart
// ─────────────────────────────────────────────
describe('JobResultsChart - placeholder vs chart', () => {
    it('shows the pie chart when connected and there are jobs', () => {
        // happy path
        renderChart();
        expect(screen.getByTestId('pie-chart')).toBeInTheDocument();
        expect(
            screen.queryByText('No data to display'),
        ).not.toBeInTheDocument();
    });

    it('shows the placeholder when not connected', () => {
        // failure path
        renderChart({ isConnected: false });
        expect(screen.getByText('No data to display')).toBeInTheDocument();
        expect(screen.queryByTestId('pie-chart')).not.toBeInTheDocument();
    });

    it('shows the placeholder when connected but there are no jobs', () => {
        // edge case
        renderChart({ filteredJobs: [] });
        expect(screen.getByText('No data to display')).toBeInTheDocument();
        expect(screen.queryByTestId('pie-chart')).not.toBeInTheDocument();
    });

    it('shows the placeholder when not connected and there are no jobs', () => {
        // edge case
        renderChart({ isConnected: false, filteredJobs: [] });
        expect(screen.getByText('No data to display')).toBeInTheDocument();
        expect(screen.queryByTestId('pie-chart')).not.toBeInTheDocument();
    });

    it.each([
        [true, 3],
        [true, 0],
        [false, 3],
        [false, 0],
    ])(
        'never shows both the chart and the placeholder (connected=%s, jobs=%s)',
        (isConnected, jobCount) => {
            // regression safety net
            renderChart({
                isConnected,
                filteredJobs: sampleJobs.slice(0, jobCount),
            });
            const chartShown = screen.queryByTestId('pie-chart') !== null;
            const placeholderShown =
                screen.queryByText('No data to display') !== null;
            expect(chartShown !== placeholderShown).toBe(true);
        },
    );

    it('switches from placeholder to chart when the machine connects', () => {
        // regression safety net
        const { rerender } = renderChart({ isConnected: false });
        expect(screen.getByText('No data to display')).toBeInTheDocument();

        rerender(
            <StatContext.Provider
                value={
                    {
                        isConnected: true,
                        filteredJobs: sampleJobs,
                        jobStats: { completeJobs: 2, incompleteJobs: 1 },
                    } as any
                }
            >
                <JobResultsChart />
            </StatContext.Provider>,
        );
        expect(screen.getByTestId('pie-chart')).toBeInTheDocument();
        expect(
            screen.queryByText('No data to display'),
        ).not.toBeInTheDocument();
    });
});

// ─────────────────────────────────────────────
// Data passed to the pie chart
// ─────────────────────────────────────────────
describe('JobResultsChart - chart data', () => {
    it('uses Complete and Incomplete as the labels', () => {
        // happy path
        renderChart();
        expect(lastPieProps().data.labels).toEqual(['Complete', 'Incomplete']);
    });

    it('passes complete and incomplete job counts in that order', () => {
        // happy path
        renderChart({ completeJobs: 7, incompleteJobs: 4 });
        const dataset = lastPieProps().data.datasets[0];
        expect(dataset.label).toBe('Jobs');
        expect(dataset.data).toEqual([7, 4]);
    });

    it('uses blue for complete and orange for incomplete', () => {
        // regression safety net
        renderChart();
        expect(lastPieProps().data.datasets[0].backgroundColor).toEqual([
            '#659dd2',
            '#C7813F',
        ]);
    });

    it('has exactly one dataset', () => {
        // regression safety net
        renderChart();
        expect(lastPieProps().data.datasets).toHaveLength(1);
    });

    it('is responsive and does not keep a fixed aspect ratio', () => {
        // happy path
        renderChart();
        expect(lastPieProps().options).toEqual({
            responsive: true,
            maintainAspectRatio: false,
        });
    });

    it('still draws the chart when there are jobs but both counts are 0', () => {
        // edge case - chart is shown based on filteredJobs, not on the counts
        renderChart({ completeJobs: 0, incompleteJobs: 0 });
        expect(screen.getByTestId('pie-chart')).toBeInTheDocument();
        expect(lastPieProps().data.datasets[0].data).toEqual([0, 0]);
    });

    it('does not render the chart component at all when showing the placeholder', () => {
        // regression safety net
        renderChart({ isConnected: false });
        expect(mockPie).not.toHaveBeenCalled();
    });
});
