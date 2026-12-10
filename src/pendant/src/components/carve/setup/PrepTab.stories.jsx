import { expect } from 'storybook/test';
import {
    CARVE_LEFT,
    pendantParameters,
    withPendant,
} from '../../../../../../.storybook/pendant';

import PrepTab from './PrepTab';

// $30 / $31 = spindle max / min RPM, $32 = laser mode
const SPINDLE = { $30: '24000', $31: '6000', $32: '0' };
const LASER = { $30: '1000', $31: '0', $32: '1' };

const meta = {
    title: 'Pendant/Carve/PrepTab',
    component: PrepTab,
    tags: ['ai-generated'],
    decorators: [withPendant],
    // Setup mode's Prep tab: spindle / laser power card (the mode icon is a
    // hold-to-swap, starting is hold-to-confirm, Stop / Off is a tap), the
    // override faders and coolant (when the workspace has coolant buttons on).
    // No props; state comes from the machine state and workspace preferences.
    parameters: {
        ...pendantParameters,
        docs: { story: { inline: false, height: '560px' } },
        pendant: { width: CARVE_LEFT, height: 520 },
        machine: {
            preset: 'idle',
            settings: SPINDLE,
            modal: { spindle: 'M5', coolant: 'M9' },
            status: { ov: [100, 100, 100] },
        },
        appStore: { 'workspace.coolantFunctions': true },
    },
};

export default meta;

const button = (canvas, name) => canvas.getByRole('button', { name });
const query = (canvas, name) => canvas.queryByRole('button', { name });

// grblHAL reports each spindle; two or more add the spindle picker
const SPINDLES = [
    { id: 0, label: 'Router (PWM)', enabled: true, laser: false },
    { id: 1, label: 'Laser (PWM2)', enabled: false, laser: true },
];

export const SpindleOff = {
    play: async ({ canvas }) => {
        await expect(button(canvas, 'Hold to swap to laser')).toBeEnabled();
        await expect(button(canvas, 'Hold to start spindle CW')).toBeEnabled();
        await expect(button(canvas, 'Hold to start spindle CCW')).toBeEnabled();
        await expect(button(canvas, 'Stop')).toBeEnabled();
        await expect(button(canvas, 'Hold to turn on mist')).toBeEnabled();
        await expect(button(canvas, 'Hold to turn on flood')).toBeEnabled();
        // One spindle: nothing to pick
        await expect(query(canvas, 'Select spindle')).toBeNull();
    },
};

export const SpindleRunningClockwise = {
    parameters: {
        machine: {
            modal: { spindle: 'M3', coolant: 'M9' },
            status: { ov: [100, 100, 100], spindle: 18000 },
        },
    },
    play: async ({ canvas }) => {
        await expect(button(canvas, 'Hold to start spindle CW')).toBeVisible();
    },
};

export const SpindleRunningCounterClockwise = {
    parameters: {
        machine: {
            modal: { spindle: 'M4', coolant: 'M9' },
            status: { ov: [100, 100, 100], spindle: 12000 },
        },
    },
    play: async ({ canvas }) => {
        await expect(button(canvas, 'Hold to start spindle CCW')).toBeVisible();
    },
};

export const MultipleSpindles = {
    parameters: { machine: { spindles: SPINDLES } },
    play: async ({ canvas, userEvent }) => {
        await userEvent.click(button(canvas, 'Select spindle'));
        await expect(button(canvas, 'Select spindle')).toHaveAttribute(
            'aria-expanded',
            'true',
        );
    },
};

export const CoolantOn = {
    parameters: {
        machine: { modal: { spindle: 'M5', coolant: ['M7', 'M8'] } },
    },
    play: async ({ canvas }) => {
        // On, each is a tap to turn off
        await expect(button(canvas, 'Mist')).toBeVisible();
        await expect(button(canvas, 'Flood')).toBeVisible();
    },
};

export const WithoutCoolantButtons = {
    parameters: { appStore: { 'workspace.coolantFunctions': false } },
    play: async ({ canvas }) => {
        await expect(query(canvas, 'Hold to turn on mist')).toBeNull();
    },
};

export const OverridesChanged = {
    parameters: { machine: { status: { ov: [150, 50, 80] } } },
    play: async ({ canvas }) => {
        await expect(button(canvas, 'Hold to start spindle CW')).toBeVisible();
    },
};

export const LaserMode = {
    parameters: { machine: { settings: LASER } },
    play: async ({ canvas }) => {
        await expect(button(canvas, 'Hold to swap to spindle')).toBeEnabled();
        await expect(button(canvas, 'Hold to turn laser on')).toBeEnabled();
        // Laser Off, and air assist's Off
        await expect(
            canvas.getAllByRole('button', { name: 'Off' }),
        ).toHaveLength(2);
        await expect(button(canvas, 'Hold to turn on air')).toBeEnabled();
    },
};

export const Disconnected = {
    parameters: { machine: { preset: 'disconnected' } },
    play: async ({ canvas }) => {
        await expect(button(canvas, 'Hold to swap to laser')).toBeDisabled();
        await expect(button(canvas, 'Hold to start spindle CW')).toBeDisabled();
        await expect(button(canvas, 'Hold to turn on mist')).toBeDisabled();
    },
};

export const Running = {
    parameters: {
        machine: {
            preset: 'running',
            modal: { spindle: 'M3', coolant: 'M8' },
            status: { ov: [100, 100, 100], spindle: 18000 },
        },
    },
    play: async ({ canvas }) => {
        await expect(button(canvas, 'Hold to start spindle CW')).toBeVisible();
    },
};
