import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from 'app/components/shadcn/Select';
import controller from 'app/lib/controller.ts';
import { RootState } from 'app/store/redux';
import Tooltip from 'app/components/Tooltip';
import { GRBL_ACTIVE_STATE_RUN, WORKFLOW_STATE_RUNNING } from 'app/constants';
import { usePostHog } from '@posthog/react';
import { useTranslation } from 'app/i18n/useTranslation';
import { tr } from 'app/i18n';

const availableWorkspaces = {
    G54: 'P1',
    G55: 'P2',
    G56: 'P3',
    G57: 'P4',
    G58: 'P5',
    G59: 'P6',
};

export type GrblWorkspace = 'G54' | 'G55' | 'G56' | 'G57' | 'G58' | 'G59';

export function WorkspaceSelector() {
    const { t } = useTranslation();
    const posthog = usePostHog();
    const activeWorkspace = useSelector(
        (state: RootState) => state.controller.modal.wcs,
    );
    const isConnected = useSelector(
        (state: RootState) => state.connection.isConnected,
    );

    const activeState = useSelector(
        (state: RootState) => state.controller.state.status?.activeState,
    );

    const workflowState = useSelector(
        (state: RootState) => state.controller.workflow.state,
    );

    const [workspace, setWorkspace] = useState<GrblWorkspace>('G54');

    // Update selected workspace if it changes elsewhere
    useEffect(() => {
        setWorkspace(activeWorkspace);
    }, [activeWorkspace]);

    function onWorkspaceSelect(value: GrblWorkspace) {
        setWorkspace(value);
        controller.command('gcode', value);
        posthog?.capture('workspace_selected', { workspace: value });
    }

    const disabled =
        !isConnected ||
        activeState === GRBL_ACTIVE_STATE_RUN ||
        workflowState === WORKFLOW_STATE_RUNNING;

    return (
        <div className="absolute top-4 right-4 w-56 flex flex-row items-center justify-end gap-2">
            <span className="text-gray-400 text-normal">{t('Workspace')}:</span>
            <Tooltip content={t('Select a workspace')} side="left">
                <div>
                    <Select
                        onValueChange={onWorkspaceSelect}
                        value={workspace}
                        disabled={disabled}
                    >
                        <SelectTrigger
                            className="max-w-24 h-7 bg-white rounded-md border-solid border border-gray-300"
                            aria-label={tr('Select workspace')}
                        >
                            <SelectValue placeholder="G54" />
                        </SelectTrigger>
                        <SelectContent className="flex-1 bg-white">
                            <SelectGroup className="bg-white">
                                {Object.entries(availableWorkspaces).map(
                                    (option, _index) => {
                                        const [key, value] = option;
                                        return (
                                            <SelectItem
                                                key={key}
                                                value={key}
                                                className="bg-white h-8"
                                            >
                                                {`${key} (${value})`}
                                            </SelectItem>
                                        );
                                    },
                                )}
                            </SelectGroup>
                        </SelectContent>
                    </Select>
                </div>
            </Tooltip>
        </div>
    );
}
