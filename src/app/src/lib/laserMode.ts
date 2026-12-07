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
import type { SPINDLE_LASER_T } from 'app/features/Spindle/definitions';
import get from 'lodash/get';
import { LASER_MODE, SPINDLE_MODE } from '../constants';
import store from '../store';
import reduxStore from '../store/redux';

// the machine's $32, or null if unconnected/settings not received yet
export const getControllerLaserFlag = (): boolean | null => {
    const state = reduxStore.getState();
    if (!get(state, 'connection.isConnected', false)) {
        return null;
    }
    const flag = get(state, 'controller.settings.settings.$32');
    if (flag === undefined || flag === null || flag === '') {
        return null;
    }
    return Number(flag) === 1;
};

// $32 is the source of truth, otherwise default to the saved setting
export const isLaserMode = (): boolean => {
    const controllerFlag = getControllerLaserFlag();
    if (controllerFlag !== null) {
        return controllerFlag;
    }
    const mode: SPINDLE_LASER_T = store.get(
        'widgets.spindle.mode',
        SPINDLE_MODE,
    );
    return mode === LASER_MODE;
};
