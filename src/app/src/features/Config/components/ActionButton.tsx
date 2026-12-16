import React, { JSX } from 'react';

export interface ActionButtonProps {
    onClick?: () => void;
    icon: JSX.Element;
    label: string;
    disabled?: boolean;
    testId?: string;
}

export const ActionButton = React.forwardRef(function ActionButton(
    {
        icon,
        onClick,
        label,
        disabled = false,
        testId = undefined,
    }: ActionButtonProps,
    ref: React.ForwardedRef<HTMLButtonElement>,
): JSX.Element {
    return (
        <button
            ref={ref}
            onClick={onClick}
            disabled={disabled}
            className="inline-flex flex-col min-w-0 max-w-full overflow-hidden disabled:bg-gray-200 disabled:text-gray-300 disabled:cursor-not-allowed items-center justify-center px-5 group group-hover:text-blue-500 hover:bg-gray-50 dark:hover:bg-gray-800"
            data-testid={testId}
        >
            <span className="enabled:group-hover:text-blue-500 text-gray-600 dark:text-white">
                {icon}
            </span>
            <span
                className="block w-full max-w-full truncate whitespace-nowrap text-center text-sm text-gray-600 enabled:group-hover:text-blue-500 dark:text-white"
                title={label}
            >
                {label}
            </span>
        </button>
    );
});
