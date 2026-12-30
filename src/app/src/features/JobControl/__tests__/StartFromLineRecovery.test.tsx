/**
 * Start From Line recovery after a job is aborted by the controller.
 *
 * When grblHAL raises an alarm mid-job (for example ALARM:14, spindle at speed
 * timeout), the server calls workflow.stop(), which rewinds the sender. The
 * next sender status the UI receives has currentLineRunning reset to 0, so by
 * the time the user clears the alarm the line the job reached is gone from the
 * sender status. The Start From dialog must still suggest the last line that
 * the progress area was showing, not a stale value.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import pubsub from 'pubsub-js';
import { Provider } from 'react-redux';
import { createStore } from 'redux';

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
jest.mock('app/features/ATC/utils/ATCFunctions.ts', () => ({
    isToolProbed: () => true,
    getRackConfig: () => ({ toolTableSize: 0, hasToolTable: false }),
    getOutOfRangeTools: () => [],
    getFirstToolChange: () => ({ hasToolChange: false, tool: null }),
}));
jest.mock('app/features/JobControl/SDCardProgress.tsx', () => ({
    SDCardProgress: () => null,
}));
jest.mock('app/components/Widget', () => {
    const Widget = ({ children }) => <div>{children}</div>;
    Widget.Content = ({ children }) => <div>{children}</div>;
    return { Widget };
});
jest.mock('../ControlButton', () => ({
    __esModule: true,
    default: () => null,
}));
jest.mock('../FeedOverride', () => ({ __esModule: true, default: () => null }));
jest.mock('../OutlineButton', () => ({
    __esModule: true,
    default: () => null,
}));
jest.mock('../ProgressArea', () => ({ __esModule: true, default: () => null }));

// eslint-disable-next-line import/first
import JobControl from '../index';

const TOTAL_LINES = 5000;

type SenderStatus = {
    total: number;
    sent: number;
    received: number;
    currentLineRunning: number;
    finishTime: number;
};

const buildState = (
    sender: Partial<SenderStatus>,
    workflowState = 'running',
    activeState = 'Run',
) => ({
    connection: { isConnected: true },
    preferences: { accessibility: { focusTrapping: false } },
    file: {
        fileLoaded: true,
        total: TOTAL_LINES,
        bbox: { max: { z: 0 } },
        spindleToolEvents: {},
    },
    controller: {
        workflow: { state: workflowState },
        state: { status: { activeState, ov: [100, 100, 100] } },
        settings: { toolTable: {}, info: {} },
        sender: {
            status: {
                total: TOTAL_LINES,
                sent: 0,
                received: 0,
                currentLineRunning: 0,
                finishTime: 0,
                ...sender,
            },
        },
    },
});

const setup = () => {
    const store = createStore(
        (state, action: { type: string; state?: unknown }) =>
            action.type === 'SET' ? action.state : state,
        buildState({}, 'idle', 'Idle'),
    );
    const push = (state: ReturnType<typeof buildState>) =>
        act(() => {
            store.dispatch({ type: 'SET', state });
        });

    const { unmount } = render(
        <Provider store={store}>
            <JobControl />
        </Provider>,
    );

    return { push, unmount };
};

const openDialogAndReadLine = (): number => {
    fireEvent.click(screen.getByText('Start From'));
    const input = screen.getByLabelText(
        'Resume job at line:',
    ) as HTMLInputElement;
    return Number(input.value);
};

describe('Start From Line after the controller aborts a job', () => {
    it('suggests the line shown before an alarm rewound the sender', () => {
        const { push } = setup();

        // Job runs and the progress area counts up to line 3456.
        for (const line of [10, 500, 1200, 2400, 3456]) {
            push(
                buildState({
                    sent: line + 40,
                    received: line + 20,
                    currentLineRunning: line,
                }),
            );
        }

        // ALARM:14 -> workflow.stop() -> sender.rewind(): counters reset to 0
        // and the controller sits in Alarm until the user unlocks it.
        push(buildState({}, 'idle', 'Alarm'));
        // User clears the alarm, machine is idle again.
        push(buildState({}, 'idle', 'Idle'));

        expect(openDialogAndReadLine()).toBe(3446);
        // "Your job ... was last stopped around line: 3456"
        expect(screen.getByText('3456')).toBeInTheDocument();
    });

    it('keeps the field in sync when a second job is aborted later on', () => {
        const { push } = setup();

        push(buildState({ currentLineRunning: 800 }));
        push(buildState({}, 'idle', 'Idle'));
        push(buildState({ currentLineRunning: 50 }));
        push(buildState({ currentLineRunning: 2000 }));
        push(buildState({}, 'idle', 'Idle'));

        expect(openDialogAndReadLine()).toBe(1990);
    });

    it('resets to the start once a job has finished normally', () => {
        const { push } = setup();

        push(buildState({ currentLineRunning: 4990 }));
        // All lines acknowledged: the sender sets finishTime. The estimated
        // countdown may still advance currentLineRunning afterwards.
        push(buildState({ currentLineRunning: 4995, finishTime: 1234567890 }));
        push(buildState({ currentLineRunning: 5000, finishTime: 1234567890 }));
        push(buildState({}, 'idle', 'Idle'));

        expect(openDialogAndReadLine()).toBe(0);
    });

    it('keeps the line when stopped after every line was acknowledged', () => {
        const { push } = setup();

        push(buildState({ currentLineRunning: 4900 }));
        // Everything is buffered, but the machine is still cutting line 4950.
        push(buildState({ currentLineRunning: 4950, finishTime: 1234567890 }));
        act(() => {
            pubsub.publishSync('job:stopRequested');
        });
        push(buildState({ finishTime: 1234567890 }, 'idle', 'Idle'));

        expect(openDialogAndReadLine()).toBe(4940);
    });

    it('ignores a stop once the sender has already been rewound', () => {
        const { push } = setup();

        push(buildState({ currentLineRunning: 700 }));
        push(buildState({}, 'idle', 'Idle'));
        act(() => {
            pubsub.publishSync('job:stopRequested');
        });

        expect(openDialogAndReadLine()).toBe(690);
    });

    it('takes the line reported when recovering a lost connection', () => {
        setup();
        act(() => {
            pubsub.publishSync('disconnect:recovery', {
                currentLineRunning: 1234,
            });
        });

        expect(openDialogAndReadLine()).toBe(1224);
    });

    it('unsubscribes on unmount', () => {
        const { unmount } = setup();
        expect(pubsub.countSubscriptions('job:stopRequested')).toBe(1);
        expect(pubsub.countSubscriptions('disconnect:recovery')).toBe(1);

        unmount();

        expect(pubsub.countSubscriptions('job:stopRequested')).toBe(0);
        expect(pubsub.countSubscriptions('disconnect:recovery')).toBe(0);
    });
});
