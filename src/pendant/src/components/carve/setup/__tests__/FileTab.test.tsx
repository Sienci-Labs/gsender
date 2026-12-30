/**
 * The pendant's Start from line row suggests the line the last job reached,
 * through the same useLastRunningLine hook as the desktop JobControl.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import pubsub from 'pubsub-js';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import type { FileActions } from '../../../../hooks/useFileActions';

jest.mock('@posthog/react', () => ({ usePostHog: () => null }));
jest.mock('app/lib/controller', () => ({
    __esModule: true,
    default: { command: jest.fn() },
}));
jest.mock('app/lib/toaster', () => ({ toast: { info: jest.fn() } }));
jest.mock('app/store/redux', () => ({
    __esModule: true,
    store: { dispatch: jest.fn() },
    default: { dispatch: jest.fn() },
}));
jest.mock('app/store/redux/slices/visualizer.slice', () => ({
    updateJobOverrides: jest.fn(() => ({ type: 'noop' })),
}));
jest.mock('app/hooks/useWidgetState', () => ({
    useWidgetState: () => ({ delay: 0 }),
}));
jest.mock('app/hooks/useWorkspaceState', () => ({
    useWorkspaceState: () => ({ units: 'mm', safeRetractHeight: 0 }),
}));
jest.mock('app/components/Tooltip', () => ({
    __esModule: true,
    default: ({ children }) => children,
}));
jest.mock('../RecentRow', () => ({ __esModule: true, default: () => null }));

// eslint-disable-next-line import/first
import FileTab from '../FileTab';

const buildState = (
    sender: { currentLineRunning?: number; finishTime?: number } | null,
    {
        workflowState = 'running',
        activeState = 'Run',
        fileLoaded = true,
    }: {
        workflowState?: string;
        activeState?: string;
        fileLoaded?: boolean;
    } = {},
) => ({
    connection: { isConnected: true },
    preferences: { accessibility: { focusTrapping: false } },
    file: {
        fileLoaded,
        name: 'job.nc',
        size: 1000,
        total: 5000,
        bbox: {
            min: { x: 0, y: 0, z: 0, a: 0 },
            max: { x: 1, y: 1, z: 0, a: 0 },
            delta: { x: 1, y: 1, z: 0, a: 0 },
        },
    },
    controller: {
        workflow: { state: workflowState },
        state: { status: { activeState } },
        settings: { settings: {} },
        sender: {
            status: sender && {
                currentLineRunning: 0,
                finishTime: 0,
                ...sender,
            },
        },
    },
});

const IDLE = { workflowState: 'idle', activeState: 'Idle' };

const setup = () => {
    // No sender status until the server sends one
    const store = createStore(
        (state, action: { type: string; state?: unknown }) =>
            action.type === 'SET' ? action.state : state,
        buildState(null, IDLE),
    );
    const push = (state: ReturnType<typeof buildState>) =>
        act(() => {
            store.dispatch({ type: 'SET', state });
        });
    const actions = {
        recentFiles: [],
        loadedAt: null,
        handleUnload: jest.fn(),
    } as unknown as FileActions;

    render(
        <Provider store={store}>
            <FileTab
                actions={actions}
                onOpenEditor={jest.fn()}
                onOpenStepper={jest.fn()}
            />
        </Provider>,
    );
    return { push };
};

const suggestedLine = (): number => {
    fireEvent.click(screen.getByText('Set'));
    return Number(
        (screen.getByLabelText('Resume job at line:') as HTMLInputElement)
            .value,
    );
};

describe('pendant Start from line', () => {
    it('suggests the line reached before an alarm rewound the sender', () => {
        const { push } = setup();

        push(buildState({ currentLineRunning: 500 }));
        push(buildState({ currentLineRunning: 3456 }));
        push(buildState({}, { workflowState: 'idle', activeState: 'Alarm' }));
        push(buildState({}, IDLE));

        expect(suggestedLine()).toBe(3446);
    });

    it('keeps the line when stopped with moves still buffered', () => {
        const { push } = setup();

        push(buildState({ currentLineRunning: 4950, finishTime: 123 }));
        act(() => {
            pubsub.publishSync('job:stopRequested');
        });
        push(buildState({ finishTime: 123 }, IDLE));

        expect(suggestedLine()).toBe(4940);
    });

    it('resets once a job finishes normally', () => {
        const { push } = setup();

        push(buildState({ currentLineRunning: 4990 }));
        push(buildState({ currentLineRunning: 5000, finishTime: 123 }));
        push(buildState({}, IDLE));

        expect(suggestedLine()).toBe(0);
    });

    it('keeps the line across a file unload and reload', () => {
        const { push } = setup();

        push(buildState({ currentLineRunning: 800 }));
        push(buildState({}, { ...IDLE, fileLoaded: false }));
        expect(screen.queryByText('Set')).not.toBeInTheDocument();
        push(buildState({}, IDLE));

        expect(suggestedLine()).toBe(790);
    });
});
