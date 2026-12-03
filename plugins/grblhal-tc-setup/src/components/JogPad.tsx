import { machine } from '@sienci/gsender-plugin-sdk';
import { useState } from 'react';

const STEPS = [0.1, 1, 10, 50];

type Props = { disabled: boolean };

// Step jogging only. The main Jogging widget can't be embedded in a plugin.
const JogPad = ({ disabled }: Props) => {
    const [step, setStep] = useState(10);
    const [xyFeed, setXyFeed] = useState(3000);
    const [zFeed, setZFeed] = useState(1000);

    const jog = (axis: 'X' | 'Y' | 'Z', dir: 1 | -1) => {
        const feed = axis === 'Z' ? zFeed : xyFeed;
        void machine.command(
            'gcode',
            `$J=G91 G21 ${axis}${dir * step} F${feed}`,
        );
    };

    const stop = () => void machine.command('jog:cancel');

    const btn = (label: string, axis: 'X' | 'Y' | 'Z', dir: 1 | -1) => (
        <button
            type="button"
            className="jog__btn"
            disabled={disabled}
            onClick={() => jog(axis, dir)}
        >
            {label}
        </button>
    );

    return (
        <div className="jog">
            <div className="jog__grid">
                <span />
                {btn('Y+', 'Y', 1)}
                <span />
                {btn('Z+', 'Z', 1)}
                {btn('X−', 'X', -1)}
                <button
                    type="button"
                    className="jog__btn jog__btn--stop"
                    onClick={stop}
                    disabled={disabled}
                >
                    Stop
                </button>
                {btn('X+', 'X', 1)}
                <span />
                <span />
                {btn('Y−', 'Y', -1)}
                <span />
                {btn('Z−', 'Z', -1)}
            </div>
            <div className="jog__options">
                <label>
                    Step (mm)
                    <select
                        value={step}
                        onChange={(e) => setStep(Number(e.target.value))}
                    >
                        {STEPS.map((s) => (
                            <option key={s} value={s}>
                                {s}
                            </option>
                        ))}
                    </select>
                </label>
                <label>
                    XY feed
                    <input
                        type="number"
                        value={xyFeed}
                        min={1}
                        onChange={(e) => setXyFeed(Number(e.target.value))}
                    />
                </label>
                <label>
                    Z feed
                    <input
                        type="number"
                        value={zFeed}
                        min={1}
                        onChange={(e) => setZFeed(Number(e.target.value))}
                    />
                </label>
            </div>
        </div>
    );
};

export default JogPad;
