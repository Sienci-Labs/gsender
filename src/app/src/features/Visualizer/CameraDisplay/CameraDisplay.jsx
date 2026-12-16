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

import React, { PureComponent } from 'react';
import PropTypes from 'prop-types';
import i18n from 'app/lib/i18n';
import posthog from 'posthog-js';

import styles from './index.module.styl';
import { tr } from 'app/i18n';

/**
 * CameraDisplay component used to allow changing of camera angles
 * @param {Function} props.camera => Function to change camera angle
 */

class CameraDisplay extends PureComponent {
    static propTypes = {
        camera: PropTypes.object,
        cameraPosition: PropTypes.string,
    };

    render = () => {
        let { camera, cameraPosition } = this.props;

        const handleChangeCameraView = (view) => {
            const cameraView = {
                Top: () => camera.toTopView(),
                Left: () => camera.toLeftSideView(),
                Front: () => camera.toFrontView(),
                '3D': () => camera.to3DView(),
                Right: () => camera.toRightSideView(),
            };
            cameraView[view]();
            posthog?.capture('camera_view_changed', { view });
        };

        return (
            <div className="rounded bg-opacity-50 bg-gray-600 w-24 absolute bottom-5 portrait:right-5 portrait:left-auto left-5">
                <h3 className={styles.viewTitle}>{cameraPosition}</h3>
                <div className={styles.buttonContainer}>
                    <button
                        title={i18n._('Top')}
                        aria-label={tr('Top view')}
                        type="button"
                        tabIndex={0}
                        className={
                            cameraPosition === 'Top'
                                ? `${styles.faceTopActive}`
                                : `${styles.faceTop}`
                        }
                        onClick={(event) => {
                            handleChangeCameraView('Top');
                        }}
                    />
                    <button
                        title={i18n._('Left')}
                        aria-label={tr('Left view')}
                        type="button"
                        tabIndex={0}
                        className={
                            cameraPosition === 'Left'
                                ? `${styles.faceLeftActive}`
                                : `${styles.faceLeft}`
                        }
                        onClick={(event) => {
                            handleChangeCameraView('Left');
                        }}
                    />
                    <button
                        title={i18n._('Front')}
                        aria-label={tr('Front view')}
                        type="button"
                        tabIndex={0}
                        className={
                            cameraPosition === 'Front'
                                ? `${styles.faceFrontActive}`
                                : `${styles.faceFront}`
                        }
                        onClick={(event) => {
                            handleChangeCameraView('Front');
                        }}
                    />
                    <button
                        title={i18n._('3D')}
                        aria-label={tr('3D view')}
                        type="button"
                        tabIndex={0}
                        className={
                            cameraPosition === '3D'
                                ? `${styles.faceIsoActive}`
                                : `${styles.faceIso}`
                        }
                        onClick={(event) => {
                            handleChangeCameraView('3D');
                        }}
                    />
                    <button
                        type="button"
                        tabIndex={0}
                        className={styles.cornerC1}
                        aria-hidden="true"
                    />
                    <button
                        type="button"
                        tabIndex={0}
                        className={styles.cornerC2}
                        aria-hidden="true"
                    />
                    <button
                        title={i18n._('Right')}
                        aria-label={tr('Right view')}
                        type="button"
                        tabIndex={0}
                        className={
                            cameraPosition === 'Right'
                                ? `${styles.cornerC2Active}`
                                : `${styles.cornerC2}`
                        }
                        onClick={(event) => {
                            handleChangeCameraView('Right');
                        }}
                    />

                    <button
                        type="button"
                        tabIndex={0}
                        className={styles.cornerC3}
                        aria-hidden="true"
                    />
                </div>
            </div>
        );
    };
}
export default CameraDisplay;
