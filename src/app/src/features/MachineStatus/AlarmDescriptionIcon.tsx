/*
 * Copyright (C) 2021 Sienci Labs Inc.
 *
 * This file is part of gSender.
 *
 * gSender is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, under version 3 of the License.
 *
 * gSender is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with gSender.  If not, see <https://www.gnu.org/licenses/>.
 *
 * Contact for information regarding this program and its license
 * can be sent through gSender@sienci.com or mailed to the main office
 * of Sienci Labs Inc. in Waterloo, Ontario, Canada.
 *
 */

import get from 'lodash/get';
import { FaQuestion } from 'react-icons/fa6';
import { store as reduxStore } from '../../store/redux';
import { GRBLHAL } from 'app/constants';
import { GRBL_ALARMS } from '../../../../server/controllers/Grbl/constants';
import { GRBL_HAL_ALARMS } from '../../../../server/controllers/Grblhal/constants';
import { ALARM_CODE } from './definitions';
import { tr } from 'app/i18n';
import pubsub from 'pubsub-js';

const getCodeDescription = (code: number | 'Homing' = 1): string => {
    const controllerType: string = get(
        reduxStore.getState(),
        'controller.type',
    );
    let alarm;
    if (controllerType === GRBLHAL) {
        const alarms = get(reduxStore.getState(), 'controller.settings.alarms');
        alarm = alarms?.[code as number]; // code will not be "homing" if grblhal
        if (!alarm) {
            alarm = GRBL_HAL_ALARMS.find((alarm) => alarm.code === code);
        }
    } else {
        alarm = GRBL_ALARMS.find((alarm) => alarm.code === code);
    }
    if (alarm) {
        return tr(alarm.description);
    }
    return tr('No matching description found');
};

const AlarmDescriptionIcon = ({ code = 1 }: { code: ALARM_CODE }) => {
    const sendAlarmDescription = () => {
        pubsub.publish('helper:info', {
            title: tr('Alarm Code') + ' ' + code,
            description: getCodeDescription(code),
        });
    };

    return (
        <div className="bg-white opacity-90 rounded-full w-8 h-8 my-0 mx-4 flex items-center justify-center shadow-[rgba(0,0,0,0.35)_0px_5px_15px] [pointer-events:_all]">
            <FaQuestion
                className="text-xl text-gray-600 cursor-pointer"
                onClick={sendAlarmDescription}
            />
        </div>
    );
};

export default AlarmDescriptionIcon;
