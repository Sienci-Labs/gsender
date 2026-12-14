import cn from 'classnames';
import { Timer, TimerOff } from 'lucide-react';
import { useHoldToActivate } from '../../../hooks/useHoldToActivate';
import { setQuickTap, useQuickTap } from '../../../hooks/useQuickTap';

/** Switches hold-to-confirm controls to single tap (Start job still needs a
 * hold). The switch itself always needs a hold, both ways, so a stray tap
 * can't turn the safeguards off. Yellow border while quick tap is on. */
export default function QuickTapButton() {
    const [quickTap] = useQuickTap();
    const { progress, holding, hintNode, bind } = useHoldToActivate(
        () => setQuickTap(!quickTap),
        {
            alwaysHold: true,
            hint: quickTap
                ? 'Hold to turn quick tap off'
                : 'Hold to turn quick tap on',
        },
    );
    const Icon = quickTap ? TimerOff : Timer;
    const label = quickTap
        ? 'Quick tap on: hold to turn off'
        : 'Quick tap off: hold to turn on';

    return (
        <button
            type="button"
            aria-label={label}
            aria-pressed={quickTap}
            title={label}
            {...bind}
            className={cn(
                'relative overflow-hidden select-none touch-none h-11 w-11 shrink-0 rounded-md flex items-center justify-center transition-colors',
                quickTap
                    ? 'border-2 border-yellow-400 bg-surface-elevated text-yellow-300'
                    : 'border border-outline bg-surface-elevated text-content-secondary',
                holding && 'ring-2 ring-white/60',
            )}
        >
            <span
                aria-hidden
                className={cn(
                    'absolute inset-y-0 left-0 pointer-events-none',
                    quickTap ? 'bg-yellow-400/25' : 'bg-white/20',
                )}
                style={{ width: `${progress * 100}%` }}
            />
            <Icon className="relative w-5 h-5" strokeWidth={2.25} />
            {hintNode}
        </button>
    );
}
