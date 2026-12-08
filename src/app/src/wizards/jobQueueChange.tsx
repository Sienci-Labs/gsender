/*
 * Copyright (C) 2026 Sienci Labs Inc.
 *
 * This file is part of gSender.
 *
 * gSender is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, under version 3 of the License.
 *
 * gSender is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with gSender.  If not, see <https://www.gnu.org/licenses/>.
 *
 * Contact for information regarding this program and its license
 * can be sent through gSender@sienci.com or mailed to the main office
 * of Sienci Labs Inc. in Waterloo, Ontario, Canada.
 *
 */

import { i18n } from 'app/i18n';
import store from 'app/store';
import { store as reduxStore } from 'app/store/redux';
import get from 'lodash/get';
import type { ReactNode } from 'react';
import type { WizardInstructions, WizardStep } from './definitions';

export interface JobQueueWizardEntry {
    name: string;
    bitLabel: string;
    toolNumber: number | null;
}

export interface JobQueueWizardInfo {
    entry: JobQueueWizardEntry;
    index: number;
    total: number;
}

/**
 * Raise Z before the XY check move. Built when the wizard opens, so it can't
 * look at the current Z; it always retracts.
 *  - Homed machines go to a fixed machine height (the safe retract height, or
 *    5mm below the top when none is set).
 *  - Without homing, machine coordinates mean nothing, so lift incrementally.
 */
export const getQueueRetractCode = (): string[] => {
    const retractHeight = Math.abs(
        Number(store.get('workspace.safeRetractHeight', 0)) || 0,
    );
    const homingSetting = Number(
        get(reduxStore.getState(), 'controller.settings.settings.$22', 0),
    );
    const homingEnabled = homingSetting !== 0;

    if (homingEnabled) {
        return [`G53 G0 Z-${retractHeight || 5}`];
    }
    return ['G91', `G0 Z${retractHeight || 10}`, 'G90'];
};

export const getQueueToolLabel = ({
    entry,
    index,
    total,
}: JobQueueWizardInfo): string =>
    entry.toolNumber !== null && entry.toolNumber !== undefined
        ? `T${entry.toolNumber}`
        : i18n.t('wizards:jobQueue.fileLabel', { index, total });

/**
 * What the bit change text calls the next bit. A queue boundary isn't an M6,
 * so the controller's modal tool (what the wizards normally show) is stale.
 */
export const getQueueToolString = ({ entry }: JobQueueWizardInfo): string => {
    if (entry.toolNumber !== null && entry.toolNumber !== undefined) {
        return `T${entry.toolNumber}`;
    }
    return (
        entry.bitLabel ||
        i18n.t('wizards:jobQueue.bitForFile', { name: entry.name })
    );
};

export const getQueueComment = ({ entry }: JobQueueWizardInfo): string =>
    [entry.name, entry.bitLabel].filter(Boolean).join('\n');

const renderDescription = (
    description: WizardStep['substeps'][number]['description'],
): ReactNode => {
    if (typeof description === 'function') {
        return description();
    }
    return description;
};

const getXYCheckStep = (): WizardStep => ({
    title: i18n.t('wizards:jobQueue.checkXY.title'),
    substeps: [
        {
            title: i18n.t('wizards:jobQueue.checkXY.moveTitle'),
            description: i18n.t('wizards:jobQueue.checkXY.moveDescription'),
            overlay: false,
            actions: [
                {
                    label: i18n.t('wizards:jobQueue.checkXY.goToXY'),
                    buttonLabel: i18n.t(
                        'wizards:jobQueue.checkXY.goToXYButton',
                    ),
                    gcodeLines: [
                        '(Job queue: moving to XY zero)',
                        'G21',
                        ...getQueueRetractCode(),
                        'G90 G0 X0 Y0',
                    ],
                },
                {
                    label: i18n.t('wizards:jobQueue.checkXY.skipMove'),
                    buttonLabel: i18n.t(
                        'wizards:jobQueue.checkXY.skipMoveButton',
                    ),
                    gcodeLines: ['(Job queue: XY zero move skipped)'],
                },
            ],
        },
        {
            title: i18n.t('wizards:jobQueue.checkXY.confirmTitle'),
            description: i18n.t('wizards:jobQueue.checkXY.confirmDescription'),
            overlay: false,
            actions: [
                {
                    label: i18n.t('wizards:jobQueue.checkXY.confirm'),
                    buttonLabel: i18n.t(
                        'wizards:jobQueue.checkXY.confirmButton',
                    ),
                    gcodeLines: ['(Job queue: XY zero confirmed)'],
                },
                {
                    label: i18n.t('wizards:jobQueue.checkXY.setXY'),
                    buttonLabel: i18n.t('wizards:jobQueue.checkXY.setXYButton'),
                    gcodeLines: [
                        '(Job queue: setting XY zero)',
                        'G10 L20 P0 X0 Y0',
                    ],
                },
            ],
        },
    ],
});

const getStartFileStep = ({
    entry,
    index,
    total,
}: JobQueueWizardInfo): WizardStep => ({
    title: i18n.t('wizards:jobQueue.start.title'),
    substeps: [
        {
            title: i18n.t('wizards:jobQueue.start.substepTitle', {
                index,
                total,
            }),
            description: i18n.t('wizards:jobQueue.start.description', {
                name: entry.name,
            }),
            overlay: false,
            actions: [
                {
                    label: i18n.t('wizards:jobQueue.start.action'),
                    buttonLabel: i18n.t('wizards:jobQueue.start.button'),
                    gcodeLines: [
                        '(Job queue: starting next file)',
                        // No return move: the next file starts from its own
                        // first moves, and XY zero may have just changed.
                        '(Restore initial modals)',
                        '[global.toolchange.SPINDLE] [global.toolchange.UNITS] [global.toolchange.DISTANCE] [global.toolchange.FEEDRATE]',
                        '%wait',
                        '%toolchange_complete',
                    ],
                },
            ],
        },
    ],
});

/**
 * Turns a tool change wizard (whichever one the user's tool change setting
 * picks) into the job queue wizard:
 * - the bit-change substeps say which file is next and which bit it wants
 * - the final "resume job" step, which returns to where the job paused, is
 *   replaced by an XY zero check and a "start file" step
 * First file options:
 * - `referenceOnly`: the base was built without the bit change (bit already
 *   installed); only the intro changes.
 * - `useExistingZero`: XYZ zero is already set, so drop the XY zero check.
 * - `skipBaseSteps`: with `useExistingZero`, also drop the base wizard's
 *   steps, leaving only "start file". Only safe for modes that carry nothing
 *   from one bit change to the next (Standard Re-zero); the tool length modes
 *   must still record the installed bit's length for later changes.
 */
export const adaptForJobQueue = (
    base: WizardInstructions,
    info: JobQueueWizardInfo,
    {
        referenceOnly = false,
        useExistingZero = false,
        skipBaseSteps = false,
    }: {
        referenceOnly?: boolean;
        useExistingZero?: boolean;
        skipBaseSteps?: boolean;
    } = {},
): WizardInstructions => {
    const { entry, index, total } = info;
    const nextFileText = entry.bitLabel
        ? i18n.t('wizards:jobQueue.installBitFor', {
              name: entry.name,
              bit: entry.bitLabel,
          })
        : i18n.t('wizards:jobQueue.checkBitFor', { name: entry.name });

    const skipSteps = useExistingZero && skipBaseSteps;
    const baseSteps = skipSteps ? [] : base.steps.slice(0, -1);
    const steps = baseSteps.map((step) => ({
        ...step,
        substeps: step.substeps.map((substep) => {
            if (!substep.toolBanner) {
                return { ...substep };
            }
            const original = substep.description;
            return {
                ...substep,
                description: () => (
                    <div className="flex flex-col gap-2">
                        <p className="font-semibold">{nextFileText}</p>
                        <div>{renderDescription(original)}</div>
                    </div>
                ),
            };
        }),
    }));

    let introKey = 'wizards:jobQueue.intro';
    if (useExistingZero) {
        introKey = skipSteps
            ? 'wizards:jobQueue.introExistingZero'
            : 'wizards:jobQueue.introExistingZeroToolLength';
    } else if (referenceOnly) {
        introKey = 'wizards:jobQueue.introReferenceOnly';
    }

    return {
        ...base,
        intro: {
            ...base.intro,
            description: i18n.t(introKey, {
                index,
                total,
                name: entry.name,
            }),
        },
        steps: [
            ...steps,
            ...(useExistingZero ? [] : [getXYCheckStep()]),
            getStartFileStep(info),
        ],
    };
};
