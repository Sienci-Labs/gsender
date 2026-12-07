// An inclusive range of values, e.g. where a machine axis can go.
export interface AxisRange {
    min: number;
    max: number;
}

// Values within this much of a bound count as inside it, so a position that
// is only off by display rounding (e.g. 0.004 mm) isn't refused
const TOLERANCE = 0.005;

export function isInRange(value: number, range: AxisRange): boolean {
    return value >= range.min - TOLERANCE && value <= range.max + TOLERANCE;
}

// n.toFixed(decimals), but never "-0.00"
export function formatFixed(n: number, decimals: number): string {
    const s = n.toFixed(decimals);
    return Number(s) === 0 ? (0).toFixed(decimals) : s;
}

// "Outside machine travel: use -1220.00 to 30.00"
export function outOfRangeMessage(range: AxisRange, decimals: number) {
    return `Outside machine travel: use ${formatFixed(range.min, decimals)} to ${formatFixed(range.max, decimals)}`;
}
