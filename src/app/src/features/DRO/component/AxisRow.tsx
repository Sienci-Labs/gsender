import { usePostHog } from '@posthog/react';
import { Button } from 'app/components/Button';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from 'app/components/shadcn/AlertDialog';
import { WCSInput } from 'app/features/DRO/component/WCSInput.tsx';
import type { AxisRange } from 'app/lib/valueRange';
import {
    type Axis,
    handleManualOffset,
    homeAxis,
} from 'app/features/DRO/utils/DRO.ts';
import { useWorkspaceState } from 'app/hooks/useWorkspaceState.ts';
import { useAppTranslation } from 'app/i18n';
import { gotoZero, zeroWCS } from '../utils/DRO.ts';

interface AxisRowProps {
    label: string;
    axis: Axis;
    mpos: string | number;
    wpos: string | number;
    disabled: boolean;
    homingMode: boolean;
    disablePositionUpdate?: boolean;
    disableGotoZero?: boolean;
    // Work positions the DRO field accepts, in the units shown
    zeroRange?: AxisRange | null;
}

export function AxisRow({
    label,
    axis,
    mpos,
    wpos,
    disabled,
    homingMode,
    disablePositionUpdate,
    disableGotoZero,
    zeroRange,
}: AxisRowProps) {
    const { t } = useAppTranslation();
    const { shouldWarnZero } = useWorkspaceState();
    const posthog = usePostHog();

    return (
        <div className="border border-gray-200 dark:border-outline rounded-md w-full flex flex-row items-stretch justify-between flex-1 max-xl:scale-95">
            {homingMode || !shouldWarnZero ? (
                <Button
                    onClick={() => {
                        if (homingMode) {
                            homeAxis(axis);
                            posthog?.capture('home_axis', { axis });
                        } else {
                            zeroWCS(axis, 0);
                            posthog?.capture('zero_axis', {
                                axis,
                                with_warning: false,
                            });
                        }
                    }}
                    size="responsive"
                    disabled={disabled}
                    variant={homingMode ? 'alt' : 'secondary'}
                    tooltip={{
                        content: homingMode
                            ? t('workspace:dro.axisRow.homeTooltip', {
                                  axis: label,
                              })
                            : t('workspace:dro.axisRow.zeroTooltip', {
                                  axis: label,
                              }),
                        side: 'left',
                    }}
                    aria-label={
                        homingMode
                            ? t('workspace:dro.axisRow.homeAriaLabel', {
                                  axis: label,
                              })
                            : t('workspace:dro.axisRow.zeroAriaLabel', {
                                  axis: label,
                              })
                    }
                >
                    <span className="font-bold font-mono text-xl transition-all transition-duration-300">
                        {`${homingMode ? 'H' : ''}${label}${homingMode ? '' : '0'}`}
                    </span>
                </Button>
            ) : (
                <AlertDialog>
                    <AlertDialogTrigger asChild>
                        <Button
                            disabled={disabled}
                            variant="secondary"
                            size="sm"
                            aria-label={t('workspace:dro.axisRow.zeroAxis', {
                                axis: label,
                            })}
                        >
                            <span className="font-bold font-mono text-xl transition-all transition-duration-300">
                                {`${label}0`}
                            </span>
                        </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent className="bg-white">
                        <AlertDialogHeader>
                            <AlertDialogTitle>
                                {t('workspace:dro.axisRow.confirmTitle', {
                                    axis: label,
                                })}
                            </AlertDialogTitle>
                            <AlertDialogDescription>
                                {t('workspace:dro.axisRow.confirmContent', {
                                    axis: label,
                                })}
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel>
                                {t('common:actions.cancel')}
                            </AlertDialogCancel>
                            <AlertDialogAction
                                onClick={() => {
                                    zeroWCS(label, 0);
                                    posthog?.capture('zero_axis', {
                                        axis: label,
                                        with_warning: true,
                                    });
                                }}
                            >
                                {t('common:actions.continue')}
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
            )}

            <WCSInput
                disabled={disabled}
                value={disablePositionUpdate ? undefined : (wpos as string)}
                axis={axis}
                movementHandler={handleManualOffset}
                range={zeroRange}
            />

            <span
                className="font-mono flex items-center text-sm text-gray-400 w-[9ch] text-center"
                data-testid={`mpos-${axis}`}
            >
                {disablePositionUpdate ? '0.00' : mpos}
            </span>

            <Button
                disabled={disabled || disableGotoZero}
                onClick={() => {
                    gotoZero(axis);
                    posthog?.capture('goto_zero_axis', { axis });
                }}
                variant="alt"
                size="responsive"
                tooltip={{
                    content: t('workspace:dro.axisRow.goToZeroTooltip', {
                        axis: label,
                    }),
                }}
                aria-label={t('workspace:dro.axisRow.goToZeroAriaLabel', {
                    axis: label,
                })}
            >
                <span className="text-lg font-mono">{label}</span>
            </Button>
        </div>
    );
}
