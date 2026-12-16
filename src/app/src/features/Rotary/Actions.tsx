import Button from 'app/components/Button';
import { useTypedSelector } from 'app/hooks/useTypedSelector';

import MountingSetup from './MountingSetup';
import {
    getZAxisProbing,
    getYAxisAlignmentProbing,
    runProbing,
} from './utils/probeCommands';
import {
    GRBL,
    GRBL_ACTIVE_STATE_IDLE,
    WORKFLOW_STATE_RUNNING,
    WORKSPACE_MODE,
} from 'app/constants';
import { useNavigate } from 'react-router';
import { useWorkspaceState } from 'app/hooks/useWorkspaceState';
import { Confirm } from 'app/components/ConfirmationDialog/ConfirmationDialogLib';
import { tr } from 'app/i18n';

const Actions = () => {
    const navigate = useNavigate();
    const isConnected = useTypedSelector(
        (state) => state.connection.isConnected,
    );
    const workflow = useTypedSelector((state) => state.controller.workflow);
    const activeState = useTypedSelector(
        (state) => state.controller.state?.status?.activeState,
    );
    const firmwareType = useTypedSelector((state) => state.controller.type);
    const { mode: workspaceMode } = useWorkspaceState();

    const isInRotaryMode = workspaceMode === WORKSPACE_MODE.ROTARY;

    return (
        <div className="grid grid-cols-2 gap-3">
            <Button
                size="sm"
                onClick={() => navigate('/tools/rotary-surfacing')}
                disabled={firmwareType === GRBL && !isInRotaryMode}
                tooltip={{
                    content: tr('Open rotary surfacing tool'),
                }}
            >
                {tr('Rotary Surfacing')}
            </Button>
            <MountingSetup
                isDisabled={
                    isInRotaryMode ||
                    workflow.state === WORKFLOW_STATE_RUNNING ||
                    activeState !== GRBL_ACTIVE_STATE_IDLE
                }
            />
            <Button
                size="sm"
                variant="primary"
                onClick={() => {
                    Confirm({
                        title: tr('Rotary Z-Axis probing'),
                        content:
                            tr("Click 'Run' to start the Rotary Z-Axis probing cycle"),
                        confirmLabel: tr('Run'),
                        onConfirm: () => {
                            runProbing('Rotary Z-Axis', getZAxisProbing());
                        },
                    });
                }}
                disabled={
                    !isConnected ||
                    (firmwareType === GRBL && !isInRotaryMode) ||
                    workflow.state === WORKFLOW_STATE_RUNNING ||
                    activeState !== GRBL_ACTIVE_STATE_IDLE
                }
                tooltip={{
                    content: tr('Run rotary Z-axis probing'),
                    side: 'left',
                }}
            >
                {tr('Probe Rotary Z-Axis')}
            </Button>
            <Button
                size="sm"
                variant="primary"
                onClick={() => {
                    Confirm({
                        title: tr('Rotary Y-Axis alignment'),
                        content:
                            tr("Click 'Run' to start the Rotary Y-Axis alignment cycle"),
                        confirmLabel: tr('Run'),
                        onConfirm: () => {
                            runProbing(
                                'Y-Axis Alignment',
                                getYAxisAlignmentProbing(),
                            );
                        },
                    });
                }}
                disabled={
                    !isConnected ||
                    isInRotaryMode ||
                    workflow.state === WORKFLOW_STATE_RUNNING ||
                    activeState !== GRBL_ACTIVE_STATE_IDLE
                }
                tooltip={{
                    content: tr('Run rotary Y-axis alignment'),
                    side: 'left',
                }}
            >
                {tr('Y-Axis Alignment')}
            </Button>
        </div>
    );
};

export default Actions;
