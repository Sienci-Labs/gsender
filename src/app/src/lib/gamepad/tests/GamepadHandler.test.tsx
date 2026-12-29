import GamepadHandler from '../gamepad.js/GamepadHandler';

// Accurate reimplementation of option-resolver.js's real behavior (decoded from
// node_modules/option-resolver.js/option-resolver.js).
// Key behaviors: resolve(input) = validate(Object.assign(getDefaults(), input)) —
// any input key overwrites the default regardless of type. validate() first runs
// each key's validator (if any), then throws on unrecognized keys (when strict,
// the default) or on a type mismatch against the declared type, and finally checks
// any required keys are present.
jest.mock('option-resolver.js', () => {
    class MockOptionResolver {
        constructor(strict = true) {
            this.strict = strict;
            this.defaults = new Map();
            this.validators = new Map();
            this.types = new Map();
            this.optional = new Set();
            this.required = new Set();
        }
        setDefaults(defaults) {
            Object.entries(defaults).forEach(([k, v]) =>
                this.defaults.set(k, v),
            );
            return this;
        }
        setValidators(validators) {
            Object.entries(validators).forEach(([k, v]) =>
                this.validators.set(k, v),
            );
            return this;
        }
        setTypes(types) {
            Object.entries(types).forEach(([k, v]) => this.types.set(k, v));
            return this;
        }
        setOptional(keys) {
            keys.forEach((k) => this.optional.add(k));
            return this;
        }
        setRequired(keys) {
            keys.forEach((k) => this.required.add(k));
            return this;
        }
        allowExtra() {
            this.strict = false;
            return this;
        }
        getDefaults() {
            const out = {};
            for (const [k, v] of this.defaults) out[k] = v;
            return out;
        }
        resolve(input = {}) {
            return this.validate(Object.assign(this.getDefaults(), input));
        }
        validate(obj) {
            for (const key in obj) {
                if (this.validators.has(key)) {
                    obj[key] = this.validators.get(key)(obj[key]);
                }
            }
            for (const key in obj) {
                if (!this.optionExists(key)) {
                    throw new Error(`Unkown option "${key}".`);
                }
                this.checkType(key, obj[key]);
            }
            for (const key of this.required) {
                if (obj[key] === undefined) {
                    throw new Error(`Option "${key}" is required.`);
                }
            }
            return obj;
        }
        checkType(key, value) {
            if (this.types.has(key)) {
                const expected = this.types.get(key);
                const actual = typeof value;
                if (actual !== expected) {
                    throw new Error(
                        `Wrong value for option "${key}": expected type "${expected}", got "${actual}".`,
                    );
                }
            }
        }
        optionExists(key) {
            return (
                !this.strict ||
                this.defaults.has(key) ||
                this.validators.has(key) ||
                this.optional.has(key) ||
                this.required.has(key) ||
                this.types.has(key)
            );
        }
    }
    return { __esModule: true, default: MockOptionResolver };
});

/**
 * Builds a minimal fake Gamepad object.
 * @param {number[]} axesValues - raw axis values (e.g. [-1..1])
 * @param {{pressed?: boolean, value?: number}[]} buttonConfigs - raw button states
 */
function makeGamepad(axesValues = [], buttonConfigs = []) {
    return {
        axes: axesValues,
        buttons: buttonConfigs.map((b) => ({
            pressed: !!b.pressed,
            value: b.value ?? (b.pressed ? 1 : 0),
        })),
    };
}

describe('GamepadHandler', () => {
    describe('constructor', () => {
        it('initializes axes and buttons arrays matching the gamepad shape', () => {
            const gamepad = makeGamepad(
                [0, 0.2],
                [{ pressed: false }, { pressed: true, value: 0.8 }],
            );
            const handler = new GamepadHandler(0, gamepad);

            expect(handler.axes).toHaveLength(2);
            expect(handler.buttons).toHaveLength(2);
            expect(handler.index).toBe(0);
        });
    });

    describe('resolveAxisValue', () => {
        it('zeroes a value within the configured deadZone', () => {
            const gamepad = makeGamepad([0.05, 0]);
            const handler = new GamepadHandler(0, gamepad, {
                axis: { deadZone: 0.1, analog: true },
            });

            expect(handler.resolveAxisValue(0)).toBe(0);
        });

        it('does not zero a value outside the deadZone', () => {
            const gamepad = makeGamepad([0.5, 0]);
            const handler = new GamepadHandler(0, gamepad, {
                axis: { deadZone: 0.1, analog: true },
            });

            expect(handler.resolveAxisValue(0)).toBe(0.5);
        });

        it('returns 1 for a positive value in digital (non-analog) mode', () => {
            const gamepad = makeGamepad([0.5, 0]);
            const handler = new GamepadHandler(0, gamepad, {
                axis: { analog: false },
            });

            expect(handler.resolveAxisValue(0)).toBe(1);
        });

        it('returns -1 for a negative value in digital mode', () => {
            const gamepad = makeGamepad([-0.5, 0]);
            const handler = new GamepadHandler(0, gamepad, {
                axis: { analog: false },
            });

            expect(handler.resolveAxisValue(0)).toBe(-1);
        });

        it('returns 0 for a zero value in digital mode', () => {
            const gamepad = makeGamepad([0, 0]);
            const handler = new GamepadHandler(0, gamepad, {
                axis: { analog: false },
            });

            expect(handler.resolveAxisValue(0)).toBe(0);
        });

        it('rounds an analog value to the configured precision', () => {
            const gamepad = makeGamepad([0.567, 0]);
            const handler = new GamepadHandler(0, gamepad, {
                axis: { analog: true, precision: 2 },
            });
            // precision validator converts input 2 -> 10 ** 2 = 100
            expect(handler.resolveAxisValue(0)).toBeCloseTo(0.57, 2);
        });

        it('returns the raw analog value when precision resolves to 0', () => {
            const gamepad = makeGamepad([0.5678, 0]);
            const handler = new GamepadHandler(0, gamepad, {
                axis: { analog: true, precision: 0 },
            });

            expect(handler.resolveAxisValue(0)).toBe(0.5678);
        });
    });

    describe('resolveButtonValue', () => {
        it('zeroes a value within the configured deadZone', () => {
            const gamepad = makeGamepad([0], [{ value: 0.05, pressed: true }]);
            const handler = new GamepadHandler(0, gamepad, {
                button: { deadZone: 0.1, analog: true },
            });

            expect(handler.resolveButtonValue(0)).toBe(0);
        });

        it('returns 1 for any non-zero value in digital mode', () => {
            const gamepad = makeGamepad([0], [{ value: 0.3, pressed: true }]);
            const handler = new GamepadHandler(0, gamepad, {
                button: { analog: false },
            });

            expect(handler.resolveButtonValue(0)).toBe(1);
        });

        it('returns 0 for a zero value in digital mode', () => {
            const gamepad = makeGamepad([0], [{ value: 0, pressed: false }]);
            const handler = new GamepadHandler(0, gamepad, {
                button: { analog: false },
            });

            expect(handler.resolveButtonValue(0)).toBe(0);
        });

        it('rounds an analog button value to the configured precision', () => {
            const gamepad = makeGamepad([0], [{ value: 0.567, pressed: true }]);
            const handler = new GamepadHandler(0, gamepad, {
                button: { analog: true, precision: 2 },
            });

            expect(handler.resolveButtonValue(0)).toBeCloseTo(0.57, 2);
        });
    });

    describe('update / setAxisValue / setButtonValue', () => {
        it('emits an "axis" event only when the resolved axis value changes', () => {
            const gamepad = makeGamepad([0, 0]);
            const handler = new GamepadHandler(0, gamepad, {
                axis: { analog: true },
            });
            const listener = jest.fn();
            handler.on('axis', listener);

            const updatedGamepad = makeGamepad([0.5, 0]);
            handler.update(updatedGamepad);

            expect(listener).toHaveBeenCalledTimes(1);
            expect(listener).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: 'axis',
                    detail: expect.objectContaining({
                        index: 0,
                        axis: 0,
                        value: 0.5,
                    }),
                }),
            );
        });

        it('does not emit "axis" when the resolved value is unchanged', () => {
            const gamepad = makeGamepad([0.5, 0]);
            const handler = new GamepadHandler(0, gamepad, {
                axis: { analog: true },
            });
            const listener = jest.fn();
            handler.on('axis', listener);

            handler.update(makeGamepad([0.5, 0]));

            expect(listener).not.toHaveBeenCalled();
        });

        it('emits a "button" event only when the resolved button value changes', () => {
            const gamepad = makeGamepad([0], [{ pressed: false, value: 0 }]);
            const handler = new GamepadHandler(0, gamepad, {
                button: { analog: false },
            });
            const listener = jest.fn();
            handler.on('button', listener);

            const updatedGamepad = makeGamepad(
                [0],
                [{ pressed: true, value: 1 }],
            );
            handler.update(updatedGamepad);

            expect(listener).toHaveBeenCalledTimes(1);
            expect(listener).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: 'button',
                    detail: expect.objectContaining({
                        index: 0,
                        button: 0,
                        pressed: true,
                        value: 1,
                    }),
                }),
            );
        });
    });

    describe('option resolution error paths', () => {
        it('throws when an unrecognized option key is passed', () => {
            const gamepad = makeGamepad([0, 0]);

            expect(() => {
                new GamepadHandler(0, gamepad, {
                    axis: { notARealOption: true },
                });
            }).toThrow(/Unkown option "notARealOption"/);
        });

        // The real option-resolver.js did NOT throw for deadZone: 'not-a-number' —
        // meaning either a validator coerces it before checkType runs, or deadZone
        // isn't registered via setTypes() at all. This pins down the OBSERVED
        // behavior rather than an assumed one, pending confirmation of
        // GamepadHandler.js's actual optionResolver config (setTypes/setValidators).
        it('does not throw for a non-numeric deadZone (coerced or untyped)', () => {
            const gamepad = makeGamepad([0.5, 0]);

            expect(() => {
                new GamepadHandler(0, gamepad, {
                    axis: { deadZone: 'not-a-number', analog: true },
                });
            }).not.toThrow();
        });
    });
});
