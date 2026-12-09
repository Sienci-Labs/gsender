import type { gSenderSetting } from 'app/features/Config/assets/SettingsMenu.ts';
import { SettingRow } from 'app/features/Config/components/SettingRow.tsx';
import { useSettings } from 'app/features/Config/utils/SettingsContext.tsx';
import { translateKey, useAppTranslation } from 'app/i18n';
import cn from 'classnames';
import React, { type JSX, useCallback } from 'react';

interface SettingSectionProps {
    settings: gSenderSetting[];
    label?: string;
    connected?: boolean;
    wizard?: () => JSX.Element;
    showEEPROMOnly?: boolean;
    id?: string;
}
export const SettingSection = React.memo(
    React.forwardRef<HTMLFieldSetElement, SettingSectionProps>(
        function SettingSection(
            {
                settings = [],
                label = null,
                connected = false,
                wizard,
                showEEPROMOnly,
                id,
            }: SettingSectionProps,
            ref,
        ): JSX.Element {
            const { setSettingsValues, setSettingsAreDirty } = useSettings();
            // Re-render when the language changes.
            useAppTranslation();

            const Wizard = wizard;

            const changeHandler = useCallback(
                // biome-ignore lint/suspicious/noExplicitAny: <>
                (i: number) => (v: any) => {
                    setSettingsAreDirty(true);

                    setSettingsValues((prev) => {
                        const updated = [...prev];
                        updated[i] = { ...updated[i], value: v, dirty: true };

                        const curSetting = updated[i];
                        // For just switches for now - if onDisable and false, run onDisable
                        if (
                            curSetting.type === 'boolean' &&
                            !v &&
                            'onDisable' in curSetting
                        ) {
                            curSetting.onDisable();
                        } else if (
                            curSetting.type === 'boolean' &&
                            v &&
                            'onEnable' in curSetting
                        ) {
                            curSetting.onEnable();
                        }

                        if ('onUpdate' in curSetting) {
                            curSetting.onUpdate();
                        }

                        if ('onChange' in curSetting) {
                            curSetting.onChange(v);
                        }

                        return updated;
                    });
                },
                [setSettingsAreDirty, setSettingsValues],
            );

            return (
                <fieldset
                    id={id}
                    ref={ref}
                    className={cn(
                        '[&:not(:first-child)]:border [&:not(:first-child)]:border-solid [&:not(:first-child)]:border-gray-300 rounded',
                        {
                            'hidden text-gray-600': settings.length === 0,
                        },
                    )}
                >
                    {label && !showEEPROMOnly && (
                        <legend className="flex flex-row gap-8 mt-4 py-2 px-2 items-center">
                            <span className="text-blue-600 dark:text-blue-400  text-xl">
                                {translateKey(label)}
                            </span>
                            {connected && Wizard && <Wizard />}
                        </legend>
                    )}
                    {settings.map((setting, index) => {
                        return (
                            <SettingRow
                                // Wizard/EEPROM rows have no globalIndex or key; fall
                                // back to a stable id so filtering never reuses one
                                // setting's instance for a different setting.
                                key={
                                    setting.globalIndex ??
                                    setting.key ??
                                    ('eID' in setting
                                        ? setting.eID
                                        : undefined) ??
                                    setting.label ??
                                    index
                                }
                                setting={setting}
                                changeHandler={changeHandler}
                            />
                        );
                    })}
                </fieldset>
            );
        },
    ),
);
