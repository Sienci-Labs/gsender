import { render, screen } from '@testing-library/react';
import ProbeCircuitStatus from '../ProbeCircuitStatus';

describe('ProbeCircuitStatus', () => {
    describe('when not connected', () => {
        it('shows "No device connected" regardless of probeActive', () => {
            render(
                <ProbeCircuitStatus connected={false} probeActive={false} />,
            );

            expect(screen.getByText('No device connected')).toBeInTheDocument();
        });

        it('does not render the status indicator circle', () => {
            render(<ProbeCircuitStatus connected={false} probeActive={true} />);

            expect(
                screen.queryByLabelText('Touch detected'),
            ).not.toBeInTheDocument();
            expect(screen.queryByLabelText('No touch')).not.toBeInTheDocument();
        });

        it('does not show "Touch detected" or "No touch" text', () => {
            render(<ProbeCircuitStatus connected={false} probeActive={true} />);

            expect(
                screen.queryByText('Touch detected'),
            ).not.toBeInTheDocument();
            expect(screen.queryByText('No touch')).not.toBeInTheDocument();
        });
    });

    describe('when connected and probe is not active', () => {
        it('renders the indicator with aria-label "No touch"', () => {
            render(<ProbeCircuitStatus connected={true} probeActive={false} />);

            expect(screen.getByLabelText('No touch')).toBeInTheDocument();
        });

        it('shows "No touch" text', () => {
            render(<ProbeCircuitStatus connected={true} probeActive={false} />);

            expect(screen.getByText('No touch')).toBeInTheDocument();
        });

        it('applies the red background class to the indicator', () => {
            render(<ProbeCircuitStatus connected={true} probeActive={false} />);

            expect(screen.getByLabelText('No touch')).toHaveClass('bg-red-500');
            expect(screen.getByLabelText('No touch')).not.toHaveClass(
                'bg-green-500',
            );
        });

        it('does not show "No device connected"', () => {
            render(<ProbeCircuitStatus connected={true} probeActive={false} />);

            expect(
                screen.queryByText('No device connected'),
            ).not.toBeInTheDocument();
        });
    });

    describe('when connected and probe is active', () => {
        it('renders the indicator with aria-label "Touch detected"', () => {
            render(<ProbeCircuitStatus connected={true} probeActive={true} />);

            expect(screen.getByLabelText('Touch detected')).toBeInTheDocument();
        });

        it('shows "Touch detected" text', () => {
            render(<ProbeCircuitStatus connected={true} probeActive={true} />);

            // "Touch detected" appears both as the aria-label/title on the circle
            // and as the separate status text below it — assert at least one match.
            expect(
                screen.getAllByText('Touch detected').length,
            ).toBeGreaterThan(0);
        });

        it('applies the green background class to the indicator', () => {
            render(<ProbeCircuitStatus connected={true} probeActive={true} />);

            expect(screen.getByLabelText('Touch detected')).toHaveClass(
                'bg-green-500',
            );
            expect(screen.getByLabelText('Touch detected')).not.toHaveClass(
                'bg-red-500',
            );
        });
    });

    describe('title attribute', () => {
        it('sets title to match the aria-label for both states', () => {
            const { rerender } = render(
                <ProbeCircuitStatus connected={true} probeActive={false} />,
            );
            expect(screen.getByLabelText('No touch')).toHaveAttribute(
                'title',
                'No touch',
            );

            rerender(
                <ProbeCircuitStatus connected={true} probeActive={true} />,
            );
            expect(screen.getByLabelText('Touch detected')).toHaveAttribute(
                'title',
                'Touch detected',
            );
        });
    });
});
