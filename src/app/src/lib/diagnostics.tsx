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

import React, { useState } from 'react';
import { PiFileZipFill } from 'react-icons/pi';
import isEmpty from 'lodash/isEmpty';
import get from 'lodash/get';
import { resolveGrblCoreDefaults } from 'app/features/Config/utils/grblCoreMigration.ts';
import partition from 'lodash/partition';
import uniqueId from 'lodash/uniqueId';
import isEqual from 'lodash/isEqual';
import {
    pdf,
    Page,
    View,
    Text,
    Link,
    Document,
    StyleSheet,
    Font,
} from '@react-pdf/renderer';
import saveAs from 'file-saver';
import JSZip from 'jszip';

import { Button } from 'app/components/Button';
import { toast } from 'app/lib/toaster';
import { AlarmsErrors } from 'app/definitions/alarms_errors';
import { EEPROMSettings, MachineProfile } from 'app/definitions/firmware';
import { SettingsMenu } from 'app/features/Config/assets/SettingsMenu.ts';
import machineProfiles from 'app/features/Config/assets/MachineDefaults/defaultMachineProfiles.ts';
import { SPINDLE_LASER_T } from 'app/features/Spindle/definitions';
import {
    buildConfigSettingsReport,
    type ConfigReportSection,
    type DiagnosticEventRecord,
} from 'app/lib/configSettingsReport';
import {
    ConnectionState,
    ControllerState,
    FileInfoState,
} from 'app/store/definitions';

import store from '../store';
import { store as reduxStore } from '../store/redux';
import pkg from '../../package.json';
import api from '../api';
import { LASER_MODE } from '../constants';
import defaultStoreState from '../store/defaultState';
import { homingString } from '../lib/eeprom';
import { tr, trf } from 'app/i18n';

Font.registerHyphenationCallback((word) => [word]);

const styles = StyleSheet.create({
    // Page layout
    body: {
        paddingTop: 40,
        paddingBottom: 60,
        paddingHorizontal: 40,
        backgroundColor: '#ffffff',
        fontFamily: 'Helvetica',
    },

    // Header styles
    title: {
        fontSize: 28,
        textAlign: 'center',
        fontFamily: 'Helvetica-Bold',
        color: '#1a1a1a',
        marginBottom: 8,
    },
    author: {
        fontSize: 14,
        textAlign: 'center',
        marginBottom: 40,
        fontFamily: 'Helvetica',
        color: '#666666',
    },

    // Section styles
    section: {
        marginBottom: 20,
        padding: 16,
        backgroundColor: '#f8f9fa',
        border: '1px solid #e9ecef',
    },
    subtitle: {
        fontSize: 16,
        fontFamily: 'Helvetica-Bold',
        color: '#2c3e50',
        marginBottom: 12,
        borderBottom: '1px solid #3498db',
    },

    // Text styles
    text: {
        fontSize: 11,
        fontFamily: 'Helvetica',
        color: '#2c3e50',
        lineHeight: 1.4,
        marginBottom: 4,
    },
    textBold: {
        fontSize: 11,
        fontFamily: 'Helvetica-Bold',
        color: '#1a1a1a',
        lineHeight: 1.4,
        marginBottom: 4,
    },
    textItalic: {
        fontSize: 11,
        fontFamily: 'Helvetica-Oblique',
        color: '#666666',
        lineHeight: 1.4,
        marginBottom: 4,
    },
    textSmall: {
        fontSize: 9,
        fontFamily: 'Helvetica',
        color: '#666666',
        lineHeight: 1.3,
    },

    // Container styles
    container: {
        marginBottom: 12,
    },

    // Grid layout for information sections
    grid: {
        flexDirection: 'row',
        marginBottom: 16,
    },
    gridVertical: {
        flexDirection: 'column',
        marginBottom: 16,
    },
    gridVerticalItem: {
        flex: 1,
        marginBottom: 12,
        padding: 12,
        backgroundColor: '#ffffff',
        border: '1px solid #e9ecef',
    },
    gridItem: {
        flex: 1,
        marginRight: 12,
        padding: 12,
        backgroundColor: '#ffffff',
        border: '1px solid #e9ecef',
    },
    gridItemLast: {
        flex: 1,
        padding: 12,
        backgroundColor: '#ffffff',
        border: '1px solid #e9ecef',
    },

    // Table styles - modern and clean
    table: {
        width: '100%',
        marginBottom: 16,
        backgroundColor: '#ffffff',
        border: '1px solid #e9ecef',
    },
    tableHeader: {
        backgroundColor: '#3498db',
        flexDirection: 'row',
    },
    tableRow: {
        flexDirection: 'row',
        borderBottom: '1px solid #e9ecef',
    },
    tableRowEven: {
        flexDirection: 'row',
        backgroundColor: '#f8f9fa',
        borderBottom: '1px solid #e9ecef',
    },
    tableCol: {
        flex: 1,
        padding: 8,
        borderRight: '1px solid #e9ecef',
    },
    tableColLast: {
        flex: 1,
        padding: 8,
    },
    tableCell: {
        fontSize: 10,
        fontFamily: 'Helvetica',
        color: '#2c3e50',
        lineHeight: 1.3,
    },
    tableCellHeader: {
        fontSize: 10,
        fontFamily: 'Helvetica-Bold',
        color: '#ffffff',
        lineHeight: 1.3,
    },

    // Highlighting styles for non-default EEPROM values
    highlightedRow: {
        backgroundColor: '#fff3cd',
        borderLeft: '4px solid #ffc107',
    },
    highlightedCol: {
        backgroundColor: '#fff3cd',
    },
    highlightedText: {
        fontFamily: 'Helvetica-Bold',
        color: '#856404',
    },

    // Status indicators
    statusEnabled: {
        color: '#27ae60',
        fontFamily: 'Helvetica-Bold',
    },
    statusDisabled: {
        color: '#e74c3c',
        fontFamily: 'Helvetica-Bold',
    },
    statusWarning: {
        color: '#f39c12',
        fontFamily: 'Helvetica-Bold',
    },

    // Code/terminal styles
    codeBlock: {
        backgroundColor: '#2c3e50',
        color: '#ecf0f1',
        padding: 8,
        fontFamily: 'Courier',
        fontSize: 9,
        lineHeight: 1.3,
        marginBottom: 12,
    },
    codeBlockText: {
        fontSize: 9,
        fontFamily: 'Courier',
        color: '#ecf0f1',
        lineHeight: 1.3,
    },

    // Alert styles
    alert: {
        padding: 8,
        marginBottom: 8,
        border: '1px solid #e9ecef',
    },
    alertError: {
        backgroundColor: '#f8d7da',
        borderColor: '#f5c6cb',
        color: '#721c24',
    },
    alertWarning: {
        backgroundColor: '#fff3cd',
        borderColor: '#ffeaa7',
        color: '#856404',
    },
    alertInfo: {
        backgroundColor: '#d1ecf1',
        borderColor: '#bee5eb',
        color: '#0c5460',
    },
    // Navigation styles
    navBar: {
        backgroundColor: '#f8f9fa',
        border: '1px solid #e9ecef',
        borderRadius: 8,
        padding: 16,
        marginBottom: 24,
    },
    navTitle: {
        fontSize: 12,
        fontFamily: 'Helvetica-Bold',
        color: '#2c3e50',
        marginBottom: 8,
    },
    navLinks: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
    },
    navLink: {
        fontSize: 10,
        fontFamily: 'Helvetica',
        color: '#3498db',
        textDecoration: 'underline',
        marginRight: 12,
        marginBottom: 4,
    },
    addBottomMargin: {
        marginBottom: 12,
    },

    configIntro: {
        fontSize: 10,
        fontFamily: 'Helvetica',
        color: '#666666',
        marginBottom: 12,
        lineHeight: 1.4,
    },
    configSection: {
        marginBottom: 14,
    },
    configTitle: {
        fontSize: 16,
        fontFamily: 'Helvetica-Bold',
        color: '#1a1a1a',
        marginBottom: 8,
        marginTop: 4,
    },
    configCard: {
        backgroundColor: '#f3f4f6',
        borderRadius: 8,
        padding: 8,
    },
    configSubsection: {
        backgroundColor: '#ffffff',
        border: '1px solid #d1d5db',
        borderRadius: 4,
        marginBottom: 8,
    },
    configLegend: {
        fontSize: 11,
        fontFamily: 'Helvetica-Bold',
        color: '#3b82f6',
        paddingTop: 8,
        paddingHorizontal: 8,
        paddingBottom: 2,
    },
    configRow: {
        borderBottom: '1px solid #e5e7eb',
        paddingVertical: 6,
        paddingHorizontal: 8,
    },
    configRowMain: {
        flexDirection: 'row',
    },
    configFlags: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        marginTop: 6,
        paddingTop: 4,
        borderTop: '1px dashed #e5e7eb',
    },
    configFlag: {
        width: '33.33%',
        fontSize: 8,
        lineHeight: 1.35,
        paddingVertical: 1,
        paddingRight: 6,
    },
    configFlagOn: {
        fontFamily: 'Helvetica-Bold',
        color: '#15803d',
    },
    configFlagOff: {
        fontFamily: 'Helvetica',
        color: '#6b7280',
    },
    configRowChanged: {
        backgroundColor: '#fef9c3',
    },
    configLabel: {
        flex: 2.4,
        fontSize: 9,
        fontFamily: 'Helvetica-Bold',
        color: '#374151',
        paddingRight: 8,
    },
    configDescription: {
        flex: 4.2,
        fontSize: 8,
        fontFamily: 'Helvetica',
        color: '#6b7280',
        paddingRight: 8,
        lineHeight: 1.35,
    },
    configValue: {
        flex: 2.2,
        fontSize: 9,
        fontFamily: 'Helvetica-Bold',
        color: '#111827',
        lineHeight: 1.35,
    },
});

const getEEPROMValues = (): EEPROMSettings => {
    const eeprom: EEPROMSettings = get(
        reduxStore.getState(),
        'controller.settings.settings',
        {},
    );
    return eeprom;
};

const getMachineProfile = (): MachineProfile => {
    const machineProfile: MachineProfile = store.get(
        'workspace.machineProfile',
    );
    return machineProfile;
};

// Config compares against the bundled profile for this ID rather than the copy saved in the store
const getDefaultsMachineProfile = (
    machineProfile: MachineProfile,
): MachineProfile => {
    const latest = machineProfiles.find(
        (profile) => profile.id === machineProfile?.id,
    ) as MachineProfile | undefined;
    return latest || machineProfile;
};

const getGSenderVersion = (): string => {
    const version = `${pkg.version}`;
    return version;
};

const getGRBLInformation = (): ControllerState => {
    const grblInfo: ControllerState = get(reduxStore.getState(), 'controller');
    return grblInfo;
};

const getOS = (): string => {
    // let os = "unknown";
    const navApp = navigator.userAgent;
    const os = navApp.substring(navApp.indexOf('(') + 1, navApp.indexOf(')'));

    return os;
};

const getGCodeFile = (): string => {
    const gcode: string = get(reduxStore.getState(), 'file.content', '');
    return gcode;
};

const getGCodeFileName = () => {
    return get(reduxStore.getState(), 'file.name', 'diagnosticGcode.gcode');
};

const getMode = (): boolean => {
    const mode: SPINDLE_LASER_T = store.get('widgets.spindle.mode');
    return mode === LASER_MODE;
};

const getConnection = (): ConnectionState => {
    const connection: ConnectionState = get(
        reduxStore.getState(),
        'connection',
    );
    return connection;
};

const getFileInfo = (): FileInfoState => {
    const fileInfo: FileInfoState = get(reduxStore.getState(), 'file');
    return fileInfo;
};

const getEvents = async () => {
    const res = await api.events.fetch();
    const events = res.data.records;
    return events;
};

const getTerminalHistory = (): string[] => {
    const terminalHistory: string[] = get(
        reduxStore.getState(),
        'console.history',
        [],
    );
    return terminalHistory;
};

const unwrapObject = (obj: object, iteration: number): string => {
    let tabs = '';
    for (let i = 0; i < iteration; i++) {
        tabs += '    '; // non break spaces to indent
    }
    if (isEmpty(obj)) {
        return tabs + 'NULL\n';
    }
    // .join('') is used to solve an issue where unwanted commas appeared: https://stackoverflow.com/a/45812277
    return Object.keys(obj)
        .map((key, _i) =>
            typeof obj[key as keyof typeof obj] === 'object'
                ? tabs +
                  key +
                  ': \n' +
                  unwrapObject(obj[key as keyof typeof obj], iteration + 1)
                : tabs + key + ': ' + obj[key as keyof typeof obj] + '\n',
        )
        .join('');
};

const isEEPROMValueDifferent = (
    key: string,
    currentValue: any,
    machineProfile: MachineProfile,
    controllerType: string,
): boolean => {
    const firmwareSemver = get(
        reduxStore.getState(),
        'controller.settings.version.semver',
        undefined,
    );
    const boardId = get(
        reduxStore.getState(),
        'controller.settings.info.BOARD',
        undefined,
    );
    const profileDefaults =
        controllerType === 'Grbl'
            ? machineProfile.eepromSettings
            : resolveGrblCoreDefaults({
                  firmwareSemver,
                  baseDefaults: machineProfile.grblHALeepromSettings || {},
                  boardId,
              }).defaults;

    if (!profileDefaults) {
        return false;
    }

    const defaultValue = get(profileDefaults, key, '-');

    if (defaultValue === '-') {
        return false; // Don't highlight if we don't know the default
    }

    // Compare values, handling numeric comparison for precision
    return !isEqual(
        Number(currentValue).toFixed(3),
        Number(defaultValue).toFixed(3),
    );
};

const createTableRows = (
    array: object,
    machineProfile: MachineProfile,
    controllerType: string,
): React.JSX.Element[] => {
    return Object.keys(array).map((key, index) => {
        const currentValue = array[key as keyof typeof array];
        const isDifferent = isEEPROMValueDifferent(
            key,
            currentValue,
            machineProfile,
            controllerType,
        );

        const firmwareSemver = get(
            reduxStore.getState(),
            'controller.settings.version.semver',
            undefined,
        );
        const boardId = get(
            reduxStore.getState(),
            'controller.settings.info.BOARD',
            undefined,
        );
        const profileDefaults =
            controllerType === 'Grbl'
                ? machineProfile.eepromSettings
                : resolveGrblCoreDefaults({
                      firmwareSemver,
                      baseDefaults: machineProfile.grblHALeepromSettings || {},
                      boardId,
                  }).defaults;
        const defaultValue = get(profileDefaults, key, '-');

        const rowStyle =
            index % 2 === 0 ? styles.tableRow : styles.tableRowEven;

        return (
            <View
                style={[rowStyle, isDifferent && styles.highlightedRow]}
                key={uniqueId()}
                wrap={false}
            >
                <View
                    style={[
                        styles.tableCol,
                        isDifferent && styles.highlightedCol,
                    ]}
                >
                    <Text
                        style={[
                            styles.tableCell,
                            isDifferent && styles.highlightedText,
                        ]}
                    >
                        {key}
                    </Text>
                </View>
                <View
                    style={[
                        styles.tableCol,
                        isDifferent && styles.highlightedCol,
                    ]}
                >
                    <Text
                        style={[
                            styles.tableCell,
                            isDifferent && styles.highlightedText,
                        ]}
                    >
                        {currentValue}
                    </Text>
                </View>
                <View
                    style={[
                        styles.tableColLast,
                        isDifferent && styles.highlightedCol,
                    ]}
                >
                    <Text
                        style={[
                            styles.tableCell,
                            isDifferent && styles.highlightedText,
                        ]}
                    >
                        {defaultValue}
                    </Text>
                </View>
            </View>
        );
    });
};

async function exportSenderSettings() {
    const settings = store.get();
    settings.commandKeys = Object.fromEntries(
        Object.entries(settings.commandKeys).filter(
            ([, shortcut]) => (shortcut as any).category !== 'Macros',
        ),
    );

    delete settings.session;
    const res = await api.events.fetch();
    const events = res.data.records;
    const settingsJSON = JSON.stringify({ settings, events }, null, 3);
    return new Blob([settingsJSON], { type: 'application/json' });
}

function ConfigSettingsPages({
    report,
    connected,
}: {
    report: ConfigReportSection[];
    connected: boolean;
}) {
    return (
        <View style={styles.section} break>
            <Text id="config" style={styles.subtitle}>
                {tr('Config')}
            </Text>
            <Text style={styles.configIntro}>
                {tr(
                    'These settings follow the Config page: same sections, groups, and labels. Yellow rows differ from the app default or the machine profile default.',
                )}
                {connected
                    ? ''
                    : tr(
                          'Firmware settings stay hidden until a machine is connected, the same way they do in Config.',
                      )}
            </Text>
            {report.map((section) => (
                <View key={section.id} style={styles.configSection}>
                    <Text id={section.id} style={styles.configTitle}>
                        {tr(section.label)}
                    </Text>
                    <View style={styles.configCard}>
                        {section.subsections.map((subsection, index) => (
                            <View
                                key={`${section.id}-${index}`}
                                style={styles.configSubsection}
                            >
                                {subsection.label ? (
                                    <Text style={styles.configLegend}>
                                        {tr(subsection.label)}
                                    </Text>
                                ) : null}
                                {subsection.rows.map((row, rowIndex) => (
                                    <View
                                        key={`${section.id}-${index}-${rowIndex}`}
                                        style={[
                                            styles.configRow,
                                            row.changed &&
                                                styles.configRowChanged,
                                        ]}
                                        wrap={false}
                                    >
                                        <View style={styles.configRowMain}>
                                            <Text style={styles.configLabel}>
                                                {tr(row.label)}
                                            </Text>
                                            <Text
                                                style={styles.configDescription}
                                            >
                                                {tr(row.description)}
                                            </Text>
                                            <Text style={styles.configValue}>
                                                {row.flags
                                                    ? row.rawValue
                                                    : row.value}
                                            </Text>
                                        </View>
                                        {row.flags ? (
                                            <View style={styles.configFlags}>
                                                {row.flags.map((flag) => (
                                                    <Text
                                                        key={flag.label}
                                                        style={[
                                                            styles.configFlag,
                                                            flag.on
                                                                ? styles.configFlagOn
                                                                : styles.configFlagOff,
                                                        ]}
                                                    >
                                                        {`${tr(flag.label)}: ${tr(flag.on ? 'On' : 'Off')}`}
                                                    </Text>
                                                ))}
                                            </View>
                                        ) : null}
                                    </View>
                                ))}
                            </View>
                        ))}
                    </View>
                </View>
            ))}
        </View>
    );
}

function generateSupportFile() {
    const [isGenerating, setIsGenerating] = useState(false);
    const [progress, setProgress] = useState('');

    let diagnosticEvents: Record<string, DiagnosticEventRecord> = {};
    let alarms: Array<AlarmsErrors> = [];
    let errors: Array<AlarmsErrors> = [];

    const SupportFile = () => {
        const eeprom = getEEPROMValues();
        const machineProfile = getMachineProfile();
        const defaultsMachineProfile =
            getDefaultsMachineProfile(machineProfile);
        const version = getGSenderVersion();
        const grblInfo = getGRBLInformation();
        const os = getOS();
        const terminalHistory = getTerminalHistory();
        const gcode = getGCodeFile();
        const mode = getMode();
        const connection = getConnection();
        const fileInfo = getFileInfo();
        const isConnected = connection.isConnected;
        const firmwareVersion = (() => {
            const disconnectedValue = 'disconnected';
            const reportedFirmwareVersion: unknown = get(
                grblInfo,
                'settings.version',
            );

            if (!isConnected) {
                return disconnectedValue;
            }

            if (typeof reportedFirmwareVersion === 'string') {
                const sanitizedVersion = reportedFirmwareVersion.trim();
                return sanitizedVersion || disconnectedValue;
            }

            if (
                reportedFirmwareVersion &&
                typeof reportedFirmwareVersion === 'object'
            ) {
                const semver = get(reportedFirmwareVersion, 'semver');

                if (typeof semver === 'string' || typeof semver === 'number') {
                    const sanitizedSemver = String(semver).trim();
                    return sanitizedSemver || disconnectedValue;
                }
            }

            return disconnectedValue;
        })();

        const configReport = buildConfigSettingsReport(SettingsMenu, {
            getStoreValue: (key, defaultValue) => store.get(key, defaultValue),
            getDefaultValue: (key) => get(defaultStoreState, key, null),
            eeprom,
            descriptions: get(grblInfo, 'settings.descriptions', {}),
            connected: isConnected,
            controllerType: grblInfo.type,
            firmwareSemver: get(grblInfo, 'settings.version.semver'),
            boardId: get(grblInfo, 'settings.info.BOARD'),
            machineProfile: defaultsMachineProfile,
            events: diagnosticEvents,
            axes: get(grblInfo, 'state.axes.axes', ['X', 'Y', 'Z']),
        });
        const connectedPort = connection.ports.find(
            (port) => port.port === connection.port,
        );

        return (
            <Document>
                <Page style={styles.body}>
                    <Text style={styles.title}>{tr('Diagnostics Report')}</Text>
                    <Text style={styles.author}>
                        gSender v{version} {tr('• Generated on')}{' '}
                        {new Date().toLocaleDateString()}
                    </Text>

                    <View style={styles.navBar}>
                        <Text style={styles.navTitle}>{tr('Quick Navigation')}</Text>
                        <View style={styles.navLinks}>
                            <Link src="#environment" style={styles.navLink}>
                                {tr('Environment & Machine Profile')}
                            </Link>
                            <Link src="#connection" style={styles.navLink}>
                                {tr('Connection & Controller Status')}
                            </Link>
                            <Link src="#config" style={styles.navLink}>
                                {tr('Config')}
                            </Link>
                            {configReport.map((section) => (
                                <Link
                                    key={section.id}
                                    src={`#${section.id}`}
                                    style={styles.navLink}
                                >
                                    {tr(section.label)}
                                </Link>
                            ))}
                            <Link src="#firmware" style={styles.navLink}>
                                {tr('Firmware Settings')}
                            </Link>
                            <Link src="#alerts" style={styles.navLink}>
                                {tr('Errors and Alarms')}
                            </Link>
                            <Link src="#terminal" style={styles.navLink}>
                                {tr('Terminal History')}
                            </Link>
                            <Link src="#gcode" style={styles.navLink}>
                                {tr('G-Code File Status')}
                            </Link>
                        </View>
                    </View>

                    <View style={styles.grid}>
                        <View style={styles.gridItem}>
                            <Text id="environment" style={styles.subtitle}>
                                {tr('Environment')}
                            </Text>
                            <Text style={styles.textBold}>
                                {tr('Operating System:')}
                            </Text>
                            <Text style={styles.text}>{os}</Text>

                            <Text style={styles.textBold}>{tr('Homing:')}</Text>
                            <Text
                                style={[
                                    styles.text,
                                    Number(eeprom.$22) % 2 === 1
                                        ? styles.statusEnabled
                                        : styles.statusDisabled,
                                ]}
                            >
                                {isConnected
                                    ? Number(eeprom.$22) % 2 === 1
                                        ? 'Enabled'
                                        : 'Disabled'
                                    : 'Not Connected'}
                            </Text>

                            <Text style={styles.textBold}>{tr('Soft Limits:')}</Text>
                            <Text
                                style={[
                                    styles.text,
                                    eeprom.$20 === '1'
                                        ? styles.statusEnabled
                                        : styles.statusDisabled,
                                ]}
                            >
                                {isConnected
                                    ? eeprom.$20 === '1'
                                        ? 'Enabled'
                                        : 'Disabled'
                                    : 'Not Connected'}
                            </Text>

                            <Text style={styles.textBold}>{tr('Home Location:')}</Text>
                            <Text
                                style={[
                                    styles.text,
                                    !isConnected && styles.statusDisabled,
                                ]}
                            >
                                {isConnected
                                    ? homingString(eeprom.$23 as string)
                                    : 'Not Connected'}
                            </Text>

                            <Text style={styles.textBold}>{tr('Report Inches:')}</Text>
                            <Text
                                style={[
                                    styles.text,
                                    eeprom.$13 === '1'
                                        ? styles.statusEnabled
                                        : styles.statusDisabled,
                                ]}
                            >
                                {isConnected
                                    ? eeprom.$13 === '1'
                                        ? 'Enabled'
                                        : 'Disabled'
                                    : 'Not Connected'}
                            </Text>

                            <Text style={styles.textBold}>{tr('Stepper Motors:')}</Text>
                            <Text
                                style={[
                                    styles.text,
                                    isConnected
                                        ? eeprom.$1 === '255'
                                            ? styles.statusWarning
                                            : styles.statusEnabled
                                        : styles.statusDisabled,
                                ]}
                            >
                                {isConnected
                                    ? eeprom.$1 === '255'
                                        ? 'Locked'
                                        : 'Unlocked'
                                    : 'Not Connected'}
                            </Text>
                        </View>

                        <View style={styles.gridItemLast}>
                            <Text id="machine-profile" style={styles.subtitle}>
                                {tr('Machine Profile')}
                            </Text>
                            {machineProfile ? (
                                <>
                                    <Text style={styles.textBold}>{tr('ID:')}</Text>
                                    <Text style={styles.text}>
                                        {machineProfile.id}
                                    </Text>

                                    <Text style={styles.textBold}>
                                        {tr('Company:')}
                                    </Text>
                                    <Text style={styles.text}>
                                        {machineProfile.company}
                                    </Text>

                                    <Text style={styles.textBold}>{tr('Name:')}</Text>
                                    <Text style={styles.text}>
                                        {machineProfile.name}
                                    </Text>

                                    <Text style={styles.textBold}>{tr('Type:')}</Text>
                                    <Text style={styles.text}>
                                        {machineProfile.type}
                                    </Text>

                                    <Text style={styles.textBold}>
                                        {tr('Version:')}
                                    </Text>
                                    <Text style={styles.text}>
                                        {machineProfile.version}
                                    </Text>

                                    <Text style={styles.textBold}>
                                        {tr('Work Area:')}
                                    </Text>
                                    <Text style={styles.textSmall}>
                                        X:{' '}
                                        {get(
                                            machineProfile,
                                            'limits.xmax',
                                            '0',
                                        )}
                                        mm{'\n'}
                                        Y:{' '}
                                        {get(
                                            machineProfile,
                                            'limits.ymax',
                                            '0',
                                        )}
                                        mm{'\n'}
                                        Z:{' '}
                                        {get(
                                            machineProfile,
                                            'limits.zmax',
                                            '0',
                                        )}
                                        mm
                                    </Text>

                                    <Text style={styles.textBold}>
                                        {tr('Spindle/Laser:')}
                                    </Text>
                                    <Text
                                        style={[
                                            styles.text,
                                            store.get(
                                                'workspace.spindleFunctions',
                                                false,
                                            )
                                                ? styles.statusEnabled
                                                : styles.statusDisabled,
                                        ]}
                                    >
                                        {store.get(
                                            'workspace.spindleFunctions',
                                            false,
                                        )
                                            ? 'Available'
                                            : 'Not Available'}
                                    </Text>

                                    <Text style={styles.textBold}>
                                        {tr('Laser Mode:')}
                                    </Text>
                                    <Text
                                        style={[
                                            styles.text,
                                            mode
                                                ? styles.statusEnabled
                                                : styles.statusDisabled,
                                        ]}
                                    >
                                        {mode ? 'Enabled' : 'Disabled'}
                                    </Text>
                                </>
                            ) : (
                                <Text style={styles.text}>
                                    {tr('No machine profile loaded')}
                                </Text>
                            )}
                        </View>
                    </View>

                    <View style={styles.grid}>
                        <View style={styles.gridItem}>
                            <Text id="connection" style={styles.subtitle}>
                                {tr('Connection')}
                            </Text>
                            {connection ? (
                                <>
                                    <Text style={styles.textBold}>
                                        {tr('Connected Port:')}
                                    </Text>
                                    <Text style={styles.text}>
                                        {connection.port || 'Not connected'}
                                    </Text>

                                    <Text style={styles.textBold}>
                                        {tr('Baudrate:')}
                                    </Text>
                                    <Text style={styles.text}>
                                        {connection.baudrate || 'N/A'}
                                    </Text>

                                    {connection.port && (
                                        <>
                                            <Text style={styles.textBold}>
                                                {tr('Manufacturer:')}
                                            </Text>
                                            <Text style={styles.text}>
                                                {connectedPort?.manufacturer ||
                                                    'Unknown'}
                                            </Text>

                                            <Text style={styles.textBold}>
                                                {tr('In Use:')}
                                            </Text>
                                            <Text
                                                style={[
                                                    styles.text,
                                                    connectedPort?.inuse
                                                        ? styles.statusWarning
                                                        : styles.statusEnabled,
                                                ]}
                                            >
                                                {connectedPort?.inuse
                                                    ? 'Yes'
                                                    : 'No'}
                                            </Text>
                                        </>
                                    )}

                                    <Text style={styles.textBold}>
                                        {tr('Available Ports:')}
                                    </Text>
                                    <Text style={styles.text}>
                                        {connection.ports.length > 0
                                            ? connection.ports
                                                  .map(
                                                      (port, index) =>
                                                          `${port.port}${index < connection.ports.length - 1 ? ', ' : ''}`,
                                                  )
                                                  .join('')
                                            : 'None detected'}
                                    </Text>

                                    {connection.unrecognizedPorts &&
                                        connection.unrecognizedPorts.length >
                                            0 && (
                                            <>
                                                <Text style={styles.textBold}>
                                                    {tr('Unrecognized Ports:')}
                                                </Text>
                                                {connection.unrecognizedPorts.map(
                                                    (port, index) => (
                                                        <Text
                                                            style={styles.text}
                                                            key={index}
                                                        >
                                                            • {port.port}
                                                        </Text>
                                                    ),
                                                )}
                                            </>
                                        )}
                                </>
                            ) : (
                                <Text style={styles.text}>
                                    {tr('No connection information available')}
                                </Text>
                            )}
                        </View>

                        <View style={styles.gridItemLast}>
                            <Text
                                id="controller-status"
                                style={styles.subtitle}
                            >
                                {tr('Controller Status')}
                            </Text>
                            {isConnected ? (
                                <>
                                    <Text style={styles.textBold}>{tr('Type:')}</Text>
                                    <Text style={styles.text}>
                                        {grblInfo.type || 'Unknown'}
                                    </Text>

                                    <Text style={styles.textBold}>{tr('Board:')}</Text>
                                    <Text style={styles.text}>
                                        {grblInfo.settings.info?.BOARD ||
                                            'Unknown'}
                                    </Text>

                                    <Text style={styles.textBold}>
                                        {tr('Firmware:')}
                                    </Text>
                                    <Text style={styles.text}>
                                        {firmwareVersion}
                                    </Text>

                                    <Text style={styles.textBold}>
                                        {tr('Workflow State:')}
                                    </Text>
                                    <Text
                                        style={[
                                            styles.text,
                                            grblInfo.workflow.state === 'Idle'
                                                ? styles.statusEnabled
                                                : styles.statusWarning,
                                        ]}
                                    >
                                        {grblInfo.workflow.state}
                                    </Text>

                                    <Text style={styles.textBold}>
                                        {tr('Homing Status:')}
                                    </Text>
                                    <Text
                                        style={[
                                            styles.text,
                                            grblInfo.homingFlag
                                                ? styles.statusEnabled
                                                : styles.statusDisabled,
                                        ]}
                                    >
                                        {grblInfo.homingFlag
                                            ? 'Homed'
                                            : 'Not Homed'}
                                    </Text>
                                </>
                            ) : (
                                <Text
                                    style={[styles.text, styles.statusDisabled]}
                                >
                                    {tr('Not Connected')}
                                </Text>
                            )}

                            {isConnected && !isEmpty(grblInfo.mpos) && (
                                <>
                                    <Text style={styles.textBold}>
                                        {tr('Machine Position:')}
                                    </Text>
                                    <Text style={styles.textSmall}>
                                        X: {grblInfo.mpos.x}mm{'\n'}
                                        Y: {grblInfo.mpos.y}mm{'\n'}
                                        Z: {grblInfo.mpos.z}mm
                                        {grblInfo.mpos.a !== undefined &&
                                            `\nA: ${grblInfo.mpos.a}°`}
                                        {grblInfo.mpos.b !== undefined &&
                                            `\nB: ${grblInfo.mpos.b}°`}
                                        {grblInfo.mpos.c !== undefined &&
                                            `\nC: ${grblInfo.mpos.c}°`}
                                    </Text>
                                </>
                            )}

                            {isConnected && !isEmpty(grblInfo.wpos) && (
                                <>
                                    <Text style={styles.textBold}>
                                        {tr('Work Position:')}
                                    </Text>
                                    <Text style={styles.textSmall}>
                                        X: {grblInfo.wpos.x}mm{'\n'}
                                        Y: {grblInfo.wpos.y}mm{'\n'}
                                        Z: {grblInfo.wpos.z}mm
                                        {grblInfo.wpos.a !== undefined &&
                                            `\nA: ${grblInfo.wpos.a}°`}
                                        {grblInfo.wpos.b !== undefined &&
                                            `\nB: ${grblInfo.wpos.b}°`}
                                        {grblInfo.wpos.c !== undefined &&
                                            `\nC: ${grblInfo.wpos.c}°`}
                                    </Text>
                                </>
                            )}
                        </View>
                    </View>

                    <ConfigSettingsPages
                        report={configReport}
                        connected={isConnected}
                    />

                    <View style={styles.section} break>
                        <Text id="firmware" style={styles.subtitle}>
                            {tr('Firmware Settings')}
                        </Text>
                        {isConnected ? (
                            <View style={styles.table}>
                                {/* TableHeader */}
                                <View style={styles.tableHeader}>
                                    <View style={styles.tableCol}>
                                        <Text style={styles.tableCellHeader}>
                                            {tr('Setting')}
                                        </Text>
                                    </View>
                                    <View style={styles.tableCol}>
                                        <Text style={styles.tableCellHeader}>
                                            {tr('Current Value')}
                                        </Text>
                                    </View>
                                    <View style={styles.tableColLast}>
                                        <Text style={styles.tableCellHeader}>
                                            {tr('Default Value')}
                                        </Text>
                                    </View>
                                </View>
                                {/* TableContent */}

                                {createTableRows(
                                    eeprom,
                                    defaultsMachineProfile,
                                    grblInfo.type,
                                )}
                            </View>
                        ) : (
                            <Text style={[styles.text, styles.statusDisabled]}>
                                {tr('Not Connected')}
                            </Text>
                        )}
                    </View>
                    <View style={styles.section} break>
                        <Text id="alerts" style={styles.subtitle}>
                            {tr('Errors and Alarms')}
                        </Text>

                        <View style={styles.grid}>
                            <View style={styles.gridItem}>
                                <Text style={styles.textBold}>
                                    {trf('All Alarms ({p0})', {
                                        p0: alarms.length,
                                    })}
                                </Text>
                                {alarms.length > 0 ? (
                                    <View style={styles.container}>
                                        {alarms.map((log) => (
                                            <View
                                                style={[
                                                    styles.alert,
                                                    styles.alertError,
                                                ]}
                                                key={uniqueId()}
                                            >
                                                <Text style={styles.textSmall}>
                                                    <Text
                                                        style={styles.textBold}
                                                    >
                                                        {new Date(
                                                            log.time,
                                                        ).toLocaleString()}
                                                    </Text>
                                                    {'\n' + log.MESSAGE}
                                                    {'\nInput: ' + log.line}
                                                    {'\nController: ' +
                                                        log.controller}
                                                </Text>
                                            </View>
                                        ))}
                                    </View>
                                ) : (
                                    <Text style={styles.text}>
                                        {tr('No alarms recorded')}
                                    </Text>
                                )}
                            </View>

                            <View style={styles.gridItemLast}>
                                <Text style={styles.textBold}>
                                    {trf('All Errors ({p0})', {
                                        p0: errors.length,
                                    })}
                                </Text>
                                {errors.length > 0 ? (
                                    <View style={styles.container}>
                                        {errors.map((log) => (
                                            <View
                                                style={[
                                                    styles.alert,
                                                    styles.alertWarning,
                                                ]}
                                                key={uniqueId()}
                                            >
                                                <Text style={styles.textSmall}>
                                                    <Text
                                                        style={styles.textBold}
                                                    >
                                                        {new Date(
                                                            log.time,
                                                        ).toLocaleString()}
                                                    </Text>
                                                    {'\n' + log.MESSAGE}
                                                    {'\nInput: ' + log.line}
                                                    {'\nController: ' +
                                                        log.controller}
                                                </Text>
                                            </View>
                                        ))}
                                    </View>
                                ) : (
                                    <Text style={styles.text}>
                                        {tr('No errors recorded')}
                                    </Text>
                                )}
                            </View>
                        </View>
                    </View>

                    <View style={styles.section}>
                        <Text id="terminal" style={styles.subtitle}>
                            {tr('Terminal History')}
                        </Text>
                        {isConnected ? (
                            <View style={styles.codeBlock}>
                                <Text style={styles.codeBlockText}>
                                    {terminalHistory.length > 0
                                        ? terminalHistory.join('\n') // Show last 20 commands
                                        : 'No terminal history available'}
                                </Text>
                            </View>
                        ) : (
                            <Text style={[styles.text, styles.statusDisabled]}>
                                {tr('Not Connected')}
                            </Text>
                        )}
                    </View>

                    <View style={styles.section}>
                        <Text id="gcode" style={styles.subtitle}>
                            {tr('G-Code File Status')}
                        </Text>
                        {fileInfo.fileLoaded && grblInfo.sender.status ? (
                            <View>
                                <Text style={styles.textBold}>
                                    {tr('File Information')}
                                </Text>
                                <Text style={styles.text}>
                                    {tr('Name:')} {grblInfo.sender.status.name}
                                </Text>
                                <Text style={styles.text}>
                                    {tr('Total Lines:')}{' '}
                                    {grblInfo.sender.status.total}
                                </Text>
                                <Text style={styles.text}>
                                    {tr('Lines Sent:')}{' '}
                                    {grblInfo.sender.status.sent}
                                </Text>
                                <Text style={styles.text}>
                                    {tr('Remaining:')}{' '}
                                    {grblInfo.sender.status.remainingTime}
                                </Text>
                                <Text style={styles.text}>
                                    {tr('Progress:')}{' '}
                                    <Text
                                        style={[
                                            Math.round(
                                                (grblInfo.sender.status.sent /
                                                    grblInfo.sender.status
                                                        .total) *
                                                    100,
                                            ) === 100
                                                ? styles.statusEnabled
                                                : styles.statusWarning,
                                        ]}
                                    >
                                        {Math.round(
                                            (grblInfo.sender.status.sent /
                                                grblInfo.sender.status.total) *
                                                100,
                                        )}
                                        {tr('% Complete')}
                                    </Text>
                                </Text>

                                <Text style={styles.textBold}>
                                    {tr('Full G-Code Content')}
                                </Text>
                                <View
                                    id="g-code-file-content"
                                    style={styles.codeBlock}
                                >
                                    <Text style={styles.codeBlockText}>
                                        {gcode
                                            ? gcode.substring(0, 2000) +
                                              (gcode.length > 2000
                                                  ? '\n\n... (truncated for file size)'
                                                  : '')
                                            : 'No file content available'}
                                    </Text>
                                </View>
                            </View>
                        ) : (
                            <Text style={styles.text}>{tr('No G-code file loaded or no sender status available')}</Text>
                        )}
                    </View>
                </Page>
            </Document>
        );
    };

    const submitDiagnosticForm = async () => {
        if (isGenerating) {
            return; // Prevent multiple simultaneous generations
        }

        setTimeout(async () => {
            setIsGenerating(true);
            setProgress(tr('Preparing...'));

            const delay = (ms = 100) =>
                new Promise((resolve) => setTimeout(resolve, ms));

            try {
                // Step 1: Generate PDF
                setProgress(tr('Generating PDF...'));
                await delay(100); // Allow UI to update
                try {
                    diagnosticEvents = (await getEvents()) || {};
                } catch (eventError) {
                    console.error(
                        'Unable to load automation events for diagnostics:',
                        eventError,
                    );
                    diagnosticEvents = {};
                }
                try {
                    const recentAlarms = await api.alarmList.recent();
                    [alarms, errors] = partition(
                        get(recentAlarms, 'data.list', []),
                        ['type', 'ALARM'],
                    );
                } catch (alarmError) {
                    console.error(
                        'Unable to load alarms and errors for diagnostics:',
                        alarmError,
                    );
                    alarms = [];
                    errors = [];
                }
                const blob = await pdf(<SupportFile />).toBlob();

                // Step 2: Prepare file data
                setProgress(tr('Collecting system data...'));
                await delay(100);
                const date = new Date();
                const currentDate = date
                    .toLocaleDateString()
                    .replaceAll('/', '-');
                const currentTime = date
                    .toLocaleTimeString('it-IT')
                    .replaceAll(':', '-');

                // Step 3: Create EEPROM file
                setProgress(tr('Exporting EEPROM settings...'));
                await delay(100);
                const eepromSettings = getEEPROMValues();
                const output = JSON.stringify(eepromSettings, null, 1);
                const eepromBlob = new Blob([output], {
                    type: 'application/json',
                });
                const eepromFileName = `gSender-firmware-settings-${currentDate}-${currentTime}.json`;

                // Step 4: Get sender settings
                setProgress(tr('Exporting application settings...'));
                await delay(100);
                const senderSettings = await exportSenderSettings();

                // Step 5: Create ZIP
                setProgress(tr('Creating ZIP archive...'));
                await delay(100);
                const zip = new JSZip();
                const diagnosticPDFLabel = `diagnostics_${currentDate}_${currentTime}.pdf`;
                // JSZip writes entry timestamps from UTC fields, but unzip tools read them as local time
                const zipEntryOptions = {
                    date: new Date(
                        date.getTime() - date.getTimezoneOffset() * 60000,
                    ),
                };

                const code = getGCodeFile();
                if (code.length > 0) {
                    zip.file(
                        getGCodeFileName(),
                        new Blob([code]),
                        zipEntryOptions,
                    );
                }

                zip.file(diagnosticPDFLabel, blob, zipEntryOptions);
                zip.file(eepromFileName, eepromBlob, zipEntryOptions);
                zip.file(
                    `gSenderSettings_${currentDate}_${currentTime}.json`,
                    senderSettings,
                    zipEntryOptions,
                );

                // Step 6: Generate and download
                setProgress(tr('Finalizing download...'));
                await delay(100);
                const content = await zip.generateAsync({ type: 'blob' });

                saveAs(
                    content,
                    'diagnostics_' + currentDate + '_' + currentTime + '.zip',
                );

                setProgress('');
                toast.success(tr('Diagnostic file downloaded successfully!'));
            } catch (error) {
                console.error('Error generating diagnostic file:', error);
                toast.error(tr('Failed to generate diagnostic file'));
            } finally {
                setIsGenerating(false);
                setProgress('');
            }
        }, 0);
    };

    return (
        <Button
            icon={
                <PiFileZipFill className="text-gray-600 w-8 h-8 dark:text-gray-200" />
            }
            onClick={submitDiagnosticForm}
            size="lg"
            text={
                isGenerating
                    ? progress || 'Generating...'
                    : tr('Download Diagnostic File')
            }
            disabled={isGenerating}
        />
    );
}

export default generateSupportFile;
