import { expect, spyOn } from 'storybook/test';
import controller from 'app/lib/controller';
import {
    holdToActivate,
    pendantParameters,
    withPendant,
} from '../../../../.storybook/pendant';

import HomeCTA from './HomeCTA';

// The two places the carve screen puts it
const SIZES = {
    'top bar': {
        className: 'h-[38px] px-4 text-[12px]',
        iconClassName: undefined,
    },
    'position tab': {
        className: 'w-full h-16 text-[16px]',
        iconClassName: 'w-6 h-6',
    },
};

// "Home machine" call to action: shown once per connection, while homing is
// enabled ($22) and the machine hasn't homed; hidden during any alarm except
// the homing-required one. Hold to activate, so a stray tap can't start motion.
const meta = {
    title: 'Pendant/HomeCTA',
    component: HomeCTA,
    tags: ['ai-generated'],
    decorators: [withPendant],
    parameters: {
        ...pendantParameters,
        docs: { story: { inline: false, height: '120px' } },
        pendant: { width: 360, padding: 16 },
        machine: { preset: 'idle', homingEnabled: true, hasHomed: false },
    },
    args: { size: 'top bar' },
    argTypes: {
        size: {
            description: 'Where it sits: the carve top bar or the Position tab',
            control: { type: 'inline-radio' },
            options: Object.keys(SIZES),
        },
        className: { table: { disable: true } },
        iconClassName: { table: { disable: true } },
    },
    render: ({ size }) => <HomeCTA {...SIZES[size]} />,
};

export default meta;

const HOME = 'Hold to home machine';

export const NeedsHoming = {
    play: async ({ canvas, userEvent }) => {
        const command = spyOn(controller, 'command').mockImplementation(
            () => {},
        );
        const home = canvas.getByRole('button', { name: HOME });
        await expect(home).toBeEnabled();
        // A tap only shows the hint
        await userEvent.click(home);
        await expect(command).not.toHaveBeenCalledWith('homing');
        await holdToActivate(userEvent, home);
        await expect(command).toHaveBeenCalledWith('homing');
    },
};

export const PositionTabSize = {
    args: { size: 'position tab' },
    parameters: { pendant: { width: 340 } },
};

// Connected and not homed, but the machine is busy: shown, can't be pressed
export const WhileRunning = {
    parameters: { machine: { preset: 'running' } },
    play: async ({ canvas }) => {
        await expect(canvas.getByRole('button', { name: HOME })).toBeDisabled();
    },
};

// Homing is the way out of alarm 11, so it stays available
export const HomingRequiredAlarm = {
    parameters: { machine: { preset: 'alarm', status: { alarmCode: 11 } } },
    play: async ({ canvas }) => {
        await expect(canvas.getByRole('button', { name: HOME })).toBeEnabled();
    },
};

export const HiddenWhenHomed = {
    parameters: { machine: { hasHomed: true } },
    play: async ({ canvas }) => {
        await expect(canvas.queryByRole('button', { name: HOME })).toBeNull();
    },
};

export const HiddenWhenHomingDisabled = {
    parameters: { machine: { homingEnabled: false } },
    play: async ({ canvas }) => {
        await expect(canvas.queryByRole('button', { name: HOME })).toBeNull();
    },
};

// Homing doesn't clear a hard limit, and the button would cover the message
export const HiddenInOtherAlarms = {
    parameters: { machine: { preset: 'alarm', status: { alarmCode: 1 } } },
    play: async ({ canvas }) => {
        await expect(canvas.queryByRole('button', { name: HOME })).toBeNull();
    },
};

export const HiddenWhenDisconnected = {
    parameters: { machine: { preset: 'disconnected' } },
    play: async ({ canvas }) => {
        await expect(canvas.queryByRole('button', { name: HOME })).toBeNull();
    },
};
