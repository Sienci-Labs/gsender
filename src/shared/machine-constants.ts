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

export const METRIC_UNITS = 'mm';

export const VISUALIZER_SECONDARY = 'VISUALIZER_SECONDARY';

// Event Triggers
export const PROGRAM_START = 'gcode:start';
export const PROGRAM_END = 'gcode:stop';
export const PROGRAM_PAUSE = 'gcode:pause';
export const PROGRAM_RESUME = 'gcode:resume';

export const CONTROLLER_READY = 'controller:ready';

export const FILE_UNLOAD = 'file:unload';

export const FEED_HOLD = 'feedhold';
export const CYCLE_START = 'cyclestart';

export const HOMING = 'homing';
export const SLEEP = 'sleep';

export const MACRO_RUN = 'macro:run';
export const MACRO_LOAD = 'macro:load';

export const PROGRAM_EVENTS = [
    PROGRAM_START,
    PROGRAM_END,
    PROGRAM_PAUSE,
    PROGRAM_RESUME,
];

export const USER_DATA_COLLECTION = {
    INITIAL: 'INITIAL',
    ACCEPTED: 'ACCEPTED',
    REJECTED: 'REJECTED',
};

export const FILE_TYPE = {
    DEFAULT: 'DEFAULT',
    ROTARY: 'ROTARY',
    FOUR_AXIS: 'FOUR_AXIS',
};

export const ALARM = 'ALARM';
export const ERROR = 'ERROR';
