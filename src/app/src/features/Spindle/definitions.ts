import { SPINDLE_LASER } from '../../constants';

import { tr } from 'app/i18n';
export type SendM5Type = {
    type?: 'spindle' | 'laser';
    ignorePosthog?: boolean;
};

// Types

export type SPINDLE_LASER_T =
    (typeof SPINDLE_LASER)[keyof typeof SPINDLE_LASER];

// Interfaces

export interface SpindleState {
    minimized: boolean;
    mode: SPINDLE_LASER_T;
    speed: number;
    spindleMax: number;
    spindleMin: number;
    delay: number;
    laser: LaserState;
    inputType: tr('Slider') | 'Number';
}

export interface Spindle {
    enabled: boolean;
    id: string;
    label: string;
    capabilities: string;
    laser: boolean;
    raw: string;
    order: number;
}

export interface LaserState {
    laserOnOutline: boolean;
    power: number;
    duration: number;
    xOffset: number;
    yOffset: number;
    minPower: number;
    maxPower: number;
}
