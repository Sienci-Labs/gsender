import { expect, waitFor, within } from 'storybook/test';
import {
    pendantParameters,
    withPendant,
} from '../../../../../.storybook/pendant';
import { readJogPreset } from './jogShared';

import { JogPresetSettingsButton } from './JogPresetDialog';

const body = (canvasElement) => within(canvasElement.ownerDocument.body);

// Opens the editor; the capture (and Figma) then shows it open
const open = async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(
        canvas.getByRole('button', { name: 'Edit jog preset' }),
    );
    const dialog = await body(canvasElement).findByRole('dialog');
    // The dialog zooms in
    await waitFor(() => expect(dialog).toBeVisible());
    return within(dialog);
};

// The gear beside the jog preset picker (carve screen's jog area and the
// legacy JoggingCard). It opens a touch editor for the selected preset's XY / Z
// / A steps and speed: −/+ step through round values, the number can be typed.
// Saves to the same preset setting desktop Config > Jogging edits.
const meta = {
    title: 'Pendant/Jog/JogPresetDialog',
    component: JogPresetSettingsButton,
    tags: ['ai-generated'],
    decorators: [withPendant],
    parameters: {
        ...pendantParameters,
        docs: { story: { inline: false, height: '640px' } },
        pendant: { width: 810, height: 600, padding: 16 },
        machine: { preset: 'idle' },
    },
    args: {
        preset: 'normal',
        className:
            'flex items-center justify-center w-11 h-11 rounded-md border border-outline-subtle bg-surface-elevated text-content-secondary',
    },
    argTypes: {
        preset: {
            description: 'The jog preset the picker has selected',
            control: { type: 'inline-radio' },
            options: ['precise', 'normal', 'rapid'],
        },
    },
};

export default meta;

export const Closed = {
    play: async ({ canvas }) => {
        await expect(
            canvas.getByRole('button', { name: 'Edit jog preset' }),
        ).toBeVisible();
    },
};

export const EditNormal = {
    play: async (context) => {
        const dialog = await open(context);
        await expect(dialog.getByText('Normal jog preset')).toBeVisible();
        await expect(dialog.getByLabelText('XY step (mm)')).toHaveValue('5');
        await expect(dialog.getByLabelText('Speed (mm/min)')).toHaveValue(
            '3000',
        );
    },
};

export const EditPrecise = {
    args: { preset: 'precise' },
    play: async (context) => {
        const dialog = await open(context);
        await expect(dialog.getByText('Precise jog preset')).toBeVisible();
    },
};

export const EditRapidImperial = {
    args: { preset: 'rapid' },
    parameters: { workspace: { units: 'in' } },
    play: async (context) => {
        const dialog = await open(context);
        await expect(dialog.getByText('Rapid jog preset')).toBeVisible();
        await expect(dialog.getByLabelText('XY step (in)')).toBeVisible();
    },
};

// −/+ jump to the next round value
export const StepAndSave = {
    play: async (context) => {
        const { userEvent } = context;
        const dialog = await open(context);
        await userEvent.click(dialog.getByLabelText('Increase XY step'));
        await expect(dialog.getByLabelText('XY step (mm)')).toHaveValue('10');
        await userEvent.click(dialog.getByRole('button', { name: 'Save' }));
        await expect(readJogPreset('normal', 'mm').xyStep).toBe(10);
    },
};

// An empty or invalid value can't be saved
export const InvalidValue = {
    play: async (context) => {
        const { userEvent } = context;
        const dialog = await open(context);
        await userEvent.clear(dialog.getByLabelText('Z step (mm)'));
        await waitFor(() =>
            expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled(),
        );
    },
};
