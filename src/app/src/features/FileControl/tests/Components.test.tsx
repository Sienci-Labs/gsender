import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import Divider from '../components/Divider';

jest.mock('app/components/Button', () => ({
    Button: ({ onClick, disabled, 'aria-label': ariaLabel, icon }: any) => (
        <button onClick={onClick} disabled={disabled} aria-label={ariaLabel}>
            {icon}
        </button>
    ),
}));

// AlertDialog mocked as always-rendered (no open/close gating), so trigger
// and action/cancel buttons are all present in the DOM simultaneously —
// consistent with the pattern used in ButtonControlGroup.test.tsx.
jest.mock('app/components/shadcn/AlertDialog.tsx', () => ({
    AlertDialog: ({ children }: any) => <div>{children}</div>,
    AlertDialogTrigger: ({ children }: any) => <div>{children}</div>,
    AlertDialogContent: ({ children }: any) => <div>{children}</div>,
    AlertDialogHeader: ({ children }: any) => <div>{children}</div>,
    AlertDialogTitle: ({ children }: any) => <div>{children}</div>,
    AlertDialogDescription: ({ children }: any) => <div>{children}</div>,
    AlertDialogFooter: ({ children }: any) => <div>{children}</div>,
    AlertDialogCancel: ({ children }: any) => <button>{children}</button>,
    AlertDialogAction: ({ children, onClick }: any) => (
        <button onClick={onClick}>{children}</button>
    ),
}));

jest.mock('app/components/Tooltip', () => ({
    Tooltip: ({ children }: any) => <>{children}</>,
}));

import { ReloadFileAlert } from '../components/ReloadFileAlert.tsx';

describe('ReloadFileAlert', () => {
    it('renders the trigger button with the "Reload File" aria-label', () => {
        render(
            <ReloadFileAlert fileLoaded={true} handleFileReload={jest.fn()} />,
        );

        expect(screen.getByLabelText('Reload File')).toBeInTheDocument();
    });

    it('disables the trigger button when fileLoaded is false', () => {
        render(
            <ReloadFileAlert fileLoaded={false} handleFileReload={jest.fn()} />,
        );

        expect(screen.getByLabelText('Reload File')).toBeDisabled();
    });

    it('enables the trigger button when fileLoaded is true', () => {
        render(
            <ReloadFileAlert fileLoaded={true} handleFileReload={jest.fn()} />,
        );

        expect(screen.getByLabelText('Reload File')).not.toBeDisabled();
    });

    it('renders the confirmation dialog content', () => {
        render(
            <ReloadFileAlert fileLoaded={true} handleFileReload={jest.fn()} />,
        );

        expect(screen.getByText('Are you sure?')).toBeInTheDocument();
        expect(
            screen.getByText('This will reload the current file from disk.'),
        ).toBeInTheDocument();
    });

    it('calls handleFileReload when the "Reload File" confirm action is clicked', () => {
        const handleFileReload = jest.fn();
        render(
            <ReloadFileAlert
                fileLoaded={true}
                handleFileReload={handleFileReload}
            />,
        );

        // Two elements share the accessible name "Reload File": the icon-only
        // trigger button (aria-label) and the text confirm action button.
        // Target the confirm action specifically by its visible text.
        fireEvent.click(
            screen.getByText('Reload File', { selector: 'button' }),
        );

        expect(handleFileReload).toHaveBeenCalledTimes(1);
    });

    it('does not call handleFileReload when Cancel is clicked', () => {
        const handleFileReload = jest.fn();
        render(
            <ReloadFileAlert
                fileLoaded={true}
                handleFileReload={handleFileReload}
            />,
        );

        fireEvent.click(screen.getByText('Cancel'));

        expect(handleFileReload).not.toHaveBeenCalled();
    });

    it('does not call handleFileReload merely from clicking the disabled trigger', () => {
        const handleFileReload = jest.fn();
        render(
            <ReloadFileAlert
                fileLoaded={false}
                handleFileReload={handleFileReload}
            />,
        );

        fireEvent.click(screen.getByLabelText('Reload File'));

        expect(handleFileReload).not.toHaveBeenCalled();
    });
});

describe('Divider', () => {
    it('renders without crashing', () => {
        const { container } = render(<Divider />);
        expect(container.firstChild).toBeInTheDocument();
    });
});
