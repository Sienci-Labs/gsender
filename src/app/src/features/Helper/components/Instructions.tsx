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

import PendingToolchangeNotice from 'app/features/Helper/components/PendingToolchangeNotice';
import ResumingJobNotice from 'app/features/Helper/components/ResumingJobNotice';
import Substep from 'app/features/Helper/components/Substep';
import ToolRequirementBanner from 'app/features/Helper/components/ToolRequirementBanner';
import { useWizardContext } from 'app/features/Helper/context';
import { getToolString } from 'app/lib/toolChangeUtils';
import { CheckCircle } from 'lucide-react';
import React from 'react';

const getToolLabel = (
    toolchangeContext: Record<string, unknown> | null,
): string | null => {
    // Job queue wizards label the banner themselves (tool number or file x/N)
    if (typeof toolchangeContext?.queueLabel === 'string') {
        return toolchangeContext.queueLabel;
    }

    const backendTool = (toolchangeContext?.tool ??
        (toolchangeContext?.modal as Record<string, unknown>)?.tool) as unknown;

    if (Array.isArray(backendTool)) {
        return (backendTool[0] as string) || null;
    }

    if (
        backendTool !== undefined &&
        backendTool !== null &&
        backendTool !== ''
    ) {
        const toolValue = String(backendTool).trim();
        return toolValue.toUpperCase().startsWith('T')
            ? toolValue
            : `T${toolValue}`;
    }

    const fallbackTool = getToolString();
    return fallbackTool === 'T-' ? null : fallbackTool;
};

const Instructions = () => {
    const {
        steps,
        intro,
        activeStep,
        activeSubstep,
        toolchangeContext,
        toolchangeComment,
        pendingToolchangeNotice,
        resumingJob,
    } = useWizardContext();
    const step = steps[activeStep];
    if (!step) return null;
    const substep = step.substeps[activeSubstep];
    if (!substep) return null;

    if (pendingToolchangeNotice && activeStep === 0 && activeSubstep === 0) {
        return (
            <div className="flex-1 overflow-y-auto p-4 flex flex-col bg-white dark:bg-surface-raised">
                <PendingToolchangeNotice />
            </div>
        );
    }

    if (resumingJob) {
        return (
            <div className="flex-1 overflow-y-auto p-4 flex flex-col bg-white dark:bg-surface-raised">
                <ResumingJobNotice />
            </div>
        );
    }

    const toolLabel = substep.toolBanner
        ? getToolLabel(toolchangeContext)
        : null;

    return (
        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3 bg-white dark:bg-surface-raised">
            {/* Breadcrumb */}
            <div className="flex items-center gap-1 text-xs text-gray-400 dark:text-content-muted">
                <span>{step.title}</span>
                <span className="text-gray-300 dark:text-content-muted">›</span>
                <span className="text-gray-600 dark:text-content-primary">
                    {substep.title}
                </span>
            </div>
            {/* Warning banner — first step only */}
            {intro &&
                activeStep === 0 &&
                activeSubstep === 0 &&
                !substep.toolBanner && (
                    <div className="flex items-center gap-2 px-3 py-2 rounded bg-emerald-50 dark:bg-[#052e16] text-emerald-800 dark:text-[#6ee7b7] text-sm">
                        <CheckCircle size={13} className="shrink-0" />
                        {intro}
                    </div>
                )}
            {substep.toolBanner && (
                <ToolRequirementBanner
                    toolLabel={toolLabel}
                    comment={toolchangeComment}
                />
            )}

            <Substep
                step={substep}
                index={activeSubstep}
                stepIndex={activeStep}
                firstRunOnly={step.firstRunOnly && activeSubstep === 0}
            />
        </div>
    );
};

export default Instructions;
