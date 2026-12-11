import {
    Axis,
    handleManualOffset,
    homeAxis,
} from 'app/features/DRO/utils/DRO.ts';
import { Button } from 'app/components/Button';
import { zeroWCS, gotoZero } from '../utils/DRO.ts';
import { WCSInput } from 'app/features/DRO/component/WCSInput.tsx';
import { useWorkspaceState } from 'app/hooks/useWorkspaceState.ts';
import {
    AlertDialog,
    AlertDialogTrigger,
    AlertDialogContent,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogCancel,
    AlertDialogAction,
} from 'app/components/shadcn/AlertDialog';
import { usePostHog } from '@posthog/react';

import { trf, tr } from 'app/i18n';
interface AxisRowProps {
    label: string;
    axis: Axis;
    mpos: string | number;
    wpos: string | number;
    disabled: boolean;
    homingMode: boolean;
    disablePositionUpdate?: boolean;
    disableGotoZero?: boolean;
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
}: AxisRowProps) {
    const { shouldWarnZero } = useWorkspaceState();
    const posthog = usePostHog();

    return (
        <div className="border border-gray-200 dark:border-gray-700 rounded-md w-full flex flex-row items-stretch justify-between flex-1 max-xl:scale-95">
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
                            ? trf('Home your {axis}-axis', { axis: label })
                            : trf('Zero your {axis}-axis', { axis: label }),
                        side: 'left',
                    }}
                    aria-label={
                        homingMode
                            ? trf('Home {p0} axis: Move to physical machine limit', { p0: label })
                            : trf('Zero {axis} axis: Set current position as work zero', {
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
                            aria-label={trf('Zero {axis} axis', { axis: label })}
                        >
                            <span className="font-bold font-mono text-xl transition-all transition-duration-300">
                                {`${label}0`}
                            </span>
                        </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent className="bg-white">
                        <AlertDialogHeader>
                            <AlertDialogTitle>
                                {trf('Zero {p0} Axis', { p0: label })}
                            </AlertDialogTitle>
                            <AlertDialogDescription>
                                {trf('Are you sure you want to zero the {p0} axis?', { p0: label })}
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel>{tr('Cancel')}</AlertDialogCancel>
                            <AlertDialogAction
                                onClick={() => {
                                    zeroWCS(label, 0);
                                    posthog?.capture('zero_axis', {
                                        axis: label,
                                        with_warning: true,
                                    });
                                }}
                            >
                                {tr('Continue')}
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
                    content: trf('Go to {p0}-axis zero', { p0: label }),
                }}
                aria-label={trf('Go to {axis} axis zero: Move axis to its current work zero position', { axis: label })}
            >
                <span className="text-lg font-mono">{label}</span>
            </Button>
        </div>
    );
}
