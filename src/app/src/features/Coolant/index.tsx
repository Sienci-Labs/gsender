import { connect } from 'react-redux';
import get from 'lodash/get';
import { FaShower } from 'react-icons/fa6';
import { FaWater } from 'react-icons/fa';
import { FaBan } from 'react-icons/fa6';

import {
    startMist,
    startFlood,
    stopCoolant,
} from 'app/features/Coolant/utils/actions';
import {
    GRBL,
    GRBL_ACTIVE_STATE_IDLE,
    GRBLHAL,
    WORKFLOW_STATE_RUNNING,
} from 'app/constants';
import { ActiveStateButton } from 'app/components/ActiveStateButton';
import ensureArray from 'ensure-array';
import includes from 'lodash/includes';
import { useCallback } from 'react';
import { useTypedSelector } from 'app/hooks/useTypedSelector';
import { usePostHog } from 'posthog-js/react';
import { useTranslation } from 'app/i18n/useTranslation';

import { tr } from 'app/i18n';
export interface CoolantProps {
    mistActive: boolean;
    floodActive: boolean;
}

export function Coolant({ mistActive, floodActive }: CoolantProps) {
    const { t } = useTranslation();
    const { workflow, isConnected, controllerState, controllerType } =
        useTypedSelector((state) => ({
            workflow: state.controller.workflow,
            isConnected: state.connection.isConnected ?? false,
            controllerState: state.controller.state ?? {},
            controllerType: state.controller.type ?? 'grbl',
        }));

    const posthog = usePostHog();

    const canClick = useCallback((): boolean => {
        if (!isConnected) return false;
        if (workflow.state === WORKFLOW_STATE_RUNNING) return false;
        if (![GRBL, GRBLHAL].includes(controllerType)) return false;

        const activeState = controllerState?.status?.activeState;
        return activeState === GRBL_ACTIVE_STATE_IDLE;
    }, [
        isConnected,
        workflow.state,
        controllerType,
        controllerState?.status?.activeState,
    ]);

    return (
        <div className="flex flex-col justify-around items-center h-full">
            <div className="flex flex-row justify-center w-full gap-2">
                <ActiveStateButton
                    text={t('Mist')}
                    icon={<FaShower />}
                    onClick={() => {
                        startMist();
                        posthog.capture('coolant_mist_started');
                    }}
                    className="h-16"
                    size="md"
                    active={isConnected && mistActive}
                    disabled={!canClick()}
                    tooltip={{ content: t('Turn on mist coolant') }}
                />
                <ActiveStateButton
                    text={t('Flood')}
                    icon={<FaWater />}
                    onClick={() => {
                        startFlood();
                        posthog.capture('coolant_flood_started');
                    }}
                    className="h-16"
                    size="md"
                    active={isConnected && floodActive}
                    disabled={!canClick()}
                    tooltip={{ content: tr('Turn on flood coolant') }}
                />
                <ActiveStateButton
                    text={t('Off')}
                    icon={<FaBan />}
                    onClick={() => {
                        stopCoolant();
                        posthog.capture('coolant_off');
                    }}
                    className="h-16"
                    size="md"
                    disabled={!canClick()}
                    tooltip={{ content: tr('Turn off coolant') }}
                />
            </div>
        </div>
    );
}

export default connect((state) => {
    const coolantModal: string = get(state, 'controller.modal.coolant', 'M9');
    const coolantArray = ensureArray(coolantModal);

    const mistActive = includes(coolantArray, 'M7');
    const floodActive = includes(coolantArray, 'M8');
    return {
        mistActive,
        floodActive,
    };
})(Coolant);
