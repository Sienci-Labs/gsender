import React, { MouseEventHandler, useEffect, useMemo } from 'react';
import { Menu } from './components/Menu';
import { Section } from './components/Section';
import { Search } from 'app/features/Config/components/Search.tsx';
import { ApplicationPreferences } from 'app/features/Config/components/ApplicationPreferences.tsx';
import { useSettings } from 'app/features/Config/utils/SettingsContext';
import { useTranslation } from 'app/i18n/useTranslation';
import { ProfileBar } from 'app/features/Config/components/ProfileBar.tsx';
import { useInView, InView } from 'react-intersection-observer';
import { EEPROMNotConnectedWarning } from 'app/features/Config/components/EEPROMNotConnectedWarning.tsx';
import { useTypedSelector } from 'app/hooks/useTypedSelector.ts';
import { RootState } from 'app/store/redux';
import { FilterDefaultToggle } from 'app/features/Config/components/FilterDefaultToggle.tsx';
import pubsub from 'pubsub-js';
import store from 'app/store';
import { useDispatch } from 'react-redux';
import { updateAccessibility } from 'app/store/redux/slices/preferences.slice';
import {
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
} from 'app/components/shadcn/Tabs';
import { gSenderSetting, SettingsMenuSection } from './assets/SettingsMenu';
import { convertEIDToNumber } from 'app/lib/numeral';
import controller from 'app/lib/controller.ts';
import { GRBLHAL, WORKFLOW_STATE_IDLE } from 'app/constants';
import { resolveGrblCoreDefaults } from 'app/features/Config/utils/grblCoreMigration.ts';
import { tr } from 'app/i18n';

export function Config() {
    const dispatch = useDispatch();
    const [activeSection, setActiveSection] = React.useState<number>(0);
    const [showFlashDialog, setShowFlashDialog] = React.useState(false);
    const { ref: inViewRef } = useInView({
        threshold: 0.2,
    });

    useEffect(() => {
        const token = pubsub.subscribe('accessibility:update', () => {
            const accessibility = store.get('workspace.accessibility');
            if (accessibility) {
                dispatch(updateAccessibility(accessibility));
            }
        });
        return () => {
            pubsub.unsubscribe(token);
        };
    }, [dispatch]);

    const connected = useTypedSelector(
        (state: RootState) => state.connection.isConnected,
    );

    const workflowState = useTypedSelector(
        (state: RootState) => state.controller.workflow.state,
    );

    const [visibleSection, setVisibleSection] = React.useState('h-section-0');
    const [activeTab, setActiveTab] = React.useState('config');

    function setInView(inView: any, entry: any) {
        if (inView) {
            setVisibleSection(entry.target.getAttribute('id'));
        }
    }

    useEffect(() => {
        if (connected && workflowState === WORKFLOW_STATE_IDLE) {
            controller.command('gcode', ['$$']);
        }
    }, []);

    const { settings, EEPROM } = useSettings();
    const { t } = useTranslation();

    // lets extract all the eeprom settingsd
    const allEEPROM: gSenderSetting[] = useMemo(
        () =>
            EEPROM.map((filtered) => ({
                type: 'eeprom' as const,
                description: filtered.description,
                unit: filtered.unit,
                eID: filtered.setting,
                globalIndex: filtered.globalIndex,
                value: filtered.value,
                defaultValue: filtered.defaultValue,
            })),
        [EEPROM],
    );
    const eepromSettings: SettingsMenuSection[] = useMemo(
        () => [
            {
                label: '',
                icon: null,
                settings: [
                    {
                        label: '',
                        settings: allEEPROM,
                    },
                ],
            },
        ],
        [allEEPROM],
    );

    function navigateToSection(
        _e: MouseEventHandler<HTMLButtonElement>,
        index: number,
    ) {
        document
            .getElementById(`section-${index}`)
            .scrollIntoView({ behavior: 'instant' });
        setTimeout(() => {
            setVisibleSection(`h-section-${index}`);
        }, 50);
    }

    return (
        <div className="w-full flex flex-grow-0 shadow bg-white overflow-y-hidden box-border no-scrollbar dark:bg-dark">
            {activeTab === 'config' ? (
                <Menu
                    menu={settings}
                    onClick={navigateToSection}
                    activeSection={visibleSection}
                />
            ) : (
                <div className="flex flex-col w-1/5 border border-gray-200 border-l-0 pl-1 divide-y bg-white dark:bg-dark dark:border-gray-700 dark:text-white max-sm:hidden" />
            )}
            <div className="flex flex-col fixed-content-area w-full">
                <div className="min-h-1/5 bg-white border border-bottom border-gray-200 flex flex-row justify-between gap-2 items-center pl-24 max-xl:pl-5 max-sm:p-3 dark:bg-dark dark:border-gray-700">
                    <Search />
                    <FilterDefaultToggle />
                    <ApplicationPreferences />
                </div>
                <Tabs defaultValue="config">
                    <TabsList className="w-full pb-0 border-b rounded-b-none">
                        <TabsTrigger
                            value="config"
                            className="w-full dark:text-white"
                            onClick={() => setActiveTab('config')}
                        >
                            {t('All Config')}
                        </TabsTrigger>
                        <TabsTrigger
                            value="eeprom"
                            className="w-full dark:text-white"
                            onClick={() => setActiveTab('eeprom')}
                        >
                            {tr('EEPROM')}
                        </TabsTrigger>
                    </TabsList>
                    <TabsContent
                        value="config"
                        className="flex flex-col fixed-config-area"
                    >
                        <div
                            className="px-10 max-xl:px-2 gap-8 pt-4 mb-24 box-border flex flex-col overflow-y-scroll relative"
                            ref={inViewRef}
                        >
                            <EEPROMNotConnectedWarning connected={connected} />
                            {settings.map((item, index) => {
                                return (
                                    <InView
                                        key={`IV-section-${index}`}
                                        onChange={setInView}
                                        threshold={0}
                                        rootMargin="0px 0px -75% 0px"
                                        className={'bg-red-500'}
                                    >
                                        {({ ref }) => {
                                            return (
                                                <Section
                                                    title={tr(item.label)}
                                                    key={`section-${index}`}
                                                    id={`section-${index}`}
                                                    index={index}
                                                    settings={item.settings}
                                                    eeprom={item.eeprom}
                                                    ref={ref}
                                                    connected={connected}
                                                    wizard={item.wizard}
                                                />
                                            );
                                        }}
                                    </InView>
                                );
                            })}
                        </div>
                    </TabsContent>
                    <TabsContent
                        value="eeprom"
                        className="flex flex-col fixed-config-area"
                    >
                        <div
                            className="px-10 max-xl:px-2 gap-8 pt-4 mb-24 box-border flex flex-col overflow-y-scroll relative"
                            ref={inViewRef}
                        >
                            <EEPROMNotConnectedWarning connected={connected} />
                            {eepromSettings.map((item, index) => {
                                return (
                                    <InView
                                        key={`IV-section-${index}`}
                                        onChange={setInView}
                                        threshold={0}
                                        rootMargin="0px 0px -75% 0px"
                                        className={'bg-red-500'}
                                    >
                                        {({ ref }) => {
                                            return (
                                                <Section
                                                    title={tr(item.label)}
                                                    key={`section-${index}`}
                                                    id={`section-${index}`}
                                                    index={index}
                                                    settings={item.settings}
                                                    eeprom={item.eeprom}
                                                    connected={connected}
                                                    wizard={item.wizard}
                                                    showEEPROMOnly={true}
                                                    ref={ref}
                                                />
                                            );
                                        }}
                                    </InView>
                                );
                            })}
                        </div>
                    </TabsContent>
                </Tabs>
                <ProfileBar />
            </div>
        </div>
    );
}
