import { render } from '@testing-library/react';
import { useAppTranslation } from 'app/i18n';
import { SettingSection } from '../SettingSection';

// Regression test for React error #300 ("Rendered fewer hooks than expected")
// when Config search filtered a wizard row out and an EEPROM row slid into
// its slot. See SettingRow (wizard rendered as an element) and SettingSection
// (stable row keys).

// useAppTranslation must call a real hook, otherwise hook counts never differ
jest.mock('app/i18n', () => ({
    useAppTranslation: () => {
        const { useState } = jest.requireActual('react');
        // biome-ignore lint/correctness/useHookAtTopLevel: test mock
        useState(0);
        return { t: (k: string) => k };
    },
    translateKey: (k: string) => k,
    tk: (k: string) => k,
}));

jest.mock('app/features/Config/utils/SettingsContext.tsx', () => ({
    useSettings: () => ({
        settingsValues: [],
        setSettingsAreDirty: jest.fn(),
        setEEPROM: jest.fn(),
        setSettingsValues: jest.fn(),
        firmwareType: 'Grbl',
        connected: true,
        isSettingDefault: () => true,
        getEEPROMDefaultValue: () => '-',
        EEPROM: [],
        isFirmwareCurrent: false,
        getPendingOrStore: jest.fn(),
    }),
}));

jest.mock('app/features/Config/components/EEPROMSettingRow.tsx', () => ({
    EEPROMSettingRow: ({ eID }: { eID: string }) =>
        jest.requireActual('react').createElement('div', null, eID),
}));

jest.mock('app/lib/controller.ts', () => ({ __esModule: true, default: {} }));
jest.mock('app/store', () => ({
    __esModule: true,
    default: {
        get: (_k: string, d: unknown) => d,
        set: jest.fn(),
        on: jest.fn(),
        off: jest.fn(),
    },
}));
jest.mock('app/lib/toaster', () => ({ toast: {} }));
jest.mock('app/components/ConfirmationDialog/ConfirmationDialogLib.ts', () => ({
    Confirm: jest.fn(),
}));
jest.mock('app/components/Tooltip', () => ({
    __esModule: true,
    default: ({ children }: { children: unknown }) => children,
}));

// Stands in for SquaringToolWizard etc.: a wizard that calls a hook
function HookWizard() {
    const { t } = useAppTranslation();
    return <span>{t('wizard')}</span>;
}

// biome-ignore lint/suspicious/noExplicitAny: partial settings are enough here
const wizardSetting: any = {
    type: 'wizard',
    label: 'squareUpCncRails',
    description: 'desc',
    wizard: HookWizard,
};
// biome-ignore lint/suspicious/noExplicitAny: partial settings are enough here
const eepromSetting: any = { type: 'eeprom', eID: '$3' };

describe('SettingSection', () => {
    it('does not crash when a filter removes a wizard row ahead of an EEPROM row', () => {
        const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
        const { rerender, queryByText } = render(
            <SettingSection settings={[wizardSetting, eepromSetting]} />,
        );
        expect(queryByText('wizard')).not.toBeNull();

        // Search "Spindle": the wizard is filtered out in a single update
        expect(() =>
            rerender(<SettingSection settings={[eepromSetting]} />),
        ).not.toThrow();
        expect(queryByText('wizard')).toBeNull();
        expect(queryByText('$3')).not.toBeNull();
        spy.mockRestore();
    });
});
