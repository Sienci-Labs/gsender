import { IMPERIAL_UNITS } from 'app/constants';
import { StepActionButton } from 'app/features/AccessoryInstaller/components/wizard/StepActionButton.tsx';
import type { StepProps } from 'app/features/AccessoryInstaller/types';
import { PositionSetter } from 'app/features/AccessoryInstaller/Wizards/atc/components/PositionSetter.tsx';
import { getDefaultToolChangePositionMM } from 'app/features/AccessoryInstaller/Wizards/tls/utils/defaultToolChangePosition.ts';
import { isBitSetInNumber } from 'app/features/DRO/utils/RapidPosition';
import { useWorkspaceState } from 'app/hooks/useWorkspaceState';
import controller from 'app/lib/controller.ts';
import { in2mm, mapPositionToUnits } from 'app/lib/units.ts';
import store from 'app/store';
import type { RootState } from 'app/store/redux';
import pubsub from 'pubsub-js';
import { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { tr } from 'app/i18n';

type Position = { x?: number; y?: number; z?: number };

function mposEquals(a: Position | undefined, b: Position | undefined) {
    if (!a || !b) return a === b;
    return a.x === b.x && a.y === b.y && a.z === b.z;
}

export function ManualToolChangePosition({
    onComplete,
    onUncomplete,
}: StepProps) {
    const [isComplete, setIsComplete] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);

    const { units } = useWorkspaceState();
    const mpos = useSelector((state: RootState) => state.controller.mpos);
    const setMachineOrigin = isBitSetInNumber(
        useSelector(
            (state: RootState) => state.controller.settings.settings.$22 ?? '0',
        ),
        3,
    );
    const pulloffDistance = Number(
        useSelector(
            (state: RootState) => state.controller.settings.settings.$27 ?? 1,
        ),
    );
    const isManuallyEditing = useRef(false);
    const mposAtMountRef = useRef(mpos);
    const lastSetMposRef = useRef<Position | undefined>(undefined);

    const [position, setPosition] = useState(() => {
        const defaultXY = getDefaultToolChangePositionMM();
        return {
            x: defaultXY ? mapPositionToUnits(defaultXY.x, units) : '0',
            y: defaultXY ? mapPositionToUnits(defaultXY.y, units) : '0',
            z: '0',
        };
    });

    useEffect(() => {
        if (isManuallyEditing.current) return;
        if (
            !mpos ||
            mpos.x === undefined ||
            mpos.y === undefined ||
            mpos.z === undefined
        )
            return;
        // No real jog has happened since entering the step yet — keep the
        // computed default instead of clobbering it with the raw mpos.
        if (mposEquals(mpos, mposAtMountRef.current)) return;

        if (isComplete && !mposEquals(mpos, lastSetMposRef.current)) {
            setIsComplete(false);
            setSuccess(null);
            onUncomplete();
        }

        const { x, y, z } = mpos;
        setPosition({
            x: mapPositionToUnits(x, units),
            y: mapPositionToUnits(y, units),
            z: mapPositionToUnits(z, units),
        });
    }, [mpos, units]);

    const toMM = (val: string) =>
        units === IMPERIAL_UNITS ? in2mm(Number(val)) : Number(val);

    const setManualPosition = () => {
        store.set('workspace.toolChange.manualPosition', {
            x: toMM(position.x),
            y: toMM(position.y),
            z: toMM(position.z),
        });
        pubsub.publish('repopulate');
        setSuccess(tr('Tool change location set.'));
        setIsComplete(true);
        lastSetMposRef.current = mpos;
        onComplete();
    };

    const goToPosition = () => {
        const target = {
            x: toMM(position.x),
            y: toMM(position.y),
            z: toMM(position.z),
        };
        const zMove = setMachineOrigin ? -1 : -pulloffDistance;
        controller.command('gcode', [
            `G53 G21 G0 Z${zMove}`,
            `G53 G21 G0 X${target.x} Y${target.y}`,
            `G53 G21 G0 Z${target.z}`,
        ]);
    };

    return (
        <div className="flex flex-col gap-5 justify-start">
            <p className="dark:text-white">
                
                {tr("Jog to the location you'd like the machine to move to for manual tool changes, then set the position using the")}{' '}
                <b>{tr("\"Set Position\"")}</b> button.
            </p>
            <p className="text-sm text-gray-600 dark:text-gray-300">
                
                {tr("The fields below are already filled with a recommended position. Hit")} <b>{tr("\"Go To\"")}</b>  {tr("to send the machine there, then jog to fine-tune it from that starting point before setting the position.")}
            </p>
            <PositionSetter
                showZ={true}
                xPosition={position.x}
                yPosition={position.y}
                zPosition={position.z}
                units={units}
                onPositionChange={(positions) => {
                    isManuallyEditing.current = true;
                    setPosition(positions);
                    if (isComplete) {
                        setIsComplete(false);
                        setSuccess(null);
                        onUncomplete();
                    }
                }}
                showGoTo={true}
                onGoTo={goToPosition}
                actionButton={
                    <StepActionButton
                        label={'Set Position'}
                        runningLabel="Setting..."
                        onApply={setManualPosition}
                        isComplete={isComplete}
                        error={error}
                        success={success}
                    />
                }
            />
        </div>
    );
}
