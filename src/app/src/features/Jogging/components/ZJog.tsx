import { usePostHog } from '@posthog/react';
import zLabels from 'app/features/Jogging/assets/zLabels.svg';
import TabJog from 'app/features/Jogging/components/TabJog.tsx';
import {
    continuousJogAxis,
    isPrimaryPress,
    type JoggerProps,
    stopContinuousJog,
    zMinusJog,
    zPlusJog,
} from 'app/features/Jogging/utils/Jogging.ts';
import { useAppTranslation } from 'app/i18n';
import { useLongPress } from 'use-long-press';

export function ZJog({
    feedrate,
    distance,
    canClick,
    threshold = 200,
}: JoggerProps) {
    const { t } = useAppTranslation();
    const posthog = usePostHog();

    const zPlusJogHandlers = useLongPress(
        () => {
            continuousJogAxis({ Z: 1 }, feedrate);
            posthog?.capture('jog_z_plus', {
                distance,
                feedrate,
                continuous: true,
            });
        },
        {
            threshold,
            filterEvents: isPrimaryPress,
            onCancel: () => {
                zPlusJog(distance, feedrate, false);
                posthog?.capture('jog_z_plus', {
                    distance,
                    feedrate,
                    continuous: false,
                });
            },
            onFinish: stopContinuousJog,
        },
    )();
    const zMinusJogHandlers = useLongPress(
        () => {
            continuousJogAxis({ Z: -1 }, feedrate);
            posthog?.capture('jog_z_minus', {
                distance,
                feedrate,
                continuous: true,
            });
        },
        {
            threshold,
            filterEvents: isPrimaryPress,
            onCancel: () => {
                zMinusJog(distance, feedrate, false);
                posthog?.capture('jog_z_minus', {
                    distance,
                    feedrate,
                    continuous: false,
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
            id="zJog"
            className="relative w-[45px] portrait:w-[52px] h-[168px] portrait:h-[195px]"
        >
            <TabJog
                topHandlers={zPlusJogHandlers}
                bottomHandlers={zMinusJogHandlers}
                canClick={canClick}
                idForTest="Z"
                topLabel={t('workspace:jogging.tab.plus', { axis: 'Z' })}
                bottomLabel={t('workspace:jogging.tab.minus', { axis: 'Z' })}
                onTopKeyDown={(e) => handleKeyDown(e, zPlusJog)}
                onBottomKeyDown={(e) => handleKeyDown(e, zMinusJog)}
                onPressCancel={stopContinuousJog}
            />
            <img
                src={zLabels}
                alt={t('workspace:jogging.tab.labelsAlt', { axis: 'Z' })}
                className="absolute top-0 left-0 pointer-events-none w-full h-full"
            />
        </div>
    );
}
