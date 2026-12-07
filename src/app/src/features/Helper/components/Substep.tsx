/*
 * Copyright (C) 2022 Sienci Labs Inc.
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

import { TransKey } from 'app/i18n';
import { Info } from 'lucide-react';
import type React from 'react';
import Actions from './Actions';

interface WizardAction {
    label: string;
    buttonLabel?: string;
    gcodeLines: string[];
}

interface WizardSubstep {
    title: string;
    description?: string | (() => React.ReactNode);
    overlay?: boolean;
    toolBanner?: boolean;
    actions?: WizardAction[];
}

interface SubstepProps {
    step: WizardSubstep;
    index: number;
    stepIndex: number;
    firstRunOnly?: boolean;
}

const Substep = ({ step, index, stepIndex, firstRunOnly }: SubstepProps) => {
    return (
        <div className="flex flex-col gap-3" id={`step-${stepIndex}-${index}`}>
            <div className="text-xs font-semibold uppercase tracking-widest text-gray-600 dark:text-amber-400">
                {step.title}
            </div>

            <div className="text-sm leading-relaxed text-gray-600 dark:text-content-muted">
                {typeof step.description === 'function'
                    ? step.description()
                    : step.description}
            </div>

            {firstRunOnly && (
                <div className="flex items-start gap-2 px-3 py-2 rounded-md border border-orange-200 dark:border-orange-800 bg-amber-50 dark:bg-orange-950/40">
                    <Info
                        size={13}
                        className="shrink-0 mt-0.5 text-orange-500 dark:text-orange-400"
                    />
                    <span className="text-sm text-orange-800 dark:text-orange-300">
                        <TransKey
                            i18nKey="helper:wizard.oneTimeSetup"
                            components={{
                                bold: <span className="font-semibold" />,
                            }}
                        />
                    </span>
                </div>
            )}
            <Actions
                actions={step.actions}
                index={index}
                stepIndex={stepIndex}
                substepIndex={index}
            />
        </div>
    );
};

export default Substep;
