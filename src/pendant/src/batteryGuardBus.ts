import type { BatteryThreshold } from './hooks/batteryThresholds';

/** What the battery warning dialog is showing. */
export type BatteryWarning =
    /** A threshold was crossed with a job in progress; it has been paused. */
    | { kind: 'paused'; threshold: BatteryThreshold; percent: number }
    /** A threshold was crossed with no job to pause. */
    | { kind: 'idle'; threshold: BatteryThreshold; percent: number }
    /** Start was pressed on a low battery; nothing has been sent yet. */
    | { kind: 'startGate'; percent: number; onContinue: () => void }
    /** A job started elsewhere on a low battery and was paused at once. */
    | { kind: 'startPaused'; percent: number };

type Listener = (warning: BatteryWarning) => void;

const listeners = new Set<Listener>();

/** Shows the warning in the one BatteryGuard dialog (replacing any open). */
export function showBatteryWarning(warning: BatteryWarning) {
    listeners.forEach((listener) => listener(warning));
}

export function onBatteryWarning(listener: Listener) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

// A start the user already confirmed on a low battery must not be paused
// again by the guard when the workflow goes to running.
const APPROVAL_MS = 10_000;
let startApprovedAt = 0;

export function approveLowBatteryStart() {
    startApprovedAt = Date.now();
}

/** True once, if a low-battery start was confirmed in the last few seconds. */
export function consumeLowBatteryStartApproval() {
    const approved = Date.now() - startApprovedAt < APPROVAL_MS;
    startApprovedAt = 0;
    return approved;
}
