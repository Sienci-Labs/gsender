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

export type QueueFirstFileChoice = 'existing' | 'reference' | 'change';

/**
 * Asked before the first queued file. Most people start a queue with its first
 * bit already in the spindle and often with zero already set, so the full bit
 * change routine is usually more than they need.
 * `needsToolLength`: the tool change mode carries Z between bits with a
 * recorded tool length (Flexible Re-zero, Fixed Tool Sensor), so even "use
 * current zero" still measures the installed bit; it just leaves zero alone.
 * @returns 'existing' to keep the current XYZ zero, 'reference' to only take
 * the Z reference, 'change' to change the bit
 */
export const showQueueFirstFilePrompt = (
    { name, bitLabel }: Pick<JobQueueWizardEntry, 'name' | 'bitLabel'>,
    { needsToolLength = false }: { needsToolLength?: boolean } = {},
): Promise<QueueFirstFileChoice> =>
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
                    <p>
                        {needsToolLength
                            ? i18n.t(
                                  'wizards:jobQueue.firstFile.existingToolLength',
                              )
                            : i18n.t('wizards:jobQueue.firstFile.existing')}
                    </p>
                </div>
            ),
            confirmLabel: i18n.t('wizards:jobQueue.firstFile.useExisting'),
            altLabel: i18n.t('wizards:jobQueue.firstFile.confirm'),
            cancelLabel: i18n.t('wizards:jobQueue.firstFile.cancel'),
            onConfirm: () => resolve('existing'),
            onAlt: () => resolve('reference'),
            // Closing falls back to the full routine, the safe choice
            onClose: () => resolve('change'),
        });
    });
