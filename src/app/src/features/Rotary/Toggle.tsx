import { Switch } from 'app/components/shadcn/Switch';
import { useWorkspaceState } from 'app/hooks/useWorkspaceState';
import { WORKSPACE_MODE } from 'app/constants';
import { updateWorkspaceMode } from 'app/lib/rotary';
import { useTypedSelector } from 'app/hooks/useTypedSelector';
import Tooltip from 'app/components/Tooltip';
import { usePostHog } from 'posthog-js/react';
import { tr } from 'app/i18n';

const Toggle = () => {
    const { mode } = useWorkspaceState();
    const { type: controllerType } = useTypedSelector(
        (state) => state.controller,
    );
    const connected = useTypedSelector((state) => state.connection.isConnected);
    const posthog = usePostHog();

    const handleToggle = (checked: boolean) => {
        const newMode = checked
            ? WORKSPACE_MODE.ROTARY
            : WORKSPACE_MODE.DEFAULT;

        updateWorkspaceMode(newMode);

        posthog.capture('rotary_mode_toggled', { mode: newMode });
    };

    const tooltipContent =
        controllerType === 'grblHAL'
            ? tr('Enable 4-axis or Rotary mode')
            : tr('Toggle Rotary mode');

    return (
        <div className="flex items-center gap-2 dark:text-white">
            {controllerType === 'grblHAL' && <span>{tr('4-Axis')}</span>}
            <Tooltip content={tooltipContent}>
                <div>
                    <Switch
                        checked={mode === WORKSPACE_MODE.ROTARY}
                        onChange={handleToggle}
                        disabled={!connected}
                        aria-label={tr('Toggle Rotary mode')}
                    />
                </div>
            </Tooltip>
            <span>{tr('Rotary')}</span>
        </div>
    );
};

export default Toggle;
