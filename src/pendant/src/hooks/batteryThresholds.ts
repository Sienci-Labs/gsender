import type { BatteryState } from './useBattery';

/** At or below this the battery is low: the top bar turns to the warning
 * colour, a running job is paused once, and starting a job asks first. */
export const LOW_BATTERY_PERCENT = 20;
/** The second, last warning. */
export const CRITICAL_BATTERY_PERCENT = 10;

export type BatteryThreshold =
    | typeof LOW_BATTERY_PERCENT
    | typeof CRITICAL_BATTERY_PERCENT;

/** Highest first. */
export const BATTERY_THRESHOLDS: readonly BatteryThreshold[] = [
    LOW_BATTERY_PERCENT,
    CRITICAL_BATTERY_PERCENT,
];

/** A used-up threshold re-arms once the battery is this far back above it,
 * so a reading hovering at the line doesn't warn over and over. */
export const REARM_MARGIN = 5;

/** Which thresholds can still fire. */
export type ArmedThresholds = Record<BatteryThreshold, boolean>;

/** The battery is draining and at or below the low threshold. */
export const isBatteryLow = (b: BatteryState | null): b is BatteryState =>
    b !== null && !b.charging && b.percent <= LOW_BATTERY_PERCENT;

/** Only thresholds the battery is above start armed: opening the app already
 * low warns at job start instead, not straight away. */
export function initArmed(b: BatteryState): ArmedThresholds {
    return {
        [LOW_BATTERY_PERCENT]: b.percent > LOW_BATTERY_PERCENT,
        [CRITICAL_BATTERY_PERCENT]: b.percent > CRITICAL_BATTERY_PERCENT,
    };
}

/** Feeds one battery reading through the thresholds. Fires at most one -
 * the lowest crossed, so a jump past both warns once, at the critical level -
 * and uses up every threshold it crossed. */
export function stepThresholds(
    armed: ArmedThresholds,
    b: BatteryState,
): { armed: ArmedThresholds; fired: BatteryThreshold | null } {
    const next = { ...armed };
    let fired: BatteryThreshold | null = null;

    for (const t of BATTERY_THRESHOLDS) {
        if (b.percent >= t + REARM_MARGIN) {
            next[t] = true;
        } else if (!b.charging && next[t] && b.percent <= t) {
            next[t] = false;
            fired = t; // thresholds run high to low, so the lowest wins
        }
    }

    return { armed: next, fired };
}
