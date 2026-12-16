import { useState } from 'react';
import Select from 'react-select';
import { LuMove, LuRefreshCw } from 'react-icons/lu';

import controller from 'app/lib/controller';
import { Button } from 'app/components/Button';
import { ControlledInput } from 'app/components/ControlledInput';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogFooter,
    AlertDialogTitle,
    AlertDialogHeader,
    AlertDialogContent,
    AlertDialogTrigger,
} from 'app/components/shadcn/AlertDialog';

import xAxisCalibrationImage1 from '../assets/X_axis-calibration_1.png';
import xAxisCalibrationImage2 from '../assets/X_axis-calibration_2.png';

import yAxisCalibrationImage1 from '../assets/Y_axis-calibration_1.png';
import yAxisCalibrationImage2 from '../assets/Y_axis-calibration_2.png';

import zAxisCalibrationImage1 from '../assets/Z_axis-calibration_1.png';
import zAxisCalibrationImage2 from '../assets/Z_axis-calibration_2.png';

import { Jogging } from '../../Jogging';
import { getEEPROMSettingKey, calculateNewStepsPerMM } from '../utils';
import { useTypedSelector } from 'app/hooks/useTypedSelector';
import { EEPROM } from 'app/definitions/firmware';
import { jogAxis } from 'app/features/Jogging/utils/Jogging';
import { toast } from 'app/lib/toaster';
import { FaClipboard, FaClipboardCheck, FaClipboardList } from 'react-icons/fa';
import { GRBL_ACTIVE_STATE_IDLE, GRBL_ACTIVE_STATE_JOG } from 'app/constants';
import { useWorkspaceState } from 'app/hooks/useWorkspaceState';
import { toFixedIfNecessary } from 'app/lib/rounding';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from 'app/components/shadcn/Popover';
import { tr, trf } from 'app/i18n';

const Steps = () => {
    const [status, setStatus] = useState<'initial' | 'started'>('initial');
    const [selectedAxis, setSelectedAxis] = useState<'x' | 'y' | 'z'>('x');
    const [currentStep, setCurrentStep] = useState(0);
    const [markLocationCompleted, setMarkLocationCompleted] = useState(false);
    const [moveAxisCompleted, setMoveAxisCompleted] = useState(false);
    const [setTravelCompleted, setSetTravelCompleted] = useState(false);
    const { units } = useWorkspaceState();
    const [moveDistance, setMoveDistance] = useState(units === 'mm' ? 100 : 4);
    const [measuredDistance, setMeasuredDistance] = useState(
        units === 'mm' ? 100 : 4,
    );
    const { settings } = useTypedSelector((state) => state.controller.settings);
    const isConnected = useTypedSelector(
        (state) => state.connection.isConnected,
    );
    const controllerStatus = useTypedSelector(
        (state) => state?.controller.state?.status,
    );

    const isDisabled =
        !isConnected ||
        (controllerStatus?.activeState !== GRBL_ACTIVE_STATE_IDLE &&
            controllerStatus?.activeState !== GRBL_ACTIVE_STATE_JOG);

    const reset = () => {
        setStatus('initial');
        setSelectedAxis('x');
        setCurrentStep(0);
        setMarkLocationCompleted(false);
        setMoveAxisCompleted(false);
        setSetTravelCompleted(false);
        setMoveDistance(units === 'mm' ? 100 : 4);
        setMeasuredDistance(units === 'mm' ? 100 : 4);
    };

    const handleUpdateEEPROM = () => {
        const currentStepsPerMM = Number(settings[eepromKey as EEPROM]);

        const newStepsPerMM = calculateNewStepsPerMM({
            originalStepsPerMM: currentStepsPerMM,
            givenDistanceMoved: moveDistance,
            actualDistanceMoved: measuredDistance,
        });

        controller.command('gcode', [`${eepromKey}=${newStepsPerMM}`, '$$']);

        toast.info(tr('Updated steps-per-mm value'), { position: 'bottom-right' });
    };

    const eepromKey = getEEPROMSettingKey(selectedAxis);
    const currentStepsPerMM = Number(settings[eepromKey as EEPROM]);

    const isCompleted =
        markLocationCompleted && moveAxisCompleted && setTravelCompleted;

    const stepImage =
        currentStep === 0
            ? {
                  x: xAxisCalibrationImage1,
                  y: yAxisCalibrationImage1,
                  z: zAxisCalibrationImage1,
              }[selectedAxis]
            : {
                  x: xAxisCalibrationImage2,
                  y: yAxisCalibrationImage2,
                  z: zAxisCalibrationImage2,
              }[selectedAxis];

    if (status === 'initial') {
        const starterImage = {
            x: xAxisCalibrationImage1,
            y: yAxisCalibrationImage1,
            z: zAxisCalibrationImage1,
        }[selectedAxis];

        return (
            <div className="flex flex-col gap-4 xl:gap-0">
                <div className="max-w-7xl w-full grid gap-4 grid-cols-1 lg:grid-cols-[3fr_2fr]">
                    <div className="space-y-1 text-sm xl:text-base font-normal">
                        <p className="text-gray-500 dark:text-gray-300">
                            {tr('If you\'re looking to use your CNC for more accurate work and notice a specific axis is always off by a small amount - say 102mm instead of 100 - then use this tool.')}
                        </p>

                        <p className="text-gray-500 dark:text-gray-300">
                            {tr('Since CNC firmware needs to understand its hardware to make exact movements, small manufacturing variations in the motors, lead screws, pulleys, or incorrect firmware will create inaccuracies over longer distances.')}
                        </p>

                        <p className="text-gray-500 dark:text-gray-300">
                            {tr('By testing for this difference using a marker or tape and a measuring tape, this tool will better tune the firmware to your machine.')}
                        </p>

                        <div className="flex gap-2 items-center">
                            <label className="min-w-24 font-bold dark:text-white">
                                {tr('Axis to Tune')}
                            </label>
                            <Select
                                options={[
                                    {
                                        label: tr('X-Axis'),
                                        value: 'x',
                                    },
                                    {
                                        label: tr('Y-Axis'),
                                        value: 'y',
                                    },
                                    {
                                        label: tr('Z-Axis'),
                                        value: 'z',
                                    },
                                ]}
                                onChange={(data: {
                                    label: string;
                                    value: typeof selectedAxis;
                                }) => {
                                    setSelectedAxis(data.value);
                                    if (data.value === 'z') {
                                        setMoveDistance(
                                            units === 'mm' ? -50 : -2,
                                        );
                                        setMeasuredDistance(
                                            units === 'mm' ? -50 : -2,
                                        );
                                    } else {
                                        setMoveDistance(
                                            units === 'mm' ? 100 : 4,
                                        );
                                        setMeasuredDistance(
                                            units === 'mm' ? 100 : 4,
                                        );
                                    }
                                }}
                                value={{
                                    label: trf('{p0}-Axis', {
                                        p0: selectedAxis.toUpperCase(),
                                    }),
                                    value: selectedAxis,
                                }}
                                placeholder={tr('Select Axis')}
                                className="w-full"
                            />
                        </div>

                        <div className="flex justify-center items-center">
                            <div className="w-full max-w-96">
                                <Jogging />
                            </div>
                        </div>

                        {!isConnected && (
                            <div className="text-yellow-800 bg-yellow-100 p-4 xl:p-2 rounded-lg border flex flex-col gap-4 justify-center items-center text-center">
                                <p>
                                    {tr('Please connect to a device before starting the movement tuning wizard.')}
                                </p>
                            </div>
                        )}
                    </div>
                    <div className="flex flex-col gap-4 items-center">
                        <img
                            src={starterImage}
                            alt={tr('Movement Tuning Example')}
                            className="w-[440px] h-auto border border-gray-200 rounded-lg"
                        />

                        <p className="text-gray-600 font-bold dark:text-white">
                            {tr('Whichever axis you\'ll be tuning, please place it in an initial location so that it\'ll have space to move to the right (for X), backwards (for Y), and downwards (for Z).')}
                        </p>
                    </div>
                </div>

                <div className="flex gap-4 shrink-0">
                    <Button
                        onClick={() => setStatus('started')}
                        variant="outline"
                        disabled={isDisabled}
                    >
                        {tr('Start Movement Tuning')}
                    </Button>
                </div>
            </div>
        );
    }

    if (isCompleted) {
        if (moveDistance !== measuredDistance) {
            return (
                <div className="flex flex-col gap-4">
                    <div className="text-yellow-800 bg-yellow-100 p-4 rounded-lg border min-h-52 flex flex-col gap-4 justify-center items-center text-lg dark:bg-yellow-950 dark:text-white dark:border-yellow-950">
                        <span>
                            {trf('Your {p0}-axis movement was off by', {
                                p0: selectedAxis.toUpperCase(),
                            })}{' '}
                            <strong>
                                {toFixedIfNecessary(
                                    moveDistance - measuredDistance,
                                    4,
                                )}{' '}
                                {units}
                            </strong>
                            {'. '}
                            {trf(
                                'Consider updating your {p0}-axis step/mm value in your CNC firmware.',
                                { p0: selectedAxis.toUpperCase() },
                            )}
                        </span>

                        <AlertDialog>
                            <AlertDialogTrigger asChild>
                                <Button
                                    className="bg-white text-black"
                                    variant="outline"
                                >
                                    {tr('Update step/mm')}
                                </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent className="bg-white">
                                <AlertDialogHeader>
                                    <AlertDialogTitle>
                                        {tr('Update Firmware')}
                                    </AlertDialogTitle>
                                    <div className="space-y-4">
                                        <p>
                                            {trf(
                                                'This will update the {p0}-axis step/mm value in your CNC firmware',
                                                {
                                                    p0: selectedAxis.toUpperCase(),
                                                },
                                            )}{' '}
                                            (<strong>
                                                {getEEPROMSettingKey(
                                                    selectedAxis,
                                                )}
                                            </strong>)
                                        </p>
                                        <p>
                                            {tr('From:')}{' '}
                                            <strong>{currentStepsPerMM}</strong>
                                        </p>
                                        <p>
                                            {tr('To:')}{' '}
                                            <strong>
                                                {calculateNewStepsPerMM({
                                                    originalStepsPerMM:
                                                        currentStepsPerMM,
                                                    givenDistanceMoved:
                                                        moveDistance,
                                                    actualDistanceMoved:
                                                        measuredDistance,
                                                })}
                                            </strong>
                                        </p>
                                    </div>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                    <AlertDialogCancel>
                                        {tr('Cancel')}
                                    </AlertDialogCancel>
                                    <AlertDialogAction
                                        className="border border-blue-500"
                                        onClick={handleUpdateEEPROM}
                                    >
                                        {tr('Update Firmware')}
                                    </AlertDialogAction>
                                </AlertDialogFooter>
                            </AlertDialogContent>
                        </AlertDialog>
                    </div>
                    <div className="flex gap-4 shrink-0">
                        <Button
                            onClick={reset}
                            variant="outline"
                            icon={<LuRefreshCw className="w-4 h-4" />}
                            text={tr('Restart Wizard')}
                        />
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button
                                    variant="outline"
                                    icon={<LuMove className="w-4 h-4" />}
                                    text={tr('Jog Controls')}
                                />
                            </PopoverTrigger>

                            <PopoverContent className="w-auto">
                                <Jogging />
                            </PopoverContent>
                        </Popover>
                    </div>
                </div>
            );
        }

        return (
            <div className="flex flex-col gap-4">
                <div className="text-green-800 bg-green-100 p-4 rounded-lg border min-h-52 flex flex-col gap-4 justify-center items-center text-lg dark:bg-green-950 dark:text-white dark:border-green-950">
                    <p>
                        {trf(
                            'Your {p0}-axis looks accurate, so you should be good to go!',
                            { p0: selectedAxis.toUpperCase() },
                        )}
                    </p>
                </div>

                <div className="flex gap-4 shrink-0">
                    <Button
                        onClick={reset}
                        variant="outline"
                        icon={<LuRefreshCw className="w-4 h-4" />}
                        text={tr('Restart Wizard')}
                    />
                    <Popover>
                        <PopoverTrigger asChild>
                            <Button
                                variant="outline"
                                icon={<LuMove className="w-4 h-4" />}
                                text={tr('Jog Controls')}
                            />
                        </PopoverTrigger>

                        <PopoverContent className="w-auto">
                            <Jogging />
                        </PopoverContent>
                    </Popover>
                </div>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-4">
            <div className="flex justify-center">
                <div className="max-w-7xl w-full grid gap-4 grid-cols-1 lg:grid-cols-2 items-start">
                    <div className="flex flex-col gap-4">
                        <div className="space-y-1">
                            <h3 className="text-lg font-semibold dark:text-white">
                                {tr('Instructions')}
                            </h3>
                            <p className="h-20 text-gray-600 dark:text-white">
                                {currentStep === 0 && tr('First, mark next to the gantry in the location shown with your marker, pencil, or using a strip of tape.')}
                                {currentStep === 1 && tr("Now move any distance you wish. A larger value will better tune your movement, just make sure you don't hit your machine limits. Once you are ready, clicked the Move Axis Button.")}
                                {currentStep === 2 && tr('Lastly, measure the distance travelled between the original mark and the current gantry location. Take your time when entering this value, a more accurate measurement will give you better tuning results')}
                            </p>
                        </div>

                        <div className="space-y-6">
                            <div
                                className={`flex items-center gap-4 p-4 rounded-lg transition-colors ${
                                    currentStep === 0
                                        ? 'bg-blue-50 border border-blue-200 bg-opacity-40'
                                        : markLocationCompleted
                                          ? 'bg-green-50 border border-green-200 bg-opacity-30'
                                          : 'bg-amber-600 border border-amber-600 bg-opacity-10 border-opacity-10 opacity-50 dark:bg-dark dark:border-gray-700 dark:text-white'
                                }`}
                            >
                                <div className={`min-w-8 min-h-8 text-white`}>
                                    {markLocationCompleted && (
                                        <FaClipboardCheck className="min-w-8 min-h-8 text-green-500 " />
                                    )}
                                    {currentStep !== 0 &&
                                        !markLocationCompleted && (
                                            <FaClipboard className="min-w-8 min-h-8 text-amber-600 dark:text-dark-lighter" />
                                        )}
                                    {currentStep === 0 && (
                                        <FaClipboardList className="min-w-8 min-h-8 text-blue-500 " />
                                    )}
                                </div>
                                <div className="flex flex-col gap-2 flex-1">
                                    <div className="flex items-center gap-4">
                                        <Button
                                            disabled={
                                                currentStep !== 0 ||
                                                markLocationCompleted
                                            }
                                            onClick={() => {
                                                setMarkLocationCompleted(true);
                                                setCurrentStep(1);
                                            }}
                                            variant="secondary"
                                        >
                                            {tr('Mark First Location')}
                                        </Button>
                                    </div>
                                </div>
                            </div>

                            <div
                                className={`flex items-center gap-4 p-4 rounded-lg transition-colors dark:bg-dark dark:border-gray-700 dark:text-white ${
                                    currentStep === 1
                                        ? 'bg-blue-50 border border-blue-200 bg-opacity-40'
                                        : moveAxisCompleted
                                          ? 'bg-green-50 border border-green-200 bg-opacity-30'
                                          : 'bg-amber-600 border border-amber-600 bg-opacity-10 border-opacity-10 opacity-50 dark:bg-dark dark:border-amber-700 dark:text-white'
                                }`}
                            >
                                <div className={`min-w-8 min-h-8 text-white`}>
                                    {moveAxisCompleted && (
                                        <FaClipboardCheck className="min-w-8 min-h-8 text-green-500 " />
                                    )}
                                    {currentStep !== 1 &&
                                        !moveAxisCompleted && (
                                            <FaClipboard className="min-w-8 min-h-8 text-amber-600 dark:text-dark-lighter" />
                                        )}
                                    {currentStep === 1 && (
                                        <FaClipboardList className="min-w-8 min-h-8 text-blue-500 " />
                                    )}
                                </div>
                                <div className="flex flex-col gap-2 flex-1">
                                    <div className="flex items-center gap-4">
                                        <Button
                                            disabled={
                                                currentStep !== 1 ||
                                                moveAxisCompleted
                                            }
                                            onClick={() => {
                                                jogAxis(
                                                    {
                                                        [selectedAxis.toUpperCase()]:
                                                            moveDistance,
                                                    },
                                                    1000,
                                                );
                                                setMoveAxisCompleted(true);
                                                setCurrentStep(2);
                                            }}
                                            variant="alt"
                                        >
                                            {trf('Move {p0}-axis', {
                                                p0: selectedAxis.toUpperCase(),
                                            })}
                                        </Button>

                                        <div className="flex items-center gap-2">
                                            <ControlledInput
                                                type="number"
                                                value={moveDistance}
                                                onChange={(e) =>
                                                    setMoveDistance(
                                                        Number(e.target.value),
                                                    )
                                                }
                                                disabled={currentStep !== 1}
                                                className="w-28"
                                                suffix={units ?? 'mm'}
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div
                                className={`flex items-center gap-4 p-4 rounded-lg transition-colors ${
                                    currentStep === 2
                                        ? 'bg-blue-50 border border-blue-200 bg-opacity-40'
                                        : setTravelCompleted
                                          ? 'bg-green-50 border border-green-200 bg-opacity-30'
                                          : 'bg-amber-600 border border-amber-600 bg-opacity-10 border-opacity-10 opacity-50 dark:bg-dark dark:border-gray-700 dark:text-white'
                                }`}
                            >
                                <div className={`min-w-8 min-h-8 text-white`}>
                                    {setTravelCompleted && (
                                        <FaClipboardCheck className="min-w-8 min-h-8 text-green-500 " />
                                    )}
                                    {currentStep !== 2 &&
                                        !setTravelCompleted && (
                                            <FaClipboard className="min-w-8 min-h-8 text-amber-600 dark:text-dark-lighter" />
                                        )}
                                    {currentStep === 2 && (
                                        <FaClipboardList className="min-w-8 min-h-8 text-blue-500 " />
                                    )}
                                </div>
                                <div className="flex flex-col gap-2 flex-1">
                                    <div className="flex items-center gap-4">
                                        <Button
                                            disabled={
                                                currentStep !== 2 ||
                                                setTravelCompleted
                                            }
                                            onClick={() => {
                                                setSetTravelCompleted(true);
                                                setCurrentStep(3);
                                            }}
                                        >
                                            {tr('Set Distance Travelled')}
                                        </Button>

                                        <div className="flex items-center gap-2">
                                            <ControlledInput
                                                type="number"
                                                value={measuredDistance}
                                                onChange={(e) =>
                                                    setMeasuredDistance(
                                                        Number(e.target.value),
                                                    )
                                                }
                                                disabled={currentStep !== 2}
                                                className="w-28"
                                                suffix={units ?? 'mm'}
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-col items-center gap-4">
                        <h3 className="text-lg font-semibold dark:text-white">
                            {tr('Diagram')}
                        </h3>
                        <img
                            src={stepImage}
                            alt={tr('Movement Tuning Step')}
                            className="w-[450px] h-auto border border-gray-200 rounded-lg"
                        />
                    </div>
                </div>
            </div>

            <div className="flex gap-4 shrink-0">
                <Button
                    onClick={reset}
                    variant="outline"
                    icon={<LuRefreshCw className="w-4 h-4" />}
                    text={tr('Restart Wizard')}
                />
                <Popover>
                    <PopoverTrigger asChild>
                        <Button
                            variant="outline"
                            icon={<LuMove className="w-4 h-4" />}
                            text={tr('Jog Controls')}
                        />
                    </PopoverTrigger>

                    <PopoverContent className="w-auto">
                        <Jogging />
                    </PopoverContent>
                </Popover>
            </div>
        </div>
    );
};

export default Steps;
export { calculateNewStepsPerMM } from '../utils';
