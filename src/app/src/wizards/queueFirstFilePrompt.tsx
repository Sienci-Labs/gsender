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

import { Confirm } from 'app/components/ConfirmationDialog/ConfirmationDialogLib';
import { i18n } from 'app/i18n';
import type { JobQueueWizardEntry } from './jobQueueChange';

/**
 * Asked before the first queued file. Most people start a queue with its first
 * bit already in the spindle, so they only need a Z reference, not the whole
 * bit change routine.
 * @returns true to only take the Z reference, false to change the bit
 */
export const showQueueFirstFilePrompt = ({
    name,
    bitLabel,
}: Pick<JobQueueWizardEntry, 'name' | 'bitLabel'>): Promise<boolean> =>
    new Promise((resolve) => {
        Confirm({
            title: i18n.t('wizards:jobQueue.firstFile.title'),
            content: (
                <div className="flex flex-col gap-2">
                    <p>
                        {bitLabel
                            ? i18n.t('wizards:jobQueue.firstFile.questionBit', {
                                  name,
                                  bit: bitLabel,
                              })
                            : i18n.t('wizards:jobQueue.firstFile.question', {
                                  name,
                              })}
                    </p>
                    <p>{i18n.t('wizards:jobQueue.firstFile.content')}</p>
                </div>
            ),
            confirmLabel: i18n.t('wizards:jobQueue.firstFile.confirm'),
            cancelLabel: i18n.t('wizards:jobQueue.firstFile.cancel'),
            onConfirm: () => resolve(true),
            // Closing falls back to the full routine, the safe choice
            onClose: () => resolve(false),
        });
    });
