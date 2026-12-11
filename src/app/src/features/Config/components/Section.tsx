import React, { useMemo } from 'react';
import { tr } from 'app/i18n';
import {
    gSenderEEEPROMSettings,
    gSenderSettings,
    gSenderSubSection,
} from 'app/features/Config/assets/SettingsMenu.ts';
import { SettingSection } from 'app/features/Config/components/SettingSection.tsx';
import { useSettings } from 'app/features/Config/utils/SettingsContext.tsx';
import { useTranslation } from 'app/i18n/useTranslation';
import cn from 'classnames';

interface SectionProps {
    title: string;
    children?: React.ReactNode;
    activeSection?: number;
    key: string;
    connected?: boolean;
    id: string;
    index: number;
    settings: gSenderSettings[];
    eeprom?: gSenderEEEPROMSettings;
    wizard?: () => JSX.Element;
    showEEPROMOnly?: boolean;
}

export const Section = React.forwardRef(
    (
        {
            title,
            id,
            settings,
            connected = false,
            wizard = null,
            showEEPROMOnly,
        }: SectionProps,
        ref,
    ) => {
        const { settingsFilter } = useSettings();
        const { t } = useTranslation();

        // Must be capitalized so React treats it as a component (gives it its own
        // fiber/hook registry). Calling wizard() inline would attribute any hooks
        // inside the wizard to Section, causing conditional-hook violations.
        const Wizard = wizard;

        const filteredSettings = useMemo(
            () =>
                settings.map((s: gSenderSubSection) => ({
                    ...s,
                    settings: s.settings.filter((o) => settingsFilter(o)),
                })),
            [settings, settingsFilter],
        );

        const settingsAvailable = filteredSettings.reduce(
            (a, b) => a + b.settings.length,
            0,
        );
        return showEEPROMOnly ? (
            filteredSettings.length > 0 &&
                filteredSettings.map((setting: gSenderSubSection, index) => {
                    return (
                        <div
                            key={setting.label ?? index}
                            className="bg-gray-100 rounded-xl shadow p-6 max-xl:p-3 flex flex-col gap-6 dark:bg-dark dark:text-white"
                        >
                            <SettingSection
                                connected={connected}
                                settings={setting.settings}
                                label={tr(setting.label)}
                                wizard={setting.wizard}
                                showEEPROMOnly={true}
                            />
                        </div>
                    );
                })
        ) : (
            <div
                id={id}
                className={cn({
                    hidden: settingsAvailable === 0,
                })}
            >
                <div className="flex flex-row gap-8 py-2">
                    <h1
                        className="mb-2 text-3xl ml-4 font-sans dark:text-white"
                        id={`h-${id}`}
                        ref={ref}
                    >
                        {t(title)}
                    </h1>
                    {connected && Wizard && <Wizard />}
                </div>
                <div className="bg-gray-100 rounded-xl shadow p-6 max-xl:p-3 flex flex-col gap-6 dark:bg-dark dark:text-white">
                    {filteredSettings.map(
                        (setting: gSenderSubSection, index) => {
                            return (
                                <SettingSection
                                    key={setting.label ?? index}
                                    connected={connected}
                                    settings={setting.settings}
                                    label={tr(setting.label)}
                                    wizard={setting.wizard}
                                />
                            );
                        },
                    )}
                </div>
            </div>
        );
    },
);
