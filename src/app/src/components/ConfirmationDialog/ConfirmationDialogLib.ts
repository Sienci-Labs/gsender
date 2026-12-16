/*
 * Copyright (C) 2021 Sienci Labs Inc.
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

import pubsub from 'pubsub-js';
import { ReactNode } from 'react';

import { tr } from 'app/i18n';
export const DIALOG_CONFIRM = 'confirm';
export const DIALOG_CANCEL = 'cancel';
export const DIALOG_INVERT = 'invert';

interface ConfirmOptions {
    title?: string;
    buttons?: string[];
    content?: ReactNode;
    onClose?: () => void;
    onConfirm?: () => void;
    confirmLabel?: string;
    cancelLabel?: string;
    hideClose?: boolean;
    show?: boolean;
}

export const Confirm = (options: ConfirmOptions = {}): void => {
    const {
        title = tr('Confirm'),
        buttons = [],
        content = tr('Are you sure you want to do this?'),
        onClose = null,
        onConfirm = null,
        confirmLabel = tr('Confirm'),
        cancelLabel = tr('Cancel'),
        show = true,
        hideClose = false,
        hideConfirm,
    } = options;

    // 统一对字符串型文案做本地化，避免每个调用点重复包裹 tr()
    const localeText = (value?: string) =>
        typeof value === 'string' ? tr(value) : value;

    pubsub.publish('dialog:new', {
        title: localeText(title),
        buttons,
        content: typeof content === 'string' ? tr(content) : content,
        onClose,
        onConfirm,
        confirmLabel: localeText(confirmLabel),
        cancelLabel: localeText(cancelLabel),
        hideClose,
        show,
    });
};
