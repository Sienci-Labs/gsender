import { usePostHog } from '@posthog/react';
import { Button } from 'app/components/Button';
import { ControlledInput } from 'app/components/ControlledInput';
import { Button as ShadButton } from 'app/components/shadcn/Button';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from 'app/components/shadcn/Dialog';
import Tooltip from 'app/components/Tooltip';
import { IMPERIAL_UNITS, METRIC_UNITS } from 'app/constants';
import { useTypedSelector } from 'app/hooks/useTypedSelector';
import { useWidgetState } from 'app/hooks/useWidgetState';
import { useWorkspaceState } from 'app/hooks/useWorkspaceState';
import { i18n, TransKey, useAppTranslation } from 'app/i18n';
import controller from 'app/lib/controller';
import { toast } from 'app/lib/toaster';
import { convertToImperial } from 'app/lib/units';
import { type RootState, store as reduxStore } from 'app/store/redux';
import { updateJobOverrides } from 'app/store/redux/slices/visualizer.slice';
import cx from 'classnames';
import pubsub from 'pubsub-js';
import { type JSX, type ReactNode, useEffect, useState } from 'react';
import { FaPlay } from 'react-icons/fa';
import { MdFormatListNumbered } from 'react-icons/md';
import { useSelector } from 'react-redux';
import { getSuggestedStartLine } from './useLastRunningLine';

type StartFromLineProps = {
    disabled: boolean;
    lastLine: number;
    /** Line the resume field starts on; defaults to 10 before lastLine. */
    initialStartLine?: number;
    /** Replaces the Start From button; receives the modal opener. */
    renderTrigger?: (open: () => void) => ReactNode;
    atcValidator?: () => [
        boolean,
        {
            type: string;
            title: string;
            body: JSX.Element;
        },
    ];
};

const StartFromLine = ({
    disabled,
    lastLine,
    initialStartLine,
    renderTrigger,
    atcValidator,
}: StartFromLineProps) => {
    const posthog = usePostHog();
    const { t } = useAppTranslation();
    const zMax = useTypedSelector((state) => state.file.bbox.max.z);
    const { units, safeRetractHeight } = useWorkspaceState();
    const { delay = 0 } = useWidgetState('spindle');
    const lineTotal = useSelector((state: RootState) => state.file.total);

    const calculateSafeHeight = () => {
        if (safeRetractHeight === 0) {
            return units === METRIC_UNITS ? 10 : 0.4;
        } else {
            return units === METRIC_UNITS
                ? safeRetractHeight
                : convertToImperial(safeRetractHeight);
        }
    };

    const [state, setState] = useState({
        showModal: false,
        needsRecovery: false,
        value: lastLine,
        startFromLine: initialStartLine ?? getSuggestedStartLine(lastLine),
        waitForHoming: false,
        useDefaultSafe: safeRetractHeight === 0,
        safeHeight: calculateSafeHeight(),
        defaultSafeHeight: units === METRIC_UNITS ? 10 : 0.4,
    });

    // useState only reads lastLine on mount; keep the suggestion in step with it
    useEffect(() => {
        setState((prev) => ({
            ...prev,
            value: lastLine,
            startFromLine: initialStartLine ?? getSuggestedStartLine(lastLine),
        }));
    }, [lastLine, initialStartLine]);

    // update units for safe height
    useEffect(() => {
        setState((prev) => ({
            ...prev,
            safeHeight: calculateSafeHeight(),
            defaultSafeHeight: units === METRIC_UNITS ? 10 : 0.4,
        }));
    }, [units, safeRetractHeight]);

    const handleStartFromLine = () => {
        const { safeHeight, startFromLine } = state;

        setState((prev) => ({
            ...prev,
            showModal: false,
            needsRecovery: false,
        }));

        const newSafeHeight =
            units === IMPERIAL_UNITS ? safeHeight * 25.4 : safeHeight;
        controller.command(
            'gcode:start',
            startFromLine,
            zMax,
            newSafeHeight,
            delay,
        );
        reduxStore.dispatch(
            updateJobOverrides({ isChecked: true, toggleStatus: 'overrides' }),
        );
        toast.info(i18n.t('notifications:jobControl.startFromLineRunning'), {
            position: 'bottom-right',
        });

        posthog?.capture('start_from_line', {
            line: startFromLine,
            safe_height: safeHeight,
            z_max: zMax,
            delay,
        });
    };

    const openModal = () => {
        const [invalidATC, payload] = atcValidator();
        if (invalidATC) {
            if (payload.type === 'error') {
                pubsub.publish('atc_validator', payload);
                return;
            }
        }

        setState((prev) => ({ ...prev, showModal: true }));
    };

    return (
        <>
            {renderTrigger ? (
                renderTrigger(openModal)
            ) : (
                <ShadButton
                    disabled={disabled}
                    variant="ghost"
                    className={cx(
                        'rounded-[0.2rem] border-solid border-2 text-base px-2',
                        {
                            'border-blue-400 bg-white text-blue-600 dark:bg-surface-raised dark:text-content-secondary [box-shadow:_2px_2px_5px_0px_var(--tw-shadow-color)] shadow-gray-400':
                                !disabled,
                            'border-gray-500 bg-gray-400 dark:bg-surface-raised dark:text-content-muted':
                                disabled,
                        },
                    )}
                    onClick={openModal}
                >
                    <MdFormatListNumbered className="text-2xl mr-1" />{' '}
                    {t('workspace:jobControl.startFromLine.button')}
                </ShadButton>
            )}
            <Dialog
                open={state.showModal}
                onOpenChange={() => {
                    setState((prev) => ({ ...prev, showModal: false }));
                }}
            >
                <DialogContent className="bg-white">
                    <DialogHeader>
                        <DialogTitle>
                            {state.needsRecovery
                                ? t(
                                      'workspace:jobControl.startFromLine.recoveryTitle',
                                  )
                                : t('workspace:jobControl.startFromLine.title')}
                        </DialogTitle>
                    </DialogHeader>
                    <div className="">
                        <div className="mb-4">
                            <p className="mb-2">
                                {t(
                                    'workspace:jobControl.startFromLine.description',
                                )}
                            </p>
                            <p className="mb-0 text-black dark:text-content-primary">
                                <TransKey
                                    i18nKey="workspace:jobControl.startFromLine.lastStopped"
                                    values={{
                                        total: lineTotal,
                                        line: lastLine,
                                    }}
                                    components={{ bold: <b /> }}
                                />
                            </p>
                            {state.value > 0 && (
                                <p>
                                    <TransKey
                                        i18nKey="workspace:jobControl.startFromLine.recommendation"
                                        values={{
                                            line: getSuggestedStartLine(
                                                lastLine,
                                            ),
                                        }}
                                        components={{ bold: <strong /> }}
                                    />
                                </p>
                            )}
                        </div>
                        <div className="mb-4">
                            <div className="grid grid-cols-4 gap-2 items-center">
                                <label htmlFor="resumeJobLine">
                                    {t(
                                        'workspace:jobControl.startFromLine.resumeAtLine',
                                    )}
                                </label>
                                <ControlledInput
                                    id="resumeJobLine"
                                    type="number"
                                    value={state.startFromLine}
                                    onChange={(e) => {
                                        const newValue = Number(e.target.value);
                                        if (
                                            newValue >=
                                            0 /* && newValue <= lineTotal */
                                        ) {
                                            setState((prev) => ({
                                                ...prev,
                                                startFromLine:
                                                    Math.ceil(newValue),
                                            }));
                                        }
                                    }}
                                    min={1}
                                    max={lineTotal}
                                />
                            </div>
                        </div>
                        <div className="mb-4">
                            <div className="grid grid-cols-4 gap-2 items-center">
                                {/*
                                    tooltip cannot be nested any deeper, or the controlled input
                                    wont fire onBlur when you click off of it
                                */}
                                <Tooltip
                                    content={t(
                                        'workspace:jobControl.startFromLine.defaultValue',
                                        {
                                            value: state.defaultSafeHeight,
                                        },
                                    )}
                                >
                                    <>
                                        <label htmlFor="safeHeight">
                                            {t(
                                                'workspace:jobControl.startFromLine.safeHeight',
                                            )}
                                        </label>
                                        <ControlledInput
                                            id="safeHeight"
                                            type="number"
                                            value={state.safeHeight}
                                            onChange={(e) => {
                                                setState((prev) => ({
                                                    ...prev,
                                                    safeHeight: Number(
                                                        e.target.value,
                                                    ),
                                                }));
                                            }}
                                            suffix={units}
                                        />
                                    </>
                                </Tooltip>
                                <span className="text-sm col-span-2">
                                    {t(
                                        'workspace:jobControl.startFromLine.safeHeightHint',
                                    )}
                                </span>
                            </div>
                        </div>
                        <div className="mb-4">
                            <p className="text-[#E2943B]">
                                {t(
                                    'workspace:jobControl.startFromLine.calculates',
                                )}
                            </p>
                        </div>
                        <div className="flex justify-center">
                            <Button
                                onClick={handleStartFromLine}
                                variant={'primary'}
                                // disabled={!isConnected}
                                className="flex flex-row p-3 items-center gap-2 portrait:px-6 portrait:text-xl"
                            >
                                <FaPlay className="ml-2" />
                                <span>
                                    {t(
                                        'workspace:jobControl.startFromLine.start',
                                    )}
                                </span>
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
};

export default StartFromLine;
