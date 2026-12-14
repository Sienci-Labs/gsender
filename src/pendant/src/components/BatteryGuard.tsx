import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog';
import {
    WORKFLOW_STATE_IDLE,
    WORKFLOW_STATE_PAUSED,
    WORKFLOW_STATE_RUNNING,
} from 'app/constants';
import { useTypedSelector } from 'app/hooks/useTypedSelector';
import { useAppTranslation } from 'app/i18n';
import controller from 'app/lib/controller';
import type { RootState } from 'app/store/redux';
import cn from 'classnames';
import { BatteryWarning as BatteryWarningIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
    type BatteryWarning,
    approveLowBatteryStart,
    consumeLowBatteryStartApproval,
    onBatteryWarning,
} from '../batteryGuardBus';
import {
    type ArmedThresholds,
    CRITICAL_BATTERY_PERCENT,
    initArmed,
    isBatteryLow,
    stepThresholds,
} from '../hooks/batteryThresholds';
import { type BatteryState, useBattery } from '../hooks/useBattery';
import { useCarveMode } from './carve/useCarveMode';

const pauseJob = () => controller.command('gcode:pause');
const resumeJob = () => controller.command('gcode:resume');
// Same as the Stop button (ControlButton handleStop)
const stopJob = () => controller.command('gcode:stop', { force: true });

const isJobWarning = (w: BatteryWarning | null) =>
    w?.kind === 'paused' || w?.kind === 'startPaused';

type Action = {
    label: string;
    tone: 'primary' | 'secondary' | 'stop';
    onClick: () => void;
};

const ACTION_TONE: Record<Action['tone'], string> = {
    primary: 'bg-state-run border-transparent text-white',
    secondary: 'bg-surface-elevated border-outline-strong text-content-primary',
    stop: 'bg-action-stop border-transparent text-white',
};

/**
 * Watches the tablet's battery while it drains. At 20% and again at 10% it
 * pauses a running job and warns that a flat tablet means losing control of
 * the machine from here; starting a job on a low battery asks first (see
 * VizJobControls), and a start the pendant didn't gate - the legacy carve
 * screen, the desktop - is paused as soon as it runs. Mounted once, in
 * PendantShell.
 */
export default function BatteryGuard() {
    const { t } = useAppTranslation();
    const battery = useBattery();
    const mode = useCarveMode();
    const workflowState = useTypedSelector(
        (s: RootState) => s.controller.workflow.state,
    );
    const [warning, setWarning] = useState<BatteryWarning | null>(null);

    const armedRef = useRef<ArmedThresholds | null>(null);
    const batteryRef = useRef<BatteryState | null>(battery);
    batteryRef.current = battery;
    const modeRef = useRef(mode);
    modeRef.current = mode;
    const prevWorkflowRef = useRef(workflowState);

    useEffect(() => onBatteryWarning(setWarning), []);

    // Thresholds: once each, re-armed by charging back above them
    useEffect(() => {
        if (!battery) return;
        if (!armedRef.current) {
            armedRef.current = initArmed(battery);
            return;
        }
        const { armed, fired } = stepThresholds(armedRef.current, battery);
        armedRef.current = armed;
        if (fired === null) return;

        const currentMode = modeRef.current;
        if (currentMode === 'running') {
            pauseJob();
        }
        setWarning(
            currentMode === 'running' || currentMode === 'holdJob'
                ? { kind: 'paused', threshold: fired, percent: battery.percent }
                : { kind: 'idle', threshold: fired, percent: battery.percent },
        );
    }, [battery]);

    useEffect(() => {
        const prev = prevWorkflowRef.current;
        prevWorkflowRef.current = workflowState;
        if (prev === workflowState) return;

        // A job started without going through the pendant's start gate
        if (
            prev === WORKFLOW_STATE_IDLE &&
            workflowState === WORKFLOW_STATE_RUNNING &&
            !consumeLowBatteryStartApproval() &&
            isBatteryLow(batteryRef.current)
        ) {
            pauseJob();
            setWarning({
                kind: 'startPaused',
                percent: batteryRef.current.percent,
            });
            return;
        }

        // Resumed or stopped from somewhere else: the warning is stale
        if (
            prev === WORKFLOW_STATE_PAUSED ||
            workflowState === WORKFLOW_STATE_IDLE
        ) {
            setWarning((w) => (isJobWarning(w) ? null : w));
        }
    }, [workflowState]);

    const close = () => setWarning(null);

    const critical =
        warning !== null &&
        'threshold' in warning &&
        warning.threshold === CRITICAL_BATTERY_PERCENT;

    let title = '';
    let lines: string[] = [];
    let actions: Action[] = [];

    if (warning) {
        const { percent } = warning;
        title = critical
            ? t('notifications:pendant.battery.criticalTitle', { percent })
            : t('notifications:pendant.battery.lowTitle', { percent });

        const notCharging = t('notifications:pendant.battery.notCharging');
        const risk = t('notifications:pendant.battery.risk');
        const jobActions: Action[] = [
            {
                label: t('notifications:pendant.battery.stopJob'),
                tone: 'stop',
                onClick: () => {
                    stopJob();
                    close();
                },
            },
            {
                label: t('notifications:pendant.battery.stayPaused'),
                tone: 'secondary',
                onClick: close,
            },
        ];

        switch (warning.kind) {
            case 'paused':
            case 'startPaused':
                lines = [
                    `${notCharging} ${t(
                        warning.kind === 'paused'
                            ? 'notifications:pendant.battery.jobPaused'
                            : 'notifications:pendant.battery.startPaused',
                    )}`,
                    risk,
                    t('notifications:pendant.battery.plugInBeforeResuming'),
                ];
                actions = [
                    ...jobActions,
                    {
                        label: t('notifications:pendant.battery.resumeAnyway'),
                        tone: 'primary',
                        onClick: () => {
                            resumeJob();
                            close();
                        },
                    },
                ];
                break;
            case 'startGate':
                lines = [
                    notCharging,
                    risk,
                    t('notifications:pendant.battery.plugInBeforeStarting'),
                ];
                actions = [
                    {
                        label: t('common:actions.cancel'),
                        tone: 'secondary',
                        onClick: close,
                    },
                    {
                        label: t('notifications:pendant.battery.startAnyway'),
                        tone: 'primary',
                        onClick: () => {
                            approveLowBatteryStart();
                            warning.onContinue();
                            close();
                        },
                    },
                ];
                break;
            case 'idle':
                lines = [
                    notCharging,
                    risk,
                    t('notifications:pendant.battery.plugInSoon'),
                ];
                actions = [
                    {
                        label: t('common:actions.ok'),
                        tone: 'primary',
                        onClick: close,
                    },
                ];
                break;
        }
    }

    return (
        <AlertDialogPrimitive.Root open={warning !== null}>
            <AlertDialogPrimitive.Portal>
                <AlertDialogPrimitive.Overlay className="fixed inset-0 z-[9999] bg-black/70" />
                <AlertDialogPrimitive.Content
                    // Escape would read as a choice; make them pick one
                    onEscapeKeyDown={(e) => e.preventDefault()}
                    onOpenAutoFocus={(e) => e.preventDefault()}
                    className="fixed left-1/2 top-1/2 z-[9999] w-[min(92vw,520px)] -translate-x-1/2 -translate-y-1/2 outline-none"
                >
                    <div data-dark-theme="workshop" className="dark rounded-lg">
                        <div className="flex flex-col gap-4 p-5 rounded-lg border border-outline-subtle bg-surface-raised text-content-primary shadow-xl">
                            <div className="flex items-center gap-3">
                                <BatteryWarningIcon
                                    aria-hidden
                                    className={cn(
                                        'w-8 h-8 shrink-0',
                                        critical
                                            ? 'text-state-alarm'
                                            : 'text-state-pause',
                                    )}
                                />
                                <AlertDialogPrimitive.Title className="text-lg font-bold">
                                    {title}
                                </AlertDialogPrimitive.Title>
                            </div>
                            <AlertDialogPrimitive.Description asChild>
                                <div className="flex flex-col gap-2 text-sm text-content-secondary">
                                    {lines.map((line) => (
                                        <p key={line}>{line}</p>
                                    ))}
                                </div>
                            </AlertDialogPrimitive.Description>
                            <div className="flex gap-2 pt-1">
                                {actions.map((action) => (
                                    <button
                                        key={action.label}
                                        type="button"
                                        onClick={action.onClick}
                                        className={cn(
                                            'flex-1 py-3 rounded-md border text-[13px] font-bold transition-[filter] active:brightness-90',
                                            ACTION_TONE[action.tone],
                                        )}
                                    >
                                        {action.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                </AlertDialogPrimitive.Content>
            </AlertDialogPrimitive.Portal>
        </AlertDialogPrimitive.Root>
    );
}
