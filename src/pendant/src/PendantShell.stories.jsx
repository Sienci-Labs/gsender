import { http, HttpResponse } from 'msw';
import { expect, within } from 'storybook/test';
import appStore from 'app/store';
import {
    LEGACY,
    pendantParameters,
    stubPendantConnection,
    TABLET,
    withoutRouter,
    withPendant,
} from '../../../.storybook/pendant';

import PendantShell from './PendantShell';

const POSITION = { x: 120.5, y: 45.25, z: -3.175 };
const FILE = { name: 'sign-pocket.nc', total: 18250 };

// The whole pendant app as entry-pendant.tsx mounts it: the carve screen
// (redesigned, or the legacy one with `legacyCarve`), the Tools and Config tabs
// behind the bottom nav, and the app-wide overlays (job completion, incoming
// files, toasts). Pick a tab with the bottom nav; the machine state controls
// switch the carve screen between setup, run, hold, tool change and alarm.
const meta = {
    title: 'Pendant/PendantShell',
    component: PendantShell,
    tags: ['ai-generated'],
    // Config brings its own router
    decorators: [withoutRouter, withPendant],
    parameters: {
        ...pendantParameters,
        docs: { story: { inline: false, height: `${TABLET.height + 20}px` } },
        pendant: { width: TABLET.width, height: TABLET.height },
        machine: {
            preset: 'idle',
            port: 'COM4',
            settings: { $22: '1' },
            hasHomed: true,
            wpos: POSITION,
            mpos: POSITION,
        },
        msw: {
            handlers: [
                http.get('*/api/plugins', () =>
                    HttpResponse.json({ plugins: [] }),
                ),
            ],
        },
    },
    args: { legacyCarve: false },
    argTypes: {
        legacyCarve: {
            description:
                'The old carve screen (pendant.legacyCarve), kept reachable while the redesign settles',
            control: { type: 'boolean' },
            table: { category: 'Workspace' },
        },
    },
    beforeEach: async (context) => {
        await stubPendantConnection(context);
        appStore.replace('pendant.legacyCarve', context.args.legacyCarve);
    },
    render: () => <PendantShell />,
};

export default meta;

const nav = (canvas, name) =>
    within(canvas.getByRole('tablist', { name: 'Pendant views' })).getByRole(
        'tab',
        { name },
    );

export const Carve = {
    play: async ({ canvas }) => {
        await expect(
            await canvas.findByRole('button', { name: 'Emergency stop' }),
        ).toBeVisible();
    },
};

export const CarveFileLoaded = {
    parameters: {
        machine: {
            preset: 'idle',
            port: 'COM4',
            hasHomed: true,
            file: FILE,
        },
    },
};

export const CarveRunning = {
    parameters: {
        machine: {
            preset: 'running',
            port: 'COM4',
            hasHomed: true,
            file: FILE,
            sender: { sent: 5400, received: 5400, total: FILE.total },
        },
    },
};

export const CarveToolChange = {
    parameters: {
        machine: {
            preset: 'toolchange',
            port: 'COM4',
            hasHomed: true,
            file: FILE,
            sender: { sent: 9000, received: 9000, total: FILE.total },
        },
    },
};

export const Disconnected = {
    parameters: { machine: { preset: 'disconnected' } },
};

export const Tools = {
    play: async ({ canvas, userEvent }) => {
        await userEvent.click(nav(canvas, 'Tools'));
    },
};

export const Config = {
    play: async ({ canvas, userEvent }) => {
        await userEvent.click(nav(canvas, 'Config'));
    },
};

export const LegacyCarve = {
    args: { legacyCarve: true },
    parameters: { pendant: { width: LEGACY.width, height: LEGACY.height } },
};
