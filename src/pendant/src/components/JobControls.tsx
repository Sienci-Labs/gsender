import { PAUSE, START, STOP } from 'app/constants';
import ControlButton from 'app/features/JobControl/ControlButton';
import { useTypedSelector } from 'app/hooks/useTypedSelector';
import type { RootState } from 'app/store/redux';
import get from 'lodash/get';
import type { JSX } from 'react';

export default function JobControls() {
    const workflow = useTypedSelector((s: RootState) =>
        get(s, 'controller.workflow'),
    );
    const activeState = useTypedSelector((s: RootState) =>
        get(s, 'controller.state.status.activeState'),
    );
    const isConnected = useTypedSelector(
        (s: RootState) => s.connection.isConnected,
    );
    const fileLoaded = useTypedSelector((s: RootState) =>
        get(s, 'file.fileLoaded', false),
    );

    const validateATC = (): [
        boolean,
        { type: string; title: string; body: JSX.Element },
    ] => [false, { type: '', title: '', body: <span /> }];
    const sharedProps = {
        workflow,
        activeState,
        isConnected,
        fileLoaded,
        validateATC,
    };

    return (
        <div className="flex w-full items-center justify-center gap-2">
            <ControlButton type={START} {...sharedProps} />
            <ControlButton type={PAUSE} {...sharedProps} />
            <ControlButton type={STOP} {...sharedProps} />
        </div>
    );
}
