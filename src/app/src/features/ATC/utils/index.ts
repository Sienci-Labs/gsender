import { ATCUnavailablePayload } from '../definitions';

import { tr } from 'app/i18n';
export const getATCUnavailablePayload = ({
    isConnected,
    isATCAvailable,
    isHomed,
}: {
    isConnected: boolean;
    isATCAvailable: boolean;
    isHomed: boolean;
}): ATCUnavailablePayload => {
    if (!isConnected) {
        return {
            reason: 'machine_not_connected',
            title: tr('Machine Not Connected'),
            message:
                tr('You must be connected to a device with ATC support to use this feature.'),
        };
    }
    if (!isATCAvailable) {
        return {
            reason: 'firmware_not_compiled',
            title: tr('No ATC Flag'),
            message: tr('Firmware did not report ATC=1 on startup.'),
            additionalInfo:
                tr('Ensure the SD card is installed and mounted correctly, a TC.macro file exists, and the firmware has ATC support compiled in.'),
        };
    }
    /*if (!isHomed) {
        return {
            reason: 'machine_not_homed',
            title: tr('Machine Not Homed'),
            message: tr('You must home the machine before using ATC.'),
        };
    }*/

    return null;
};
