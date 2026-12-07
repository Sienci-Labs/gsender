import {
    getMachineEnvelope,
    type MachineEnvelope,
} from 'app/features/DRO/utils/machineLimits';
import { isZeroOnHome } from 'app/features/DRO/utils/RapidPosition';
import { useTypedSelector } from 'app/hooks/useTypedSelector';
import get from 'lodash/get';
import { useMemo } from 'react';

// The machine's travel in machine coordinates (mm), or null when it can't
// be known: homing is off, or the machine hasn't homed since connecting, so
// machine coordinates don't yet say where it physically is.
export function useMachineEnvelope(): MachineEnvelope | null {
    const settings = useTypedSelector((state) =>
        get(state, 'controller.settings.settings', {}),
    ) as Record<string, string | number | undefined>;
    const controllerType = useTypedSelector((state) => state.controller.type);
    const homingFlag = useTypedSelector((state) => state.controller.homingFlag);
    const hasHomed = useTypedSelector((state) => state.controller.hasHomed);

    return useMemo(() => {
        if (!hasHomed) {
            return null;
        }
        return getMachineEnvelope(
            settings,
            isZeroOnHome(
                controllerType,
                String(settings.$22 ?? '0'),
                homingFlag,
            ),
        );
    }, [settings, controllerType, homingFlag, hasHomed]);
}
