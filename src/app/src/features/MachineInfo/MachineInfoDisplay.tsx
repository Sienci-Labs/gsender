import { TiPin, TiPinOutline } from 'react-icons/ti';
import { IoClose } from 'react-icons/io5';
import ModalRow from 'app/features/MachineInfo/ModalRow.tsx';
import PinRow from 'app/features/MachineInfo/PinRow.tsx';
import { useTypedSelector } from 'app/hooks/useTypedSelector.ts';
import store from 'app/store';
import { Switch } from 'app/components/shadcn/Switch';
import controller from 'app/lib/controller.ts';
import get from 'lodash/get';
import { KeepoutToggle } from 'app/features/ATC/components/KeepOut/KeepOutToggle.tsx';
import { tr } from 'app/i18n';

interface MachineInfoDisplayProps {
    pinned: boolean;
    setPinned: (pinned: boolean) => void;
    onClose?: () => void;
}

export function MachineInfoDisplay({
    pinned,
    setPinned,
    onClose,
}: MachineInfoDisplayProps) {
    const { pins, keepoutFlags, modals, isConnected, settings, currentTool } =
        useTypedSelector((state) => ({
            pins: state.controller.state.status?.pinState,
            modals: state.controller.modal,
            isConnected: state.connection.isConnected,
            settings: state.controller.settings,
            currentTool: state.controller.state.status?.currentTool,
            keepoutFlags: state.controller.state.status?.keepout?.flags,
        }));
    const probeSelection = store.get('widgets.probe.probeCommand');
    const stepperState = get(settings, 'settings.$1', '0');
    // We do some firmware version finagling
    const reportedFirmwareVersion = settings?.version;
    const firmwareVersion = (() => {
        const disconnectedValue = 'disconnected';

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

    const handleStepperMotorToggle = (value: boolean) => {
        if (!controller.settings?.settings) {
            return;
        }

        if (value) {
            store.replace(
                'workspace.diagnostics.stepperMotor.storedValue',
                controller.settings.settings.$1,
            );
            controller.command('gcode', ['$1=255', '$$']);
            return;
        }

        const storedValue = store.get(
            'workspace.diagnostics.stepperMotor.storedValue',
            50,
        );

        if (storedValue === null) {
            controller.command('gcode', [`$1=50`, '$$']);
        } else {
            controller.command('gcode', [`$1=${storedValue}`, '$$']);
        }

        store.replace('workspace.diagnostics.stepperMotor.storedValue', null);
    };

    return (
        <>
            <div className="flex flex-row w-full justify-between items-center mb-2">
                <div>
                    <span className="font-bold text-2xl">
                        {tr('Machine Information')}
                    </span>
                    <div className="my-3">
                        <b>{tr('Firmware version:')}</b> {firmwareVersion}
                    </div>
                </div>

                <div className="flex flex-row items-center gap-2">
                    <div className="text-2xl text-gray-600 max-sm:hidden dark:text-white cursor-pointer hover:text-blue-500 transition-colors">
                        {pinned ? (
                            <TiPin
                                onClick={() => setPinned(!pinned)}
                                aria-label={tr('Unpin machine information')}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                        setPinned(!pinned);
                                    }
                                }}
                            />
                        ) : (
                            <TiPinOutline
                                onClick={() => setPinned(!pinned)}
                                aria-label={tr('Pin machine information')}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                        setPinned(!pinned);
                                    }
                                }}
                            />
                        )}
                    </div>
                    {onClose && (
                        <button
                            onClick={onClose}
                            className="text-2xl text-gray-600 dark:text-white hover:text-red-500 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 rounded"
                            aria-label={tr('Close machine information')}
                        >
                            <IoClose />
                        </button>
                    )}
                </div>
            </div>
            <div className="grid grid-cols-[3fr_2fr]">
                <div className="flex flex-col pr-4">
                    <span className="underline float-left">{tr('CNC Modals')}</span>
                    <div className="flex flex-col justify-between items-center">
                        <ModalRow
                            label={tr('Probe style')}
                            value={isConnected ? probeSelection : '-'}
                        />
                        <ModalRow
                            label={tr('Coordinate system')}
                            value={isConnected ? modals.wcs : '-'}
                        />
                        <ModalRow
                            label={tr('Plane selection')}
                            value={isConnected ? modals.plane : '-'}
                        />
                        <ModalRow
                            label={tr('Units')}
                            value={isConnected ? modals.units : '-'}
                        />
                        <ModalRow
                            label={tr('Distance mode')}
                            value={isConnected ? modals.distance : '-'}
                        />
                        <ModalRow
                            label={tr('Feed')}
                            value={isConnected ? modals.feedrate : '-'}
                        />
                        <ModalRow
                            label={tr('Spindle')}
                            value={isConnected ? modals.spindle : '-'}
                        />
                        <ModalRow
                            label={tr('Coolant')}
                            value={isConnected ? modals.coolant : '-'}
                        />
                    </div>
                </div>
                <div className="flex flex-col border-l-2 border-l-gray-200 pl-4">
                    <span className="underline float-left">{tr('Pins')}</span>
                    <div className="flex flex-col justify-between items-center">
                        <PinRow label={tr('X limit')} on={pins?.X} />
                        <PinRow label={tr('Y limit')} on={pins?.Y} />
                        <PinRow label={tr('Z limit')} on={pins?.Z} />
                        <PinRow label={tr('A limit')} on={pins?.A} />
                        <PinRow label={tr('Probe/TLS')} on={pins?.P} />
                        <PinRow label={tr('Door')} on={pins?.D} />
                        <PinRow label={tr('Cycle start')} on={pins?.S} />
                        <PinRow label={tr('Hold')} on={pins?.H} />
                        <PinRow label={tr('Soft reset')} on={pins?.R} />
                    </div>
                </div>
            </div>
            {currentTool >= 0 && (
                <div className="text-gray-500 flex w-full gap-4">
                    <span>{tr('Current tool:')}</span>
                    <span className="text-black">T{currentTool}</span>
                </div>
            )}
            <div className="flex flex-row gap-4 items-center mt-4">
                <span
                    className="text-gray-500 dark:text-white"
                    id="lock-stepper-label"
                >
                    {tr('Lock stepper motors')}
                </span>
                <Switch
                    aria-labelledby="lock-stepper-label"
                    onChange={handleStepperMotorToggle}
                    checked={stepperState === '255'}
                    disabled={!isConnected}
                />
            </div>

            {keepoutFlags && (
                <div className="flex flex-row gap-2 items-center mt-2">
                    <span className="text-gray-500 dark:text-white">
                        {tr('Keepout:')}
                    </span>
                    <KeepoutToggle />
                </div>
            )}
        </>
    );
}
