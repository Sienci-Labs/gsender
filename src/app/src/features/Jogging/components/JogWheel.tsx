import { usePostHog } from '@posthog/react';
import { WORKSPACE_MODE } from 'app/constants';

import {
    continuousJogAxis,
    isPrimaryPress,
    stopContinuousJog,
    xMinusJog,
    xMinusYMinus,
    xMinusYPlus,
    xPlusJog,
    xPlusYMinus,
    xPlusYPlus,
    yMinusJog,
    yPlusJog,
} from 'app/features/Jogging/utils/Jogging.ts';
import { useWorkspaceState } from 'app/hooks/useWorkspaceState';
import { useAppTranslation } from 'app/i18n';
import cn from 'classnames';
import { useLongPress } from 'use-long-press';

export interface JogWheelProps {
    canClick?: boolean;
    feedrate: number;
    distance: number;
    threshold: number;
}

export function JogWheel({
    distance,
    feedrate,
    canClick,
    threshold = 200,
}: JogWheelProps) {
    const { t } = useAppTranslation();
    const { mode } = useWorkspaceState();
    const posthog = usePostHog();

    const isRotaryMode = mode === WORKSPACE_MODE.ROTARY;

    const xPlusJogHandlers = useLongPress(
        () => {
            continuousJogAxis({ X: 1 }, feedrate);
            posthog?.capture('jog_x_plus', {
                distance,
                feedrate,
                continuous: true,
            });
        },
        {
            threshold,
            filterEvents: isPrimaryPress,
            onCancel: () => {
                xPlusJog(distance, feedrate, false);
                posthog?.capture('jog_x_plus', {
                    distance,
                    feedrate,
                    continuous: false,
                });
            },
            onFinish: () => {
                stopContinuousJog();
            },
        },
    )();
    const xMinusJogHandlers = useLongPress(
        () => {
            xMinusJog(1, feedrate, true);
            posthog?.capture('jog_x_minus', {
                distance,
                feedrate,
                continuous: true,
            });
        },
        {
            threshold,
            filterEvents: isPrimaryPress,
            onCancel: () => {
                xMinusJog(distance, feedrate, false);
            },
            onFinish: stopContinuousJog,
        },
    )();

    const yPlusJogHandlers = useLongPress(
        () => {
            yPlusJog(1, feedrate, true);
            posthog?.capture('jog_y_plus', {
                distance,
                feedrate,
                continuous: true,
            });
        },
        {
            threshold,
            filterEvents: isPrimaryPress,
            onCancel: () => {
                yPlusJog(distance, feedrate, false);
                posthog?.capture('jog_y_plus', {
                    distance,
                    feedrate,
                    continuous: false,
                });
            },
            onFinish: stopContinuousJog,
        },
    )();
    const yMinusJogHandlers = useLongPress(
        () => {
            yMinusJog(1, feedrate, true);
            posthog?.capture('jog_y_minus', {
                distance,
                feedrate,
                continuous: true,
            });
        },
        {
            threshold,
            filterEvents: isPrimaryPress,
            onCancel: () => {
                yMinusJog(distance, feedrate, false);
                posthog?.capture('jog_y_minus', {
                    distance,
                    feedrate,
                    continuous: false,
                });
            },
            onFinish: stopContinuousJog,
        },
    )();

    const xPlusYMinusHandlers = useLongPress(
        () => {
            continuousJogAxis({ X: 1, Y: -1 }, feedrate);
            posthog?.capture('jog_x_plus_y_minus', {
                distance,
                feedrate,
                continuous: true,
            });
        },
        {
            threshold,
            filterEvents: isPrimaryPress,
            onCancel: () => {
                xPlusYMinus(distance, feedrate, false);
                posthog?.capture('jog_x_plus_y_minus', {
                    distance,
                    feedrate,
                    continuous: false,
                });
            },
            onFinish: stopContinuousJog,
        },
    )();
    const xPlusYPlusHandlers = useLongPress(
        () => {
            continuousJogAxis({ X: 1, Y: 1 }, feedrate);
            posthog?.capture('jog_x_plus_y_plus', {
                distance,
                feedrate,
                continuous: true,
            });
        },
        {
            threshold,
            filterEvents: isPrimaryPress,
            onCancel: () => {
                xPlusYPlus(distance, feedrate, false);
                posthog?.capture('jog_x_plus_y_plus', {
                    distance,
                    feedrate,
                    continuous: false,
                });
            },
            onFinish: stopContinuousJog,
        },
    )();

    const xMinusYPlusHandlers = useLongPress(
        () => {
            continuousJogAxis({ X: -1, Y: 1 }, feedrate);
            posthog?.capture('jog_x_minus_y_plus', {
                distance,
                feedrate,
                continuous: true,
            });
        },
        {
            threshold,
            filterEvents: isPrimaryPress,
            onCancel: () => {
                xMinusYPlus(distance, feedrate, false);
                posthog?.capture('jog_x_minus_y_plus', {
                    distance,
                    feedrate,
                    continuous: false,
                });
            },
            onFinish: stopContinuousJog,
        },
    )();
    const xMinusYMinusHandlers = useLongPress(
        () => {
            continuousJogAxis({ X: -1, Y: -1 }, feedrate);
            posthog?.capture('jog_x_minus_y_minus', {
                distance,
                feedrate,
                continuous: true,
            });
        },
        {
            threshold,
            filterEvents: isPrimaryPress,
            onCancel: () => {
                xMinusYMinus(distance, feedrate, false);
                posthog?.capture('jog_x_minus_y_minus', {
                    distance,
                    feedrate,
                    continuous: false,
                });
            },
            onFinish: stopContinuousJog,
        },
    )();

    const standardColourClass =
        'fill-blue-500 hover:fill-blue-600 active:fill-blue-700';
    const altColourClass =
        'fill-robin-500 hover:fill-blue-400 active:fill-robin-700';
    const disabledColorClass =
        'fill-gray-400 hover:fill-gray-400 pointer-events-none';

    const handleKeyDown = (
        e: React.KeyboardEvent,
        action: (
            distance: number,
            feedrate: number,
            isContinuous: boolean,
        ) => void,
        segmentEnabled: boolean = true,
    ) => {
        // tabIndex and pointer-events only stop new interaction; a segment that
        // already had focus must not jog once jogging is disallowed (e.g. mid-job,
        // or a Y segment after switching to rotary mode)
        if (!canClick || !segmentEnabled) {
            return;
        }
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            action(distance, feedrate, false);
        }
    };

    // A cancelled pointer never produces the release that stops the jog, and
    // use-long-press binds neither pointercancel nor touchcancel. Both bubble,
    // so one pair on the root covers every wedge below.
    return (
        <svg
            viewBox="0 0 200 200"
            fill="none"
            className={cn(
                // touch-none keeps the browser from reclaiming a hold as a scroll.
                // If it does, it sends pointercancel instead of pointerup and the
                // long press never finishes - the jog would run on.
                'touch-none hover:transition-all duration-200 w-[180px] portrait:w-[210px] h-[180px] portrait:h-[210px]',
                {
                    'cursor-pointer': canClick,
                    'cursor-not-allowed': !canClick,
                },
            )}
            xmlns="http://www.w3.org/2000/svg"
            onPointerCancel={stopContinuousJog}
            onTouchCancel={stopContinuousJog}
            onContextMenu={(event) => event.preventDefault()}
        >
            <path
                id="xPlusYMinus"
                role="button"
                tabIndex={canClick && !isRotaryMode ? 0 : -1}
                aria-label={t('workspace:jogging.wheel.xPlusYMinus')}
                d="M180.191 140.859C171.562 157.794 157.794 171.562 140.859 180.191L100 100L180.191 140.859Z"
                className={cn(
                    canClick && !isRotaryMode
                        ? altColourClass
                        : disabledColorClass,
                )}
                onKeyDown={(e) => handleKeyDown(e, xPlusYMinus, !isRotaryMode)}
                {...xPlusYMinusHandlers}
            />
            <path
                id="xMinusYMinus"
                role="button"
                tabIndex={canClick && !isRotaryMode ? 0 : -1}
                aria-label={t('workspace:jogging.wheel.xMinusYMinus')}
                d="M59.1408 180.191C42.2063 171.562 28.438 157.794 19.8094 140.859L100 100L59.1408 180.191Z"
                className={cn(
                    canClick && !isRotaryMode
                        ? altColourClass
                        : disabledColorClass,
                )}
                onKeyDown={(e) => handleKeyDown(e, xMinusYMinus, !isRotaryMode)}
                {...xMinusYMinusHandlers}
            />
            <path
                id="xMinusYPlus"
                role="button"
                tabIndex={canClick && !isRotaryMode ? 0 : -1}
                aria-label={t('workspace:jogging.wheel.xMinusYPlus')}
                d="M19.8094 59.1409C28.438 42.2063 42.2063 28.438 59.1408 19.8094L100 100L19.8094 59.1409Z"
                className={cn(
                    canClick && !isRotaryMode
                        ? altColourClass
                        : disabledColorClass,
                )}
                onKeyDown={(e) => handleKeyDown(e, xMinusYPlus, !isRotaryMode)}
                {...xMinusYPlusHandlers}
            />
            <path
                id="xPlusYPlus"
                role="button"
                tabIndex={canClick && !isRotaryMode ? 0 : -1}
                aria-label={t('workspace:jogging.wheel.xPlusYPlus')}
                d="M140.859 19.8094C157.794 28.438 171.562 42.2063 180.191 59.1409L100 100L140.859 19.8094Z"
                className={cn(
                    canClick && !isRotaryMode
                        ? altColourClass
                        : disabledColorClass,
                )}
                onKeyDown={(e) => handleKeyDown(e, xPlusYPlus, !isRotaryMode)}
                {...xPlusYPlusHandlers}
            />
            <path
                id="yMinus"
                role="button"
                tabIndex={canClick && !isRotaryMode ? 0 : -1}
                aria-label={t('workspace:jogging.wheel.yMinus')}
                d="M138.268 192.388C126.136 197.413 113.132 200 100 200C86.8678 200 73.8642 197.413 61.7316 192.388L100 100L138.268 192.388Z"
                fill="#3F85C7"
                className={cn(
                    canClick && !isRotaryMode
                        ? standardColourClass
                        : disabledColorClass,
                )}
                onKeyDown={(e) => handleKeyDown(e, yMinusJog, !isRotaryMode)}
                {...yMinusJogHandlers}
            />
            <path
                id="xMinus"
                role="button"
                tabIndex={canClick ? 0 : -1}
                aria-label={t('workspace:jogging.wheel.xMinus')}
                d="M7.61205 138.268C2.58658 126.136 -1.14805e-06 113.132 0 100C1.14805e-06 86.8678 2.58658 73.8642 7.61206 61.7316L100 100L7.61205 138.268Z"
                fill="#3F85C7"
                className={cn(
                    canClick ? standardColourClass : disabledColorClass,
                )}
                onKeyDown={(e) => handleKeyDown(e, xMinusJog)}
                {...xMinusJogHandlers}
            />
            <path
                id="yPlus"
                role="button"
                tabIndex={canClick && !isRotaryMode ? 0 : -1}
                aria-label={t('workspace:jogging.wheel.yPlus')}
                d="M61.7316 7.61205C73.8642 2.58658 86.8678 -1.566e-07 100 0C113.132 1.566e-07 126.136 2.58658 138.268 7.61205L100 100L61.7316 7.61205Z"
                fill="#3F85C7"
                className={cn(
                    canClick && !isRotaryMode
                        ? standardColourClass
                        : disabledColorClass,
                )}
                onKeyDown={(e) => handleKeyDown(e, yPlusJog, !isRotaryMode)}
                {...yPlusJogHandlers}
            />
            <path
                id="xPlus"
                role="button"
                tabIndex={canClick ? 0 : -1}
                aria-label={t('workspace:jogging.wheel.xPlus')}
                d="M192.388 61.7317C197.413 73.8642 200 86.8678 200 100C200 113.132 197.413 126.136 192.388 138.268L100 100L192.388 61.7317Z"
                fill="#3F85C7"
                className={cn(
                    canClick ? standardColourClass : disabledColorClass,
                )}
                onKeyDown={(e) => handleKeyDown(e, xPlusJog)}
                {...xPlusJogHandlers}
            />
            <circle cx={99.9168} cy={100.415} r={38.5} fill="#F4F4F4" />
        </svg>
    );
}
