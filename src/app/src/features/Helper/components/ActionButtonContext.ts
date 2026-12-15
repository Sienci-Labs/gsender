import { type ComponentType, createContext, type ReactNode } from 'react';

export interface WizardActionButtonProps {
    onActivate: () => void;
    disabled?: boolean;
    className?: string;
    children: ReactNode;
}

/** Lets a host swap the wizard's "Run" buttons for its own (the pendant
 * passes a hold-to-confirm button). Null, the default, keeps the plain
 * click button. */
export const WizardActionButtonContext =
    createContext<ComponentType<WizardActionButtonProps> | null>(null);
