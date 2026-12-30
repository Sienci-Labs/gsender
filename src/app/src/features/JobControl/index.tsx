import { Widget } from 'app/components/Widget';
import type {
    BasicPosition,
    GRBL_ACTIVE_STATES_T,
} from 'app/definitions/general';
import {
    getFirstToolChange,
    getOutOfRangeTools,
    getRackConfig,
    isToolProbed,
} from 'app/features/ATC/utils/ATCFunctions.ts';
import { SDCardProgress } from 'app/features/JobControl/SDCardProgress.tsx';
import { TransKey, useAppTranslation } from 'app/i18n';
import type { SenderStatus } from 'app/lib/definitions/sender_feeder';
import type { WORKFLOW_STATES_T } from 'app/store/definitions';
import cx from 'classnames';
import get from 'lodash/get';
import pubsub from 'pubsub-js';
import { type JSX, useEffect, useState } from 'react';
import { connect } from 'react-redux';
import {
    GRBL_ACTIVE_STATE_IDLE,
    PAUSE,
    START,
    STOP,
    WORKFLOW_STATE_IDLE,
} from '../../constants';
import ControlButton from './ControlButton';
import Overrides from './FeedOverride';
import OutlineButton from './OutlineButton';
import ProgressArea from './ProgressArea';
import StartFromLine from './StartFromLine';
import { useLastRunningLine } from './useLastRunningLine';

interface JobControlProps {
    workflow: { state: WORKFLOW_STATES_T };
    activeState: GRBL_ACTIVE_STATES_T;
    isConnected: boolean;
    fileLoaded: boolean;
    ovF: number;
    ovS: number;
    ovTimestamp: number;
    feedrate: string;
    spindle: string;
    senderStatus: SenderStatus;
    fileCompletion: number;
    currentTool: number;
    spindleToolEvents: {
        [key: string]: {
            M?: number;
            T?: number | string;
        };
    };
    toolOffsets: {
        [key: number]: BasicPosition;
    };
    atcEnabled: boolean;
    toolSet: string[];
    toolTableSize: number;
    hasToolTable: boolean;
}

const JobControl: React.FC<JobControlProps> = ({
    workflow,
    activeState,
    isConnected,
    fileLoaded,
    ovF,
    ovS,
    ovTimestamp,
    feedrate,
    spindle,
    senderStatus,
    fileCompletion,
    currentTool,
    spindleToolEvents,
    toolOffsets,
    atcEnabled,
    toolSet,
    toolTableSize,
    hasToolTable,
}) => {
    const { t } = useAppTranslation();
    const [lastLine, setLastLine] = useLastRunningLine(
        senderStatus?.currentLineRunning,
        fileCompletion,
    );
    const [pubsubTokens, setPubsubTokens] = useState([]);
    //const disabled = !isConnected || !fileLoaded;
    const { state: workflowState } = workflow;
    const disabled =
        !fileLoaded ||
        workflowState !== WORKFLOW_STATE_IDLE ||
        activeState !== GRBL_ACTIVE_STATE_IDLE;

    useEffect(() => {
        subscribe();
        return () => {
            unsubscribe();
        };
    }, []);

    const subscribe = () => {
        const tokens = [
            pubsub.subscribe(
                'disconnect:recovery',
                (_msg: string, { currentLineRunning }) => {
                    if (currentLineRunning) {
                        setLastLine(currentLineRunning);
                    }
                },
            ),
        ];
        setPubsubTokens(pubsubTokens.concat(tokens));
    };

    const unsubscribe = () => {
        pubsubTokens.forEach((token) => {
            pubsub.unsubscribe(token);
        });
        setPubsubTokens([]);
    };

    const onStop = () => {
        // The sender may already have been rewound (currentLineRunning 0);
        // in that case keep the line useLastRunningLine has tracked.
        if (senderStatus?.currentLineRunning > 0) {
            setLastLine(senderStatus.currentLineRunning);
        }
    };

    const validateFileForATC = (): [
        boolean,
        {
            type: string;
            title: string;
            body: JSX.Element;
        },
    ] => {
        // No ATC, always return a fine validation
        if (!atcEnabled) {
            return [false, null];
        }

        const outOfRangeTools = getOutOfRangeTools(
            toolSet,
            toolTableSize,
            hasToolTable,
        );
        if (outOfRangeTools.length > 0) {
            return [
                true,
                {
                    type: 'alert',
                    title: t(
                        'workspace:jobControl.atcValidation.outOfRange.title',
                    ),
                    body: (
                        <>
                            <p>
                                {t(
                                    'workspace:jobControl.atcValidation.outOfRange.description',
                                    {
                                        count: outOfRangeTools.length,
                                        list: outOfRangeTools
                                            .map((n) => `T${n}`)
                                            .join(', '),
                                        size: toolTableSize,
                                    },
                                )}
                            </p>
                            <p>
                                {t(
                                    'workspace:jobControl.atcValidation.outOfRange.remap',
                                    {
                                        count: outOfRangeTools.length,
                                    },
                                )}
                            </p>
                        </>
                    ),
                },
            ];
        }

        if (!spindleToolEvents) {
            return [false, null];
        }

        const { hasToolChange, tool: firstTool } = getFirstToolChange(
            spindleToolEvents,
            toolSet,
        );
        if (hasToolChange) {
            // Tool changes probe the tool they load, but a tool that is already
            // loaded is skipped - so an unprobed current tool that is also the
            // first tool in the file would never get probed.
            const currentZ = get(
                toolOffsets?.[Number(currentTool)],
                'toolOffsets.z',
                0,
            );
            if (
                currentTool > 0 &&
                firstTool === Number(currentTool) &&
                !isToolProbed(currentZ)
            ) {
                return [
                    true,
                    {
                        type: 'error',
                        title: t(
                            'workspace:jobControl.atcValidation.firstToolNotProbed.title',
                        ),
                        body: (
                            <>
                                <p>
                                    {t(
                                        'workspace:jobControl.atcValidation.firstToolNotProbed.description',
                                        { tool: currentTool },
                                    )}
                                </p>
                                <p>
                                    <TransKey
                                        i18nKey="workspace:jobControl.atcValidation.firstToolNotProbed.hint"
                                        components={{ bold: <b /> }}
                                    />
                                </p>
                            </>
                        ),
                    },
                ];
            }
            return [false, null];
        }
        // No tool change in file - prompt based on current tool and offsets

        // Tool selected with offsets
        if (currentTool > 0) {
            const offsets = toolOffsets[Number(currentTool)];
            const zOffset = get(offsets, 'toolOffsets.z', 0);

            // Tool selected with Offsets
            if (isToolProbed(zOffset)) {
                return [
                    true,
                    {
                        type: 'alert',
                        title: t(
                            'workspace:jobControl.atcValidation.usingCurrentTool.title',
                            {
                                tool: currentTool,
                            },
                        ),
                        body: (
                            <>
                                <p>
                                    {t(
                                        'workspace:jobControl.atcValidation.usingCurrentTool.description',
                                    )}
                                </p>
                                <p>
                                    {t(
                                        'workspace:jobControl.atcValidation.usingCurrentTool.confirm',
                                    )}
                                </p>
                            </>
                        ),
                    },
                ];
            } else {
                return [
                    true,
                    {
                        type: 'error',
                        title: t(
                            'workspace:jobControl.atcValidation.notProbed.title',
                        ),
                        body: (
                            <>
                                <p>
                                    {t(
                                        'workspace:jobControl.atcValidation.notProbed.description',
                                    )}
                                </p>
                                <p>
                                    <TransKey
                                        i18nKey="workspace:jobControl.atcValidation.notProbed.hint"
                                        components={{ bold: <b /> }}
                                    />
                                </p>
                            </>
                        ),
                    },
                ];
            }
            // Tool selected with no offsets
        } else {
            // no current tool - prompt to load one
            return [
                true,
                {
                    type: 'error',
                    title: t('workspace:jobControl.atcValidation.noTool.title'),
                    body: (
                        <>
                            <p>
                                {t(
                                    'workspace:jobControl.atcValidation.noTool.description',
                                )}
                            </p>
                            <p>
                                {t(
                                    'workspace:jobControl.atcValidation.noTool.loadTool',
                                )}
                            </p>
                            <p>
                                {t(
                                    'workspace:jobControl.atcValidation.noTool.alternative',
                                )}
                            </p>
                        </>
                    ),
                },
            ];
        }
    };

    return (
        <>
            <SDCardProgress />
            <div className="z-10 absolute bottom-[30%] portrait:bottom-[calc(50%+85px)] left-1/2 right-1/2 -translate-x-1/2 w-64 justify-center items-center flex">
                {isConnected && fileLoaded && senderStatus?.sent > 0 && (
                    <ProgressArea
                        senderStatus={senderStatus}
                        workflowState={workflowState}
                    ></ProgressArea>
                )}
            </div>
            <div className="relative h-full">
                <div
                    className={cx(
                        'bg-transparent z-10 absolute top-[-80px] left-1/2 right-1/2 flex flex-col justify-center items-center',
                        {
                            hidden: disabled,
                        },
                    )}
                >
                    <div className="flex flex-row gap-2 justify-center mb-3 w-full">
                        <OutlineButton disabled={disabled} />
                        <StartFromLine
                            disabled={disabled}
                            lastLine={lastLine}
                            atcValidator={validateFileForATC}
                        />
                    </div>
                </div>

                <div className="z-10 absolute top-[-30px] max-xl:top-[-34px] left-1/2 right-1/2 flex flex-row gap-2 justify-center items-center">
                    <ControlButton
                        type={START}
                        workflow={workflow}
                        activeState={activeState}
                        isConnected={isConnected}
                        fileLoaded={fileLoaded}
                        onStop={onStop}
                        validateATC={validateFileForATC}
                    />
                    <ControlButton
                        type={PAUSE}
                        workflow={workflow}
                        activeState={activeState}
                        isConnected={isConnected}
                        fileLoaded={fileLoaded}
                        onStop={onStop}
                    />
                    <ControlButton
                        type={STOP}
                        workflow={workflow}
                        activeState={activeState}
                        isConnected={isConnected}
                        fileLoaded={fileLoaded}
                        onStop={onStop}
                    />
                </div>
                <Widget>
                    <Widget.Content className="flex justify-center items-center flex-col">
                        <div className="mt-4 max-xl:mt-0">
                            <Overrides
                                ovF={ovF}
                                ovS={ovS}
                                ovTimestamp={ovTimestamp}
                                feedrate={feedrate}
                                spindle={spindle}
                                isConnected={isConnected}
                            />
                        </div>
                    </Widget.Content>
                </Widget>
            </div>
        </>
    );
};

export default connect((store) => {
    const workflow = get(store, 'controller.workflow');
    const activeState = get(store, 'controller.state.status.activeState');
    const isConnected = get(store, 'connection.isConnected');
    const fileLoaded = get(store, 'file.fileLoaded', false);
    const ov = get(store, 'controller.state.status.ov', [100, 100, 100]);
    const ovF = ov[0];
    const ovS = ov[2];
    const ovTimestamp = get(store, 'controller.state.status.ovTimestamp', 0);
    const feedrate = get(store, 'controller.state.status.feedrate');
    const spindle = get(store, 'controller.state.status.spindle');
    const senderStatus = get(store, 'controller.sender.status');
    const fileCompletion = get(store, 'controller.sender.status.finishTime', 0);

    const spindleToolEvents = get(store, 'file.spindleToolEvents', {});
    const toolOffsets = get(store, 'controller.settings.toolTable', {});
    const currentTool = get(store, 'controller.state.status.currentTool', -1);
    const atcFlag: string = get(
        store,
        'controller.settings.info.NEWOPT.ATC',
        '0',
    );
    const atcEnabled = atcFlag === '1';
    const toolSet = get(store, 'file.toolSet', []);
    const { toolTableSize, hasToolTable } = getRackConfig(
        get(store, 'controller.settings', {}),
    );

    const data: JobControlProps = {
        fileLoaded,
        workflow,
        activeState,
        isConnected,
        ovF,
        ovS,
        ovTimestamp,
        feedrate,
        spindle,
        senderStatus,
        fileCompletion,
        spindleToolEvents,
        toolOffsets,
        currentTool,
        atcEnabled,
        toolSet,
        toolTableSize,
        hasToolTable,
    };
    return data;
})(JobControl);
