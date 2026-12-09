/** biome-ignore-all lint/a11y/useButtonType: <> */
/** biome-ignore-all lint/suspicious/noExplicitAny: <> */
/** biome-ignore-all lint/suspicious/noArrayIndexKey: <> */
import { Confirm } from 'app/components/ConfirmationDialog/ConfirmationDialogLib.ts';
import Tooltip from 'app/components/Tooltip';
import { GRBLHAL } from 'app/constants';
import type { EEPROM } from 'app/definitions/firmware';
import type {
    gSenderSetting,
    gSenderSettingsValues,
} from 'app/features/Config/assets/SettingsMenu.ts';
import { EEPROMSettingRow } from 'app/features/Config/components/EEPROMSettingRow.tsx';
import { BooleanSettingInput } from 'app/features/Config/components/SettingInputs/BooleanSettingInput.tsx';
import { EventInput } from 'app/features/Config/components/SettingInputs/EventInput.tsx';
import { IPSettingInput } from 'app/features/Config/components/SettingInputs/IP.tsx';
import { JogInput } from 'app/features/Config/components/SettingInputs/JogInput.tsx';
import { LocationInput } from 'app/features/Config/components/SettingInputs/LocationInput.tsx';
import { NumberSettingInput } from 'app/features/Config/components/SettingInputs/NumberSettingInput.tsx';
import { RadioSettingInput } from 'app/features/Config/components/SettingInputs/RadioSettingInput.tsx';
import { SelectSettingInput } from 'app/features/Config/components/SettingInputs/SelectSettingInput.tsx';
import { TextAreaInput } from 'app/features/Config/components/SettingInputs/TextAreaInput.tsx';
import { useSettings } from 'app/features/Config/utils/SettingsContext.tsx';
import { translateKey, useAppTranslation } from 'app/i18n';
import controller from 'app/lib/controller.ts';
import { toast } from 'app/lib/toaster';
import store from 'app/store';
import cn from 'classnames';
import pubsub from 'pubsub-js';
import React, { type JSX } from 'react';
import { BiReset } from 'react-icons/bi';
import PathSelection from './SettingInputs/PathSelection';

interface SettingRowProps {
    setting: gSenderSetting;
    index?: number;
    subIndex?: number;
    changeHandler: (v: any) => any;
}

function returnSettingControl(
    _connected: boolean,
    setting: gSenderSetting,
    value: gSenderSettingsValues = 0,
    index: number = -1,
    handler: (v: any) => void,
) {
    switch (setting.type) {
        case 'boolean':
            return (
                <BooleanSettingInput
                    value={value as boolean}
                    index={index}
                    onChange={handler}
                    disabled={setting.disabled}
                />
            );
        case 'select': {
            const isNumericOptions = setting.options?.every(
                (o) => typeof o === 'number',
            );
            return (
                <SelectSettingInput
                    options={setting.options}
                    labels={setting.labels?.map((label) => translateKey(label))}
                    index={index}
                    value={value as string}
                    onChange={(v) => handler(isNumericOptions ? Number(v) : v)}
                    disabled={setting.disabled}
                />
            );
        }
        case 'number':
            return (
                <NumberSettingInput
                    unit={setting.unit}
                    value={value as number}
                    index={index}
                    onChange={handler}
                    max={setting.max}
                    min={setting.min}
                />
            );
        case 'radio':
            return (
                <RadioSettingInput
                    options={setting.options}
                    labels={setting.labels?.map((label) => translateKey(label))}
                    index={index}
                    value={value as string}
                    onChange={handler}
                />
            );
        case 'ip':
            return (
                <IPSettingInput
                    ip={value as unknown as number[]}
                    index={index}
                    onChange={handler}
                />
            );
        case 'hybrid':
            return (
                <NumberSettingInput
                    unit={setting.unit}
                    value={value as number}
                    index={index}
                    onChange={handler}
                    max={setting.max}
                    min={setting.min}
                />
            );
        case 'event':
            return <EventInput eventType={setting.eventType} />;
        case 'location':
            return (
                <LocationInput
                    value={value as unknown as object}
                    onChange={handler}
                    unit={setting.unit}
                />
            );
        case 'textarea':
            return (
                <TextAreaInput
                    value={value as string}
                    index={index}
                    onChange={handler}
                />
            );
        case 'wizard': {
            // Render as an element, not setting.wizard(): a direct call would
            // attribute the wizard's hooks to SettingRow, and SettingRow's
            // hook count changes when a filtered list reuses it for another row.
            const Wizard = setting.wizard;
            return <Wizard />;
        }
        case 'jog':
            return (
                <JogInput
                    value={value as unknown as object}
                    index={index}
                    onChange={handler}
                />
            );
        case 'path':
            return (
                <PathSelection
                    value={value as string}
                    index={index}
                    onChange={handler}
                />
            );
        default:
            return setting.type;
    }
}

export const SettingRow = React.memo(function SettingRow({
    setting,
    changeHandler,
}: SettingRowProps): JSX.Element {
    const {
        settingsValues,
        setSettingsAreDirty,
        setEEPROM,
        setSettingsValues,
        firmwareType,
        connected,
        isSettingDefault,
        getEEPROMDefaultValue,
        EEPROM,
        isFirmwareCurrent,
        getPendingOrStore,
    } = useSettings();
    const { t } = useAppTranslation();

    const displaySetting = { ...setting };
    const hybridShouldUseEEPROM =
        setting.type === 'hybrid' && firmwareType === GRBLHAL;
    // Default function to not hidden
    let isHidden = false;
    if (setting?.hidden) {
        isHidden = setting.hidden(getPendingOrStore);
    }
    if (setting.hideWhenFirmwareCurrent && isFirmwareCurrent) {
        isHidden = true;
    }

    const handleSettingsChange = (index: number) => (value: any) => {
        setSettingsAreDirty(true);
        setEEPROM((prev) => {
            const updated = [...prev];
            const current = updated[index];
            updated[index] = {
                ...current,
                // save the value from before we started editing
                ogValue: current.ogValue || current.value,
                value,
                dirty: true,
            };
            return updated;
        });
    };

    function handleSingleSettingReset(setting: EEPROM, value: string | number) {
        setEEPROM((prev) => {
            const updated = [...prev];
            const eeprom =
                updated[updated.findIndex((val) => val.setting === setting)];
            // if the value is edited, but the original value that was saved is equal to the default value,
            // we know that the eeprom in the firmware = default,
            // so we can safely set it to the default here.
            // we need to do this, because if the firmware value hasnt changed from default,
            // then resetting it will NOT trigger a redux update,
            // which means the config input will not update to show the default value -
            // it will stay as the edited value.
            if (eeprom.dirty && eeprom.ogValue === value) {
                eeprom.value = value;
                eeprom.ogValue = null;
            }
            eeprom.dirty = false;
            return updated;
        });
        controller.command('gcode', [`${setting}=${value}`, '$$']);
        toast.success(t('config:row.restored', { setting, value }), {
            position: 'bottom-right',
        });
    }

    function handleProgramSettingReset(setting: gSenderSetting) {
        if (setting.type === 'hybrid' && firmwareType === GRBLHAL) {
            const effectiveEID =
                Object.hasOwn(setting, 'remap') && isFirmwareCurrent
                    ? setting.remap
                    : setting.eID;
            const eepromValue = EEPROM.filter(
                (o) => o.setting === effectiveEID,
            )[0];
            if (eepromValue) {
                const defaultVal = getEEPROMDefaultValue(effectiveEID);
                if (defaultVal !== '-') {
                    handleSingleSettingReset(effectiveEID, defaultVal);
                    // since hybrids are sometimes referenced using the settings values, we have to update that as well
                    store.set(setting.key, defaultVal);
                    setSettingsValues((prev) => {
                        const updated = [...prev];
                        updated[setting.globalIndex].value = defaultVal;
                        updated[setting.globalIndex].dirty = false;
                        return updated;
                    });
                } else {
                    toast.error(
                        t('config:row.noDefault', { setting: effectiveEID }),
                    );
                }
            }
        }
        if ('key' in setting) {
            if (setting.defaultValue !== null) {
                store.set(setting.key, setting.defaultValue);
                setSettingsValues((prev) => {
                    const updated = [...prev];
                    updated[setting.globalIndex].value = setting.defaultValue;
                    updated[setting.globalIndex].dirty = false;
                    return updated;
                });
            }
        }
        // resetting to default is the same as clicking "Apply Settings", so
        // run the same onApply side effect updateAllSettings would run
        setting.onApply?.();
        pubsub.publish('programSettingReset', setting.key);
    }

    const populatedValue = settingsValues[setting.globalIndex] || {
        type: 'text',
    };

    // switching this setting away from a folder stops gSender from scanning it, so warn the user
    function getResetConfirmContent(setting: gSenderSetting) {
        if (setting.key === 'workspace.userPluginsDir' && setting.value) {
            return (
                <div className="flex flex-col gap-2 text-left">
                    <p>{t('config:row.resetPluginsDirIntro')}</p>
                    <p className="w-full break-all rounded-md ring-1 ring-gray-300 dark:ring-outline bg-gray-50 dark:bg-surface-sunken font-mono text-xs p-2">
                        {setting.value}
                    </p>
                    <p>{t('config:row.resetPluginsDirWarning')}</p>
                </div>
            );
        }
        return t('config:row.resetConfirm');
    }

    // if EEPROM or Hybrid and not connected, show nothing
    if (
        (setting.type === 'eeprom' || setting.type === 'hybrid') &&
        !connected
    ) {
        return <></>;
    }

    if (
        connected &&
        (setting.type === 'eeprom' ||
            (setting.type === 'hybrid' && hybridShouldUseEEPROM))
    ) {
        if (isHidden) {
            return <></>;
        }
        let idToUse = setting.eID;
        if (Object.hasOwn(setting, 'remap') && isFirmwareCurrent) {
            idToUse = setting.remap;
        }
        return (
            <EEPROMSettingRow
                eID={idToUse}
                changeHandler={handleSettingsChange}
                resetHandler={handleSingleSettingReset}
                linkLabel={setting.toolLink}
                link={setting.toolLinkLabel}
                min={setting.min}
                max={setting.max}
            />
        );
    }

    const isDefault = isSettingDefault(populatedValue);

    return (
        <div
            className={cn(
                'p-2 flex flex-row flex-wrap items-center text-gray-700 border-b border-gray-200',
                {
                    hidden: isHidden,
                    'odd:bg-yellow-50 even:bg-yellow-50 dark:bg-blue-900 dark:text-content-primary':
                        !isDefault,
                },
            )}
        >
            <span className="w-full sm:w-1/5 font-xl sm:mb-0 mb-2 dark:text-content-muted flex items-center justify-between sm:block ">
                <span>{translateKey(setting.label)}</span>
                <span className="sm:hidden flex flex-row gap-2">
                    {!isDefault && (
                        <Tooltip content={t('config:row.resetTooltip')}>
                            <button
                                className="text-3xl"
                                title=""
                                onClick={() => {
                                    Confirm({
                                        title: t('config:row.resetTitle'),
                                        content:
                                            getResetConfirmContent(
                                                populatedValue,
                                            ),
                                        confirmLabel: t('common:actions.yes'),
                                        onConfirm: () => {
                                            handleProgramSettingReset(
                                                populatedValue,
                                            );
                                        },
                                    });
                                }}
                            >
                                <BiReset />
                            </button>
                        </Tooltip>
                    )}
                    <span className="text-robin-500 min-w-9" />
                </span>
            </span>
            <span className="w-full sm:w-2/5 order-2 sm:order-3 text-gray-600 dark:text-content-secondary text-sm flex flex-col gap-2 max-sm:mb-4 mb-2">
                {translateKey(setting.description)
                    .split('\n')
                    .map((line: string, index: number) => (
                        <p key={index}>{line}</p>
                    ))}
            </span>
            <span className="w-full sm:w-1/5 sm:order-none order-3 text-xs px-4 dark:text-content-secondary sm:mb-0  max-sm:mb-2 mb-0">
                {returnSettingControl(
                    connected,
                    displaySetting,
                    setting.valueTransform
                        ? setting.valueTransform(populatedValue.value)
                        : populatedValue.value,
                    setting.globalIndex,
                    changeHandler(populatedValue.globalIndex),
                )}
            </span>
            <span className="hidden sm:flex w-1/5 text-xs px-4 flex-row gap-2 justify-end">
                {!isDefault && (
                    <Tooltip content={t('config:row.resetTooltip')}>
                        <button
                            className="text-3xl"
                            title=""
                            onClick={() => {
                                Confirm({
                                    title: t('config:row.resetTitle'),
                                    content:
                                        getResetConfirmContent(populatedValue),
                                    confirmLabel: t('common:actions.yes'),
                                    onConfirm: () => {
                                        handleProgramSettingReset(
                                            populatedValue,
                                        );
                                    },
                                });
                            }}
                        >
                            <BiReset />
                        </button>
                    </Tooltip>
                )}
                <span className="text-robin-500 min-w-9" />
            </span>
        </div>
    );
});
