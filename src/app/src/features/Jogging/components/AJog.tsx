import { usePostHog } from '@posthog/react';
import aLabels from 'app/features/Jogging/assets/aLabels.svg';
import TabJog from 'app/features/Jogging/components/TabJog.tsx';
import {
    aMinusJog,
    aPlusJog,
    continuousJogAxis,
    isPrimaryPress,
    type JoggerProps,
    stopContinuousJog,
} from 'app/features/Jogging/utils/Jogging.ts';
import { useAppTranslation } from 'app/i18n';
import { useLongPress } from 'use-long-press';

export function AJog({
    feedrate,
    distance,
    canClick,
    isRotaryMode,
    threshold = 200,
}: JoggerProps) {
    const { t } = useAppTranslation();
    const posthog = usePostHog();

    const axis = isRotaryMode ? 'Y' : 'A';

    const aPlusJogHandlers = useLongPress(
        () => {
            continuousJogAxis({ [axis]: 1 }, feedrate);
            posthog?.capture('jog_a_plus', {
                distance,
                feedrate,
                continuous: true,
                isRotaryMode,
            });
        },
        {
            threshold,
            filterEvents: isPrimaryPress,
            onCancel: () => {
                aPlusJog(distance, feedrate, false);
                posthog?.capture('jog_a_plus', {
                    distance,
                    feedrate,
                    continuous: false,
                    isRotaryMode,
                });
            },
            onFinish: stopContinuousJog,
        },
    )();
    const aMinusJogHandlers = useLongPress(
        () => {
            continuousJogAxis({ [axis]: -1 }, feedrate);
            posthog?.capture('jog_a_minus', {
                distance,
                feedrate,
                continuous: true,
                isRotaryMode,
            });
        },
        {
            threshold,
            filterEvents: isPrimaryPress,
            onCancel: () => {
                aMinusJog(distance, feedrate, false);
                posthog?.capture('jog_a_minus', {
                    distance,
                    feedrate,
                    continuous: false,
                    isRotaryMode,
                });
            },
            onFinish: stopContinuousJog,
        },
    )();

    const handleKeyDown = (
        e: React.KeyboardEvent,
        action: (
            distance: number,
            feedrate: number,
            isContinuous: boolean,
        ) => void,
    ) => {
        // tabIndex and pointer-events only stop new interaction; a segment that
        // already had focus must not jog once jogging is disallowed (e.g. mid-job)
        if (!canClick) {
            return;
        }
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            action(distance, feedrate, false);
        }
    };

    return (
        <div
            id="aJog"
            className="relative w-[45px] portrait:w-[52px] h-[168px] portrait:h-[195px]"
        >
            <TabJog
                topHandlers={aPlusJogHandlers}
                bottomHandlers={aMinusJogHandlers}
                canClick={canClick}
                idForTest="A"
                topLabel={t('workspace:jogging.tab.plus', { axis })}
                bottomLabel={t('workspace:jogging.tab.minus', { axis })}
                onTopKeyDown={(e) => handleKeyDown(e, aPlusJog)}
                onBottomKeyDown={(e) => handleKeyDown(e, aMinusJog)}
                onPressCancel={stopContinuousJog}
            />
            <img
                src={aLabels}
                alt={t('workspace:jogging.tab.labelsAlt', { axis: 'A' })}
                className="absolute top-0 right-0 pointer-events-none w-full h-full object-contain"
            />
        </div>
    );
}
