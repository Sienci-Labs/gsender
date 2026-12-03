// Redux state shape (the subset this plugin reads) and small helpers.
// Plugins can't import gSender code, so the bits we need are copied here.

export type Axes = { x: number; y: number; z: number };
type RawAxes = { x?: string | number; y?: string | number; z?: string | number };

export type HostState = {
    connection?: { isConnected?: boolean };
    controller?: {
        type?: string;
        hasHomed?: boolean;
        mpos?: RawAxes;
        state?: { status?: { activeState?: string } };
        settings?: {
            parameters?: Record<string, RawAxes | undefined>;
            settings?: Record<string, string | undefined>;
        };
    };
};

export const toAxes = (raw?: RawAxes): Axes | null => {
    if (!raw) return null;
    const x = Number(raw.x);
    const y = Number(raw.y);
    const z = Number(raw.z);
    if (![x, y, z].every(Number.isFinite)) return null;
    return { x, y, z };
};

export const round = (value: number, places = 3) =>
    Number(value.toFixed(places));

export const axesMatch = (
    a: Axes | null | undefined,
    b: Axes | null | undefined,
    tol = 0.002,
) =>
    !!a &&
    !!b &&
    Math.abs(a.x - b.x) <= tol &&
    Math.abs(a.y - b.y) <= tol &&
    Math.abs(a.z - b.z) <= tol;

const isBitSet = (value: string | undefined, bit: number) =>
    (Number(value ?? 0) & (1 << bit)) !== 0;

// Mirrors getDefaultToolChangePositionMM() in
// src/app/src/features/AccessoryInstaller/Wizards/tls/utils/defaultToolChangePosition.ts
// for grblHAL: 1/3 of the way from the right, 2/3 of the way from the back.
export const defaultToolChangePosition = (
    settings: Record<string, string | undefined> = {},
): { x: number; y: number } | null => {
    const xMax = Number(settings.$130);
    const yMax = Number(settings.$131);
    if (!xMax || !yMax) return null;

    // $23 bits 0/1 = X/Y homing direction; 0 = back right
    const corner = Number(settings.$23 ?? 0) & 3;
    const zeroOnHome = isBitSet(settings.$22, 3);
    const effective = zeroOnHome ? corner : 0;
    const isRightHome = effective === 0 || effective === 2;
    const isFrontHome = effective === 2 || effective === 3;

    const x = isRightHome ? -(xMax / 3) : xMax * (2 / 3);
    const y = isFrontHome ? yMax / 3 : -(yMax * (2 / 3));
    return { x: round(x), y: round(y) };
};

// Machine Z to retract to before XY moves, same as the TLS wizard's Go To.
export const retractZ = (settings: Record<string, string | undefined> = {}) =>
    isBitSet(settings.$22, 3) ? -1 : -Number(settings.$27 ?? 1);
