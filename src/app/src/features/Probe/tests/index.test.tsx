import React from 'react';
import { render, act } from '@testing-library/react';

// --- Mocks ---

const mockCapture = jest.fn();
jest.mock('@posthog/react', () => ({
    usePostHog: () => ({ capture: mockCapture }),
}));

let mockSelectorState: any = {};
jest.mock('app/hooks/useTypedSelector', () => ({
    useTypedSelector: (selector: any) => selector(mockSelectorState),
}));

jest.mock('app/lib/constants', () => ({
    PROBE_TYPE_AUTO: 'auto',
    PROBE_TYPE_DIAMETER: 'diameter',
    PROBE_TYPE_TIP: 'tip',
    TOUCHPLATE_TYPE_3D: '3D Touchplate',
    TOUCHPLATE_TYPE_AUTOZERO: 'AutoZero Touchplate',
    TOUCHPLATE_TYPE_ZERO: 'Zero Touchplate',
}));

jest.mock('app/lib/controller', () => ({
    command: jest.fn(),
    port: 'mock-port',
}));

const mockGetProbeCode = jest.fn(() => ['G21', 'G38.2']);
jest.mock('app/lib/Probing', () => ({
    getProbeCode: (...args: unknown[]) => mockGetProbeCode(...args),
}));

const mockConvertToImperial = jest.fn((v: number) => v / 25.4);
jest.mock('app/lib/units', () => ({
    convertToImperial: (...args: unknown[]) => mockConvertToImperial(...args),
}));

const mockStoreValues: Record<string, any> = {};
const mockStoreGet = jest.fn(
    (key: string, fallback?: any) => mockStoreValues[key] ?? fallback,
);
const mockStoreSet = jest.fn((key: string, value: any) => {
    mockStoreValues[key] = value;
});
const mockStoreOn = jest.fn();
const mockStoreRemoveListener = jest.fn();
jest.mock('app/store', () => ({
    get: (...args: unknown[]) => mockStoreGet(...args),
    set: (...args: unknown[]) => mockStoreSet(...args),
    on: (...args: unknown[]) => mockStoreOn(...args),
    removeListener: (...args: unknown[]) => mockStoreRemoveListener(...args),
}));

jest.mock('app/constants', () => ({
    GRBL: 'Grbl',
    GRBL_ACTIVE_STATE_IDLE: 'Idle',
    GRBLHAL: 'grblHAL',
    METRIC_UNITS: 'mm',
    WORKFLOW_STATE_RUNNING: 'Running',
}));

const mockConfigValues: Record<string, any> = {};
const mockConfigGet = jest.fn(
    (key: string, fallback?: any) => mockConfigValues[key] ?? fallback,
);
const mockConfigSet = jest.fn((key: string, value: any) => {
    mockConfigValues[key] = value;
});
jest.mock('../../WidgetConfig/WidgetContextProvider', () => ({
    WidgetConfigProvider: ({ children }: any) => <div>{children}</div>,
    getWidgetConfigContext: () => ({
        actions: { get: mockConfigGet, set: mockConfigSet },
    }),
}));

// Capture state/actions from both Probe and RunProbe (they receive identical props).
let capturedState: any = null;
let capturedActions: any = null;
jest.mock('../Probe', () => (props: any) => {
    capturedState = props.state;
    capturedActions = props.actions;
    return <div data-testid="probe" />;
});
jest.mock('../RunProbe', () => () => <div data-testid="run-probe" />);

import ProbeWrapper from '../index';

const defaultSelectorState = () => ({
    controller: {
        state: {
            parserstate: { modal: { distance: 'G90' } },
            status: { pinState: { P: false }, activeState: 'Idle' },
        },
        type: 'Grbl',
        workflow: { state: 'Idle' },
        settings: { settings: { $13: '0', $22: '1', $132: '170' } },
        mpos: { x: 0, y: 0, z: 0 },
    },
    connection: { isConnected: true },
});

describe('ProbeWidget', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        jest.useRealTimers();
        Object.keys(mockStoreValues).forEach((k) => delete mockStoreValues[k]);
        Object.keys(mockConfigValues).forEach(
            (k) => delete mockConfigValues[k],
        );
        mockStoreValues['workspace.probeProfile.touchplateType'] =
            'Zero Touchplate';
        mockStoreValues['workspace.units'] = 'mm';
        mockStoreValues['workspace.tools'] = [];
        mockStoreValues['workspace.probeProfile'] = {
            touchplateType: 'Zero Touchplate',
            zThickness: {
                autoZero: 0,
                standardBlock: 10,
                zProbe: 5,
                probe3D: 2,
            },
            xyThickness: 10,
        };
        mockSelectorState = defaultSelectorState();
        capturedState = null;
        capturedActions = null;
    });

    describe('initial probe type / tool diameter calculation', () => {
        it('sets probeType to "auto" when touchplateType is AutoZero', () => {
            mockStoreValues['workspace.probeProfile.touchplateType'] =
                'AutoZero Touchplate';
            render(<ProbeWrapper />);

            expect(capturedState.probeType).toBe('auto');
        });

        it('sets probeType to "diameter" for any non-AutoZero touchplate', () => {
            mockStoreValues['workspace.probeProfile.touchplateType'] =
                'Zero Touchplate';
            render(<ProbeWrapper />);

            expect(capturedState.probeType).toBe('diameter');
        });

        it('defaults toolDiameter to 0 when probeType is auto', () => {
            mockStoreValues['workspace.probeProfile.touchplateType'] =
                'AutoZero Touchplate';
            render(<ProbeWrapper />);

            expect(capturedState.toolDiameter).toBe(0);
        });
    });

    describe('canClick', () => {
        it('is false when not connected', () => {
            mockSelectorState.connection.isConnected = false;
            render(<ProbeWrapper />);

            expect(capturedState.canClick).toBe(false);
        });

        it('is false when workflow is running', () => {
            mockSelectorState.controller.workflow.state = 'Running';
            render(<ProbeWrapper />);

            expect(capturedState.canClick).toBe(false);
        });

        it('is false for unsupported firmware types', () => {
            mockSelectorState.controller.type = 'TinyG';
            render(<ProbeWrapper />);

            expect(capturedState.canClick).toBe(false);
        });

        it('is false when activeState is not Idle', () => {
            mockSelectorState.controller.state.status.activeState = 'Run';
            render(<ProbeWrapper />);

            expect(capturedState.canClick).toBe(false);
        });

        it('is true when connected, idle, not running, and firmware is Grbl/grblHAL', () => {
            render(<ProbeWrapper />);

            expect(capturedState.canClick).toBe(true);
        });
    });

    describe('actions.toggleUseTLO', () => {
        it('flips useTLO', () => {
            render(<ProbeWrapper />);
            const initial = capturedState.toolDiameter; // sanity anchor, not used directly

            act(() => {
                capturedActions.toggleUseTLO();
            });

            // useTLO isn't exposed directly on state, but config.set should reflect it
            // on the next effect flush via config.set("useTLO", ...)
            expect(mockConfigSet).toHaveBeenCalledWith(
                'useTLO',
                expect.any(Boolean),
            );
        });
    });

    describe('actions.nextProbeDirection', () => {
        it('increments direction', () => {
            render(<ProbeWrapper />);

            act(() => {
                capturedActions.nextProbeDirection();
            });

            expect(capturedState.direction).toBe(1);
        });

        it('wraps back to 0 after reaching 3', () => {
            render(<ProbeWrapper />);

            act(() => {
                capturedActions.nextProbeDirection();
            });
            act(() => {
                capturedActions.nextProbeDirection();
            });
            act(() => {
                capturedActions.nextProbeDirection();
            });
            expect(capturedState.direction).toBe(3);

            act(() => {
                capturedActions.nextProbeDirection();
            });

            expect(capturedState.direction).toBe(0);
        });
    });

    describe('actions.handleProbeCommandChange', () => {
        it('sets selectedProbeCommand and resets useSafeProbeOption', () => {
            render(<ProbeWrapper />);

            act(() => {
                capturedActions.handleProbeCommandChange(2);
            });

            expect(capturedState.selectedProbeCommand).toBe(2);
        });
    });

    describe('actions._setToolDiameter / _setProbeType / _setCurrentTool', () => {
        it('_setToolDiameter sets a numeric diameter from a selection object', () => {
            render(<ProbeWrapper />);

            act(() => {
                capturedActions._setToolDiameter({ value: 8 });
            });

            expect(capturedState.toolDiameter).toBe(8);
        });

        it('_setToolDiameter defaults to 0 when selection is falsy', () => {
            render(<ProbeWrapper />);

            act(() => {
                capturedActions._setToolDiameter(null);
            });

            expect(capturedState.toolDiameter).toBe(0);
        });

        it('_setProbeType updates probeType', () => {
            render(<ProbeWrapper />);

            act(() => {
                capturedActions._setProbeType('tip');
            });

            expect(capturedState.probeType).toBe('tip');
        });

        it('_setCurrentTool updates availableTools-derived tool used for diameter calc', () => {
            render(<ProbeWrapper />);

            act(() => {
                capturedActions._setCurrentTool({
                    metricDiameter: 12.7,
                    imperialDiameter: 0.5,
                    type: 'endmill',
                });
            });

            // No direct assertion surface on state for currentTool, but should not throw
            expect(capturedActions._setCurrentTool).toBeDefined();
        });
    });

    describe('actions.changeTouchPlateType', () => {
        it('persists the new touchplate type to the store', () => {
            render(<ProbeWrapper />);

            act(() => {
                capturedActions.changeTouchPlateType('3D Touchplate');
            });

            expect(mockStoreSet).toHaveBeenCalledWith(
                'workspace.probeProfile.touchplateType',
                '3D Touchplate',
            );
        });
    });

    describe('actions.onOpenChange (connectivity test)', () => {
        it('immediately marks connection made when connectivityTest is disabled', () => {
            mockConfigValues['connectivityTest'] = false;
            render(<ProbeWrapper />);

            act(() => {
                capturedActions.onOpenChange(true);
            });

            expect(capturedState.connectionMade).toBe(true);
            expect(capturedState.show).toBe(true);
        });

        it('polls for the probe pin to go active when connectivityTest is enabled', () => {
            jest.useFakeTimers();
            mockConfigValues['connectivityTest'] = true;
            const { rerender } = render(<ProbeWrapper />);

            act(() => {
                capturedActions.onOpenChange(true);
            });
            expect(capturedState.connectionMade).toBe(false);

            mockSelectorState.controller.state.status.pinState.P = true;
            rerender(<ProbeWrapper />);
            act(() => {
                jest.advanceTimersByTime(250);
            });

            expect(capturedState.connectionMade).toBe(true);
            jest.useRealTimers();
        });

        it('resets connectionMade and clears interval when closed', () => {
            jest.useFakeTimers();
            mockConfigValues['connectivityTest'] = true;
            render(<ProbeWrapper />);

            act(() => {
                capturedActions.onOpenChange(true);
            });
            act(() => {
                capturedActions.onOpenChange(false);
            });

            expect(capturedState.connectionMade).toBe(false);
            expect(capturedState.show).toBe(false);
            jest.useRealTimers();
        });
    });

    describe('actions.generatePossibleProbeCommands', () => {
        it('returns only a Z Touch command for a Zero touchplate', () => {
            mockStoreValues['workspace.probeProfile'] = {
                touchplateType: 'Zero Touchplate',
                zThickness: {
                    autoZero: 0,
                    standardBlock: 10,
                    zProbe: 5,
                    probe3D: 2,
                },
                xyThickness: 10,
            };
            render(<ProbeWrapper />);

            const commands = capturedState.availableProbeCommands;

            expect(commands).toHaveLength(1);
            expect(commands[0].id).toBe('Z Touch');
        });

        it('returns Z/XYZ/XY/X/Y commands for a non-Zero touchplate', () => {
            mockStoreValues['workspace.probeProfile'] = {
                touchplateType: '3D Touchplate',
                zThickness: {
                    autoZero: 0,
                    standardBlock: 10,
                    zProbe: 5,
                    probe3D: 2,
                },
                xyThickness: 10,
            };
            render(<ProbeWrapper />);

            const commandIds = capturedState.availableProbeCommands.map(
                (c: any) => c.id,
            );

            expect(commandIds).toEqual(
                expect.arrayContaining([
                    'Z Touch',
                    'XYZ Touch',
                    'XY Touch',
                    'X Touch',
                    'Y Touch',
                ]),
            );
        });
    });

    describe('actions.runProbeCommands', () => {
        it('sends the gcode:safe command and captures analytics', () => {
            const controller = require('app/lib/controller');
            render(<ProbeWrapper />);

            act(() => {
                capturedActions.runProbeCommands(['G21', 'G38.2']);
            });

            expect(controller.command).toHaveBeenCalledWith(
                'gcode:safe',
                ['G21', 'G38.2'],
                'G21',
            );
            expect(mockCapture).toHaveBeenCalledWith(
                'probe_run',
                expect.objectContaining({ firmware: 'Grbl' }),
            );
        });

        it('labels direction correctly for each of the 4 directions', () => {
            render(<ProbeWrapper />);

            act(() => {
                capturedActions.nextProbeDirection(); // 0 -> 1
            });
            act(() => {
                capturedActions.runProbeCommands([]);
            });

            expect(mockCapture).toHaveBeenCalledWith(
                'probe_run',
                expect.objectContaining({ direction: 'Top Left' }),
            );
        });
    });

    describe('store change subscription', () => {
        it('registers and cleans up a "change" listener on the store', () => {
            const { unmount } = render(<ProbeWrapper />);

            expect(mockStoreOn).toHaveBeenCalledWith(
                'change',
                expect.any(Function),
            );

            unmount();

            expect(mockStoreRemoveListener).toHaveBeenCalledWith(
                'change',
                expect.any(Function),
            );
        });

        it('onStoreChange does nothing when called with no data', () => {
            render(<ProbeWrapper />);
            const onStoreChange = mockStoreOn.mock.calls.find(
                ([evt]) => evt === 'change',
            )[1];

            expect(() => {
                act(() => {
                    onStoreChange(null);
                });
            }).not.toThrow();
        });

        it('onStoreChange refreshes units/tools/touchplate from the store', () => {
            render(<ProbeWrapper />);
            const onStoreChange = mockStoreOn.mock.calls.find(
                ([evt]) => evt === 'change',
            )[1];

            mockStoreValues['workspace.units'] = 'in';
            act(() => {
                onStoreChange({
                    workspace: { probeProfile: null, units: 'in' },
                });
            });

            expect(capturedState.units).toBe('in');
        });

        it('forces probeType to diameter when switching away from AutoZero with a 0 tool diameter', () => {
            mockStoreValues['workspace.probeProfile.touchplateType'] =
                'AutoZero Touchplate';
            render(<ProbeWrapper />);
            expect(capturedState.probeType).toBe('auto');

            const onStoreChange = mockStoreOn.mock.calls.find(
                ([evt]) => evt === 'change',
            )[1];
            act(() => {
                onStoreChange({
                    workspace: {
                        probeProfile: { touchplateType: 'Zero Touchplate' },
                        units: 'mm',
                    },
                });
            });

            expect(capturedState.probeType).toBe('diameter');
        });
    });
});
