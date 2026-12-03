// Builds the tc.macro text that gets uploaded to the SD card. The repo example
// is the single source; only the USER CONFIGURATION values are substituted.
import tcMacroTemplate from '../../../examples/grblHAL/tc.macro?raw';

export const MACRO_FILENAME = 'tc.macro';

export type MacroConfig = {
    safe_z: number;
    seek_dist: number;
    seek_feed: number;
    retract: number;
    set_dist: number;
    set_feed: number;
};

export const MACRO_FIELDS: Array<{
    key: keyof MacroConfig;
    label: string;
    help: string;
}> = [
    { key: 'safe_z', label: 'Safe Z (machine, mm)', help: 'Travel height. Must be below Z home (negative).' },
    { key: 'seek_dist', label: 'Fast probe distance (mm)', help: 'Maximum fast probe travel, negative.' },
    { key: 'seek_feed', label: 'Fast probe feed (mm/min)', help: '' },
    { key: 'retract', label: 'Retract (mm)', help: 'Back-off between the fast and slow probe.' },
    { key: 'set_dist', label: 'Slow probe distance (mm)', help: 'Maximum slow probe travel, negative.' },
    { key: 'set_feed', label: 'Slow probe feed (mm/min)', help: '' },
];

const paramLine = (key: string) =>
    new RegExp(`^(#<${key}>\\s*=\\s*)(-?\\d+(?:\\.\\d+)?)`, 'm');

export const parseMacroDefaults = (template: string = tcMacroTemplate): MacroConfig => {
    const out = {} as MacroConfig;
    for (const { key } of MACRO_FIELDS) {
        const match = template.match(paramLine(key));
        if (!match) {
            throw new Error(`tc.macro is missing the #<${key}> setting`);
        }
        out[key] = Number(match[2]);
    }
    return out;
};

export const validateMacroConfig = (config: MacroConfig): string[] => {
    const errors: string[] = [];
    for (const { key, label } of MACRO_FIELDS) {
        if (!Number.isFinite(config[key])) {
            errors.push(`${label} must be a number.`);
        }
    }
    if (config.safe_z >= 0) errors.push('Safe Z must be negative (below Z home).');
    if (config.seek_dist >= 0) errors.push('Fast probe distance must be negative.');
    if (config.set_dist >= 0) errors.push('Slow probe distance must be negative.');
    if (config.seek_feed <= 0) errors.push('Fast probe feed must be greater than 0.');
    if (config.set_feed <= 0) errors.push('Slow probe feed must be greater than 0.');
    if (config.retract <= 0) errors.push('Retract must be greater than 0.');
    return errors;
};

const formatNumber = (value: number) => String(Number(value.toFixed(4)));

export const buildMacro = (
    config: MacroConfig,
    template: string = tcMacroTemplate,
): string => {
    let text = template;
    for (const { key } of MACRO_FIELDS) {
        const re = paramLine(key);
        if (!re.test(text)) {
            throw new Error(`tc.macro is missing the #<${key}> setting`);
        }
        text = text.replace(re, `$1${formatNumber(config[key])}`);
    }
    return text;
};
