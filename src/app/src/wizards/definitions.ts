/** biome-ignore-all lint/suspicious/noExplicitAny: <> */
import type { JSX } from 'react';

export interface WizardStep {
    title: string;
    substeps: {
        title: string;
        description: string | (() => JSX.Element) | (() => string);
        overlay: boolean;
        toolBanner?: boolean;
        actions?: {
            label: string;
            // Text on the action's button; defaults to "Run"
            buttonLabel?: string;
            gcodeLines?: string[];
            cb?: () => void;
        }[];
        actionTaken?: boolean;
    }[];
}

export interface ToolchangeWizardOptions {
    // Replaces the controller's modal tool (e.g. "T2") in the step text. The
    // job queue uses it: its boundaries aren't M6s, so the modal tool is stale.
    toolString?: string;
    // Skip the bit change; only take the Z reference with the installed bit
    referenceOnly?: boolean;
}

export interface WizardInstructions {
    intro: {
        icon: string;
        description: string;
    };
    firstRunOnly?: boolean;
    onStart: () => any;
    steps: WizardStep[];
}
