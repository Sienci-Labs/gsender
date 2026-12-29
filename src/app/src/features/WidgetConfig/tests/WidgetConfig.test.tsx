/**Tests for WidgetConfig - how widgets save their own settings
 *
 * Each widget (Spindle, Probe, Surfacing, Connection, ...) keeps its
 * settings under its own name in the app settings, e.g.
 *   widgets["spindle"].speed
 * - utils.translateKey builds that path from a key and a widget id.
 * - WidgetConfig: get / set / unset / replace one widget's settings.
 * - WidgetConfigProvider: gives a widget's settings to the screens inside.
 */

import { render, screen } from '@testing-library/react';
import { WidgetConfigContext } from 'app/features/WidgetConfig/context';
import { translateKey } from 'app/features/WidgetConfig/utils';
import WidgetConfig from 'app/features/WidgetConfig/WidgetConfig';
import {
    getWidgetConfigContext,
    WidgetConfigProvider,
} from 'app/features/WidgetConfig/WidgetContextProvider';
import { useContext } from 'react';

// ─── App settings stand-in ───────────────────────────────────────────
jest.mock('app/store', () => ({
    __esModule: true,
    default: {
        get: jest.fn((_key: string, fallback: unknown) => fallback),
        set: jest.fn(() => ({ saved: true })),
        unset: jest.fn(() => ({ removed: true })),
        replace: jest.fn(() => ({ replaced: true })),
    },
}));
const mockStore = require('app/store').default;

beforeEach(() => {
    jest.clearAllMocks();
});

//----------------------------------//
// ─── translateKey ────────────────//
//----------------------------------//

describe('translateKey (settings path)', () => {
    it('puts the key under the widget', () => {
        expect(translateKey('speed', 'spindle')).toBe(
            'widgets["spindle"].speed',
        );
    });

    it('keeps dotted keys', () => {
        expect(translateKey('laser.power', 'spindle')).toBe(
            'widgets["spindle"].laser.power',
        );
    });

    it('gives the whole widget for an empty key', () => {
        expect(translateKey('', 'probe')).toBe('widgets["probe"]');
    });

    // NOTE for Kevin: key.length is read without checking the key first,
    // so a missing key crashes. If this is fixed (e.g. `key ? ... : ...`),
    // change this test to expect 'widgets["probe"]'.
    it.each([undefined, null])('crashes for a %s key (bug)', (key) => {
        expect(() => translateKey(key as any, 'probe')).toThrow(TypeError);
    });
});

//----------------------------------//
// ─── WidgetConfig ────────────────//
//----------------------------------//

describe('WidgetConfig', () => {
    const config = new WidgetConfig('spindle');

    it('get reads the widget setting, with a fallback', () => {
        expect(config.get('speed', 1000)).toBe(1000);
        expect(mockStore.get).toHaveBeenCalledWith(
            'widgets["spindle"].speed',
            1000,
        );
    });

    it('get returns the saved value', () => {
        mockStore.get.mockReturnValueOnce(18000);
        expect(config.get('speed')).toBe(18000);
    });

    it('set saves the widget setting', () => {
        expect(config.set('speed', 12000)).toEqual({ saved: true });
        expect(mockStore.set).toHaveBeenCalledWith(
            'widgets["spindle"].speed',
            12000,
        );
    });

    it('unset removes the widget setting', () => {
        expect(config.unset('speed')).toEqual({ removed: true });
        expect(mockStore.unset).toHaveBeenCalledWith(
            'widgets["spindle"].speed',
        );
    });

    it('replace replaces the widget setting', () => {
        const value = { min: 0, max: 24000 };

        expect(config.replace('range', value)).toEqual({ replaced: true });
        expect(mockStore.replace).toHaveBeenCalledWith(
            'widgets["spindle"].range',
            value,
        );
    });

    it('an empty key reads the whole widget', () => {
        config.get('');
        expect(mockStore.get).toHaveBeenCalledWith(
            'widgets["spindle"]',
            undefined,
        );
    });

    it('remembers its widget id', () => {
        expect(new WidgetConfig('probe').widgetId).toBe('probe');
    });

    describe('with no widget id', () => {
        const noId = new WidgetConfig('');
        const message = 'The widget id cannot be an empty string';

        it.each([
            ['get', () => noId.get('speed')],
            ['set', () => noId.set('speed', 1)],
            ['unset', () => noId.unset('speed')],
            ['replace', () => noId.replace('speed', 1)],
        ])('%s throws and saves nothing', (_name, call) => {
            expect(call).toThrow(message);
            expect(mockStore.get).not.toHaveBeenCalled();
            expect(mockStore.set).not.toHaveBeenCalled();
            expect(mockStore.unset).not.toHaveBeenCalled();
            expect(mockStore.replace).not.toHaveBeenCalled();
        });
    });
});

//----------------------------------//
// ─── WidgetConfigProvider ────────//
//----------------------------------//

describe('WidgetConfigProvider', () => {
    // A screen inside the provider that uses the settings
    let ctx: any = null;
    const Reader = () => {
        ctx = getWidgetConfigContext();
        return <span>{ctx.widgetId}</span>;
    };

    beforeEach(() => {
        ctx = null;
    });

    it('gives the widget id to screens inside', () => {
        render(
            <WidgetConfigProvider widgetId="probe">
                <Reader />
            </WidgetConfigProvider>,
        );

        expect(screen.getByText('probe')).toBeInTheDocument();
    });

    it('get / set / unset / replace use that widget', () => {
        render(
            <WidgetConfigProvider widgetId="probe">
                <Reader />
            </WidgetConfigProvider>,
        );

        ctx.actions.get('touchPlate', 'standard');
        ctx.actions.set('touchPlate', 'autozero');
        ctx.actions.unset('touchPlate');
        ctx.actions.replace('touchPlate', 'xyz');

        const path = 'widgets["probe"].touchPlate';
        expect(mockStore.get).toHaveBeenCalledWith(path, 'standard');
        expect(mockStore.set).toHaveBeenCalledWith(path, 'autozero');
        expect(mockStore.unset).toHaveBeenCalledWith(path);
        expect(mockStore.replace).toHaveBeenCalledWith(path, 'xyz');
    });

    it('returns what the settings give back', () => {
        mockStore.get.mockReturnValueOnce('autozero');
        render(
            <WidgetConfigProvider widgetId="probe">
                <Reader />
            </WidgetConfigProvider>,
        );

        expect(ctx.actions.get('touchPlate', 'standard')).toBe('autozero');
        expect(ctx.actions.set('a', 1)).toEqual({ saved: true });
        expect(ctx.actions.unset('a')).toEqual({ removed: true });
        expect(ctx.actions.replace('a', 1)).toEqual({ replaced: true });
    });

    // NOTE for Kevin: the context always has a default value, so the
    // "Context unavailable" error in getWidgetConfigContext can never
    // happen. Outside a provider you silently get do-nothing actions.
    it('outside a provider gives empty do-nothing actions (no error)', () => {
        render(<Reader />);

        expect(ctx.widgetId).toBe('');
        expect(ctx.actions.get('x')).toBeUndefined();
        expect(ctx.actions.set('x', 1)).toBe(false);
        expect(ctx.actions.unset('x')).toEqual({});
        expect(ctx.actions.replace('x', 1)).toEqual({});
        expect(mockStore.set).not.toHaveBeenCalled();
    });

    it('throws "Context unavailable" if the context is empty', () => {
        const error = jest.spyOn(console, 'error').mockImplementation(() => {});

        expect(() =>
            render(
                <WidgetConfigContext.Provider value={null as any}>
                    <Reader />
                </WidgetConfigContext.Provider>,
            ),
        ).toThrow('Context unavailable');

        error.mockRestore();
    });

    it('the plain context works with useContext too', () => {
        let value: any = null;
        const Plain = () => {
            value = useContext(WidgetConfigContext);
            return null;
        };
        render(
            <WidgetConfigProvider widgetId="surfacing">
                <Plain />
            </WidgetConfigProvider>,
        );

        expect(value.widgetId).toBe('surfacing');
    });
});
