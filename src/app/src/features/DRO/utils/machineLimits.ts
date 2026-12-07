import { IMPERIAL_UNITS } from 'app/constants';
import { isBitSetInNumber } from 'app/features/DRO/utils/RapidPosition';
import type { AxisRange } from 'app/lib/valueRange';

export type LimitedAxis = 'x' | 'y' | 'z';

// Where each linear axis can travel, in machine coordinates (mm).
export type MachineEnvelope = Record<LimitedAxis, AxisRange | null>;

const AXES: { axis: LimitedAxis; travel: string; bit: number }[] = [
    { axis: 'x', travel: '$130', bit: 0 },
    { axis: 'y', travel: '$131', bit: 1 },
    { axis: 'z', travel: '$132', bit: 2 },
];

// Works out the machine-coordinate travel of each axis from the controller
// settings, the same way gSender's jog-to-corner buttons do:
//   - $130-$132 give the travel distance of X, Y and Z.
//   - Without "set machine origin to 0 on homing" (zeroOnHome), machine
//     coordinates always run negative from home: -travel to 0.
//   - With it, an axis whose $23 homing direction bit is set homes at its
//     negative end, so it runs 0 to +travel; otherwise -travel to 0.
// Returns null when homing is off ($22 bit 0), since machine coordinates
// then don't say where the machine physically is. An axis without a travel
// distance is left unlimited.
export function getMachineEnvelope(
    settings: Record<string, string | number | undefined>,
    zeroOnHome: boolean,
): MachineEnvelope | null {
    if (!isBitSetInNumber(String(settings.$22 ?? '0'), 0)) {
        return null;
    }
    const homingDirection = String(settings.$23 ?? '0');
    const envelope = { x: null, y: null, z: null } as MachineEnvelope;
    for (const { axis, travel, bit } of AXES) {
        const distance = Math.abs(Number(settings[travel]));
        if (!Number.isFinite(distance) || distance === 0) {
            continue;
        }
        const homesNegative =
            zeroOnHome && isBitSetInNumber(homingDirection, bit);
        envelope[axis] = homesNegative
            ? { min: 0, max: distance }
            : { min: -distance, max: 0 };
    }
    return envelope;
}

// Work positions a DRO field can be set to. Setting the current position
// to W puts work zero at machine position mpos - W, and that zero has to be
// somewhere on the machine.
export function zeroingRange(machine: AxisRange, mpos: number): AxisRange {
    return { min: mpos - machine.max, max: mpos - machine.min };
}

export type GoToMode = 'abs' | 'inc' | 'mcs';

// Values a Go To field can move to without leaving the machine.
export function goToRange(
    machine: AxisRange,
    mode: GoToMode,
    mpos: number,
    wpos: number,
): AxisRange {
    if (mode === 'mcs') {
        return machine;
    }
    // inc: a distance from the current position; abs: a work position,
    // which is the machine position minus the work offset (mpos - wpos)
    const shift = mode === 'inc' ? -mpos : wpos - mpos;
    return { min: machine.min + shift, max: machine.max + shift };
}

// Converts a mm range to the units the fields show.
export function rangeToUnits(range: AxisRange, units: string): AxisRange {
    if (units !== IMPERIAL_UNITS) {
        return range;
    }
    return { min: range.min / 25.4, max: range.max / 25.4 };
}
