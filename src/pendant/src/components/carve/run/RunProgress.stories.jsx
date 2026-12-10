import { useEffect } from 'react';
import { expect } from 'storybook/test';
import controller from 'app/lib/controller';
import {
    pendantParameters,
    TABLET,
    withPendant,
} from '../../../../../../.storybook/pendant';
import { setToolTimeline } from '../../../hooks/useToolTimeline';

import RunProgress from './RunProgress';

const FILE = { name: 'sign.nc', total: 4000 };

// sender.status as the server reports it: lines acknowledged, elapsed time in
// ms and the remaining-time estimate in seconds
const sender = (received, extra = {}) => ({
    total: FILE.total,
    sent: received,
    received,
    elapsedTime: 754000,
    remainingTime: 1760,
    ...extra,
});

// toolEvents as the file's visualize worker reports them: line → M6 Tn
const TOOL_EVENTS = {
    0: { M: 6, T: 1, comment: '1/4" flat end mill' },
    1800: { M: 6, T: 2, comment: '60° V-bit' },
    3200: { M: 6, T: 3 },
};

// Fires a controller event the way the socket would
const fire = (event, ...args) =>
    controller.listeners[event].slice().forEach((fn) => fn(...args));

const meta = {
    title: 'Pendant/Carve/RunProgress',
    component: RunProgress,
    tags: ['ai-generated'],
    decorators: [withPendant],
    // Full-width job progress above the carve screen's run columns, while a
    // job runs or is paused. Progress comes from the machine state's `file`
    // and `sender`; a file with tool changes splits the bar per tool.
    parameters: {
        ...pendantParameters,
        docs: { story: { inline: false, height: '220px' } },
        pendant: { width: TABLET.width },
        machine: { preset: 'running', file: FILE, sender: sender(1200) },
        toolEvents: {},
    },
    beforeEach: ({ parameters }) => {
        setToolTimeline(parameters.toolEvents, FILE.total);
        return () => setToolTimeline({}, 0);
    },
};

export default meta;

export const Running = {
    play: async ({ canvas }) => {
        await expect(canvas.getByText('Lines sent')).toBeVisible();
        await expect(await canvas.findByText(/^1.200 \/ 4.000$/)).toBeVisible();
        await expect(canvas.getByText('30%')).toBeVisible();
        await expect(canvas.getByText('Elapsed')).toBeVisible();
        await expect(canvas.getByText('~00:29:20')).toBeVisible();
    },
};

export const JustStarted = {
    parameters: {
        machine: {
            preset: 'running',
            file: FILE,
            sender: sender(0, { elapsedTime: 0, remainingTime: 0 }),
        },
    },
    play: async ({ canvas }) => {
        await expect(canvas.getByText(/^0 \/ 4.000$/)).toBeVisible();
        // No estimate yet, and no percent pill on an empty bar
        await expect(canvas.getByText('—')).toBeVisible();
        await expect(canvas.queryByText('0%')).toBeNull();
    },
};

export const NearlyDone = {
    parameters: {
        machine: {
            preset: 'running',
            file: FILE,
            sender: sender(3880, { elapsedTime: 2460000, remainingTime: 45 }),
        },
    },
    play: async ({ canvas }) => {
        await expect(await canvas.findByText('97%')).toBeVisible();
        await expect(canvas.getByText('~00:00:45')).toBeVisible();
    },
};

export const Paused = {
    parameters: {
        machine: { preset: 'hold', file: FILE, sender: sender(1200) },
    },
    play: async ({ canvas }) => {
        // The elapsed time gives way to a local paused timer
        await expect(canvas.getByText('Paused')).toBeVisible();
        await expect(await canvas.findByText('30%')).toBeVisible();
        await expect(canvas.getByText('~00:29:20')).toHaveClass(
            'text-state-hold',
        );
    },
};

// A file with tool changes: one colored segment per tool, the current tool
// and the lines to the next change under the bar
export const MultiTool = {
    parameters: { toolEvents: TOOL_EVENTS },
    play: async ({ canvas }) => {
        await expect(await canvas.findByText('T1')).toBeVisible();
        await expect(canvas.getByText('1/4" flat end mill')).toBeVisible();
        await expect(canvas.getByText('T2')).toBeVisible();
        await expect(canvas.getByText(/600\s+lines/)).toBeVisible();
    },
};

export const MultiToolLastTool = {
    parameters: {
        toolEvents: TOOL_EVENTS,
        machine: {
            preset: 'running',
            file: FILE,
            sender: sender(3500, { remainingTime: 300 }),
        },
    },
    play: async ({ canvas }) => {
        await expect(await canvas.findByText('T3')).toBeVisible();
        await expect(canvas.getByText('Last tool')).toBeVisible();
    },
};

// Start from line sent: the setup moves run (machine moving, workflow not
// started yet) before any file lines go out
export const StartingFromLine = {
    parameters: {
        machine: {
            preset: 'idle',
            status: { activeState: 'Run' },
            file: FILE,
        },
    },
    // The hook starts listening when RunProgress mounts; a parent's effect
    // runs after its children's, so the event lands once it is listening
    decorators: [
        (Story) => {
            useEffect(() => {
                fire('job:start', true, 1500);
                return () => fire('job:stop');
            }, []);
            return <Story />;
        },
    ],
    play: async ({ canvas }) => {
        await expect(
            await canvas.findByText('Starting from line 1,500'),
        ).toBeVisible();
        await expect(canvas.queryByText('Lines sent')).toBeNull();
    },
};
