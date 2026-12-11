import { Widget } from '../../components/Widget';
import { Tabs } from '../../components/Tabs';
import Console from '../Console';
import Probe from '../Probe';
import Spindle from '../Spindle';
import Coolant from '../Coolant';
import Rotary from '../Rotary';
import Macros from '../Macros';
import { useWidgetState } from 'app/hooks/useWidgetState';
import { useWorkspaceState } from 'app/hooks/useWorkspaceState';
import { ATCWidget } from 'app/features/ATC';
import { useTypedSelector } from 'app/hooks/useTypedSelector.ts';
import { RootState } from 'app/store/redux';
import { useTranslation } from 'app/i18n/useTranslation';

import { tr } from 'app/i18n';
export interface TabItem {
    label: string;
    content: React.ComponentType<{ isActive: boolean }>;
}

const tabs = [
    {
        label: tr('Probe'),
        content: Probe,
    },
    {
        label: tr('Macros'),
        content: Macros,
    },
    {
        label: tr('Spindle/Laser'),
        content: Spindle,
    },
    {
        label: tr('ATC'),
        content: ATCWidget,
    },
    {
        label: tr('Coolant'),
        content: Coolant,
    },
    {
        label: tr('Rotary'),
        content: Rotary,
    },
    {
        label: tr('Console'),
        content: Console,
    },
];

const Tools = () => {
    const { t } = useTranslation();
    const rotary = useWidgetState('rotary');
    const { spindleFunctions, coolantFunctions, atcEnabled } =
        useWorkspaceState();
    const atcReport = useTypedSelector(
        (state: RootState) => state.controller.settings.info?.NEWOPT?.ATC,
    );

    const atcEnabledOrCompiled = atcEnabled || atcReport === '1';

    const filteredTabs = tabs.filter((tab) => {
        if (tab.label === 'Rotary' && !rotary.tab.show) {
            return false;
        }

        if (tab.label === 'Spindle/Laser' && !spindleFunctions) {
            return false;
        }
        if (tab.label === 'ATC' && !atcEnabledOrCompiled) {
            return false;
        }

        if (tab.label === 'Coolant' && !coolantFunctions) {
            return false;
        }

        return true;
    });

    return (
        <Widget>
            <Widget.Content>
                <Tabs items={filteredTabs.map((tab) => ({ ...tab, label: t(tab.label) })) as TabItem[]} />
            </Widget.Content>
        </Widget>
    );
};

export default Tools;
