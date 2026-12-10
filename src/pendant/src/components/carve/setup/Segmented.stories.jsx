import {
    Lightbulb,
    LightbulbOff,
    RotateCcw,
    RotateCw,
    Square,
} from 'lucide-react';
import { expect, fn } from 'storybook/test';
import {
    CARVE_LEFT,
    holdToActivate,
    pendantParameters,
    withPendant,
} from '../../../../../../.storybook/pendant';

import Segmented from './Segmented';

// The option lists the carve screen passes: the Position tab's small
// Manual / Probe switch, and the Prep tab's large power card segments, where
// starting is a press-and-hold and Stop / Off is a tap
const OPTION_SETS = {
    method: [
        { value: 'manual', label: 'Manual' },
        { value: 'probe', label: 'Probe' },
    ],
    spindle: [
        {
            value: 'cw',
            label: 'CW',
            icon: RotateCw,
            hold: true,
            holdHint: 'Hold to start spindle CW',
        },
        {
            value: 'ccw',
            label: 'CCW',
            icon: RotateCcw,
            hold: true,
            holdHint: 'Hold to start spindle CCW',
        },
        { value: 'off', label: 'Stop', icon: Square, danger: true },
    ],
    laser: [
        {
            value: 'on',
            label: 'On',
            icon: Lightbulb,
            hold: true,
            holdHint: 'Hold to turn laser on',
        },
        { value: 'off', label: 'Off', icon: LightbulbOff, danger: true },
    ],
};

const meta = {
    title: 'Pendant/Carve/Segmented',
    component: Segmented,
    tags: ['ai-generated'],
    decorators: [withPendant],
    parameters: {
        ...pendantParameters,
        docs: { story: { inline: false, height: '110px' } },
        pendant: { width: CARVE_LEFT, padding: 10 },
    },
    args: {
        options: 'method',
        value: 'manual',
        tone: 'robin',
        size: 'sm',
        disabled: false,
        onChange: fn(),
    },
    argTypes: {
        options: {
            description: 'Which of the carve screen’s option lists to show',
            control: { type: 'inline-radio' },
            options: Object.keys(OPTION_SETS),
            mapping: OPTION_SETS,
        },
        value: {
            description:
                'The selected segment; "none" is what a disconnected machine shows',
            control: { type: 'select' },
            options: ['manual', 'probe', 'cw', 'ccw', 'on', 'off', 'none'],
            mapping: { none: null },
        },
        tone: {
            description: 'Accent of the selected segment and the border',
            control: { type: 'inline-radio' },
            options: ['robin', 'laser'],
        },
        size: {
            description:
                'sm: compact switch (Position tab); lg: tall segments with icons, hold-to-start and red Stop (Prep tab)',
            control: { type: 'inline-radio' },
            options: ['sm', 'lg'],
        },
        disabled: { control: { type: 'boolean' } },
    },
};

export default meta;

export const Manual = {
    play: async ({ args, canvas, userEvent }) => {
        await userEvent.click(canvas.getByRole('button', { name: 'Probe' }));
        await expect(args.onChange).toHaveBeenCalledWith('probe');
    },
};

export const Probe = {
    args: { value: 'probe' },
    play: async ({ canvas }) => {
        await expect(canvas.getByRole('button', { name: 'Probe' })).toHaveClass(
            'text-robin-400',
        );
    },
};

const SPINDLE = { options: 'spindle', size: 'lg' };
const LASER = { options: 'laser', size: 'lg', tone: 'laser' };
const button = (canvas, name) => canvas.getByRole('button', { name });

export const SpindleClockwise = {
    args: { ...SPINDLE, value: 'cw' },
    play: async ({ args, canvas, userEvent }) => {
        const ccw = button(canvas, 'Hold to start spindle CCW');
        // A tap only explains; starting takes a full hold
        await userEvent.click(ccw);
        await expect(args.onChange).not.toHaveBeenCalled();
        await holdToActivate(userEvent, ccw);
        await expect(args.onChange).toHaveBeenCalledWith('ccw');
    },
};

export const SpindleCounterClockwise = {
    args: { ...SPINDLE, value: 'ccw' },
    play: async ({ canvas }) => {
        await expect(button(canvas, 'Hold to start spindle CCW')).toHaveClass(
            'text-robin-400',
        );
    },
};

export const SpindleStopped = {
    args: { ...SPINDLE, value: 'off' },
    play: async ({ canvas }) => {
        await expect(button(canvas, 'Stop')).toHaveClass('text-red-300');
    },
};

export const LaserOn = {
    args: { ...LASER, value: 'on' },
    play: async ({ args, canvas, userEvent }) => {
        await expect(button(canvas, 'Hold to turn laser on')).toHaveClass(
            'text-purple-200',
        );
        // Off is an instant tap
        await userEvent.click(button(canvas, 'Off'));
        await expect(args.onChange).toHaveBeenCalledWith('off');
    },
};

export const LaserOff = {
    args: { ...LASER, value: 'off' },
    play: async ({ canvas }) => {
        await expect(button(canvas, 'Off')).toHaveClass('text-red-300');
    },
};

// Disconnected: the power card passes no value, so no segment is selected
export const NothingSelected = {
    args: { ...SPINDLE, value: 'none' },
    play: async ({ canvas }) => {
        await expect(
            button(canvas, 'Hold to start spindle CW'),
        ).not.toHaveClass('text-robin-400');
        await expect(button(canvas, 'Stop')).toHaveClass('text-red-400');
    },
};

export const Disabled = {
    args: { ...SPINDLE, value: 'cw', disabled: true },
    play: async ({ canvas }) => {
        for (const segment of canvas.getAllByRole('button')) {
            await expect(segment).toBeDisabled();
        }
    },
};

export const DisabledLaser = {
    args: { ...LASER, value: 'off', disabled: true },
    play: async ({ canvas }) => {
        await expect(button(canvas, 'Hold to turn laser on')).toBeDisabled();
    },
};
