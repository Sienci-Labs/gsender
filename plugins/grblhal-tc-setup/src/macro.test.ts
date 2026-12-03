import { describe, expect, it } from 'vitest';

import {
    buildMacro,
    type MacroConfig,
    parseMacroDefaults,
    validateMacroConfig,
} from './macro';

const TEMPLATE = [
    '; header',
    '#<safe_z>     = -5    ; Machine Z for travel moves',
    '#<seek_dist>  = -100  ; Maximum fast probe travel',
    '#<seek_feed>  = 300   ; Fast probe feed',
    '#<retract>    = 2     ; Retract',
    '#<set_dist>   = -5    ; Maximum slow probe travel',
    '#<set_feed>   = 40    ; Slow probe feed',
    'G53 G0 Z[#<safe_z>]',
].join('\n');

const CONFIG: MacroConfig = {
    safe_z: -2.5,
    seek_dist: -80,
    seek_feed: 250,
    retract: 1.5,
    set_dist: -4,
    set_feed: 25,
};

describe('tc.macro builder', () => {
    it('reads defaults from the template', () => {
        expect(parseMacroDefaults(TEMPLATE)).toEqual({
            safe_z: -5,
            seek_dist: -100,
            seek_feed: 300,
            retract: 2,
            set_dist: -5,
            set_feed: 40,
        });
    });

    it('reads defaults from the bundled example macro', () => {
        expect(() => parseMacroDefaults()).not.toThrow();
    });

    it('substitutes values and keeps comments and usages', () => {
        const out = buildMacro(CONFIG, TEMPLATE);
        expect(out).toContain('#<safe_z>     = -2.5    ; Machine Z for travel moves');
        expect(out).toContain('#<set_feed>   = 25    ; Slow probe feed');
        expect(out).toContain('G53 G0 Z[#<safe_z>]');
        expect(parseMacroDefaults(out)).toEqual(CONFIG);
    });

    it('throws when a setting is missing', () => {
        const broken = TEMPLATE.replace(/^#<retract>.*$/m, '');
        expect(() => buildMacro(CONFIG, broken)).toThrow(/retract/);
    });

    it('validates signs', () => {
        expect(validateMacroConfig(CONFIG)).toEqual([]);
        expect(
            validateMacroConfig({ ...CONFIG, safe_z: 1, seek_dist: 5, set_feed: 0 }),
        ).toHaveLength(3);
    });
});
