import type { Axes } from '../machine';

type Props = {
    value: Axes;
    onChange: (next: Axes) => void;
    onUseCurrent: () => void;
    zHint: string;
    disabled: boolean;
};

const AXES: Array<keyof Axes> = ['x', 'y', 'z'];

// Machine-coordinate X/Y/Z inputs (mm), like the wizards' PositionSetter.
const PositionFields = ({ value, onChange, onUseCurrent, zHint, disabled }: Props) => (
    <div className="pos">
        <div className="pos__fields">
            {AXES.map((axis) => (
                <label key={axis}>
                    {axis.toUpperCase()} (mm)
                    <input
                        type="number"
                        step="0.001"
                        value={Number.isFinite(value[axis]) ? value[axis] : ''}
                        onChange={(e) =>
                            onChange({ ...value, [axis]: Number(e.target.value) })
                        }
                    />
                </label>
            ))}
            <button type="button" onClick={onUseCurrent} disabled={disabled}>
                Use current position
            </button>
        </div>
        <p className="hint">{zHint}</p>
    </div>
);

export default PositionFields;
