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

import { Switch } from 'app/components/shadcn/Switch';
import { LASER_MODE } from 'app/constants';
import Tooltip from 'app/components/Tooltip';
import { tr } from 'app/i18n';

type Props = {
    mode: string;
    onChange: () => void;
    [key: string]: any;
};

const ModalToggle = ({ mode, onChange, ...props }: Props) => {
    const isToggled = mode === LASER_MODE;

    return (
        <Tooltip content={tr('Enable Spindle or Laser mode')}>
            <div className="flex items-center gap-2 justify-center w-full dark:text-white">
                <span>{tr('Spindle')}</span>
                <Switch
                    checked={isToggled}
                    onChange={onChange}
                    {...props}
                    aria-label={tr('Toggle spindle or laser mode')}
                />
                <span>{tr('Laser')}</span>
            </div>
        </Tooltip>
    );
};

export default ModalToggle;
