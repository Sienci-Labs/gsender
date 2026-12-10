import { expect, fn, waitFor } from 'storybook/test';
import {
    pendantParameters,
    TABLET,
    withPendant,
} from '../../../../../../.storybook/pendant';

import StepperSheet from './StepperSheet';

const GCODE = [
    '; sign-pocket.nc',
    'G21 G90 G17',
    'G0 Z5',
    'M3 S18000',
    'G0 X10 Y5',
    'G1 Z-1 F500',
    'G1 X60 F1200',
    'G1 Y45',
    'G1 X10',
    'G1 Y5',
    'G0 Z5',
    'M5',
    'M30',
].join('\n');

const FILE = {
    name: 'sign-pocket.nc',
    total: 13,
    content: GCODE,
    usedAxes: ['X', 'Y', 'Z'],
};

// The File tab's "Step through": a full-height sheet over the carve screen's
// columns (the visualizer above marks the stepped line). Steps line by line or
// in jumps, scrubs, and shows the position and modal state each line leaves
// the machine in. The file's lines come from the machine state's `file.content`.
const meta = {
    title: 'Pendant/Carve/StepperSheet',
    component: StepperSheet,
    tags: ['ai-generated'],
    decorators: [withPendant],
    parameters: {
        ...pendantParameters,
        docs: { story: { inline: false, height: '560px' } },
        pendant: { width: TABLET.width, height: 520 },
        machine: { preset: 'idle', file: FILE },
    },
    args: { onClose: fn(), onPreviewChange: fn() },
};

export default meta;

const lastPreview = (args) => args.onPreviewChange.mock.lastCall?.[0];

export const FirstLine = {
    play: async ({ args, canvas }) => {
        await expect(canvas.getByText('Step through')).toBeVisible();
        await waitFor(() =>
            expect(lastPreview(args)).toMatchObject({
                line: 1,
                totalLines: 13,
            }),
        );
        await expect(
            canvas.getByRole('button', { name: 'Back 1 line' }),
        ).toBeDisabled();
    },
};

export const SteppedIntoCut = {
    play: async ({ args, canvas, userEvent }) => {
        await waitFor(() => expect(lastPreview(args)?.position).not.toBeNull());
        const forward = canvas.getByRole('button', { name: 'Forward 1 line' });
        for (let i = 0; i < 6; i++) await userEvent.click(forward);
        await waitFor(() =>
            expect(lastPreview(args)).toMatchObject({
                line: 7,
                position: { x: 60, y: 5, z: -1 },
            }),
        );
    },
};

export const Imperial = {
    parameters: { workspace: { units: 'in' } },
};

export const FourAxis = {
    parameters: {
        machine: {
            preset: 'idle',
            file: { ...FILE, usedAxes: ['X', 'Y', 'Z', 'A'] },
        },
    },
};

export const Close = {
    play: async ({ args, canvas, userEvent }) => {
        await userEvent.click(
            canvas.getByRole('button', { name: 'Close step through' }),
        );
        await expect(args.onClose).toHaveBeenCalled();
    },
};
