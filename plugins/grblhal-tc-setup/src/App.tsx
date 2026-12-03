import { machine } from '@sienci/gsender-plugin-sdk';
import { useTypedSelector } from '@sienci/gsender-plugin-sdk/react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';

import JogPad from './components/JogPad';
import PositionFields from './components/PositionFields';
import Stepper from './components/Stepper';
import {
    type Axes,
    axesMatch,
    defaultToolChangePosition,
    type HostState,
    retractZ,
    round,
    toAxes,
} from './machine';
import {
    buildMacro,
    MACRO_FIELDS,
    MACRO_FILENAME,
    type MacroConfig,
    parseMacroDefaults,
    validateMacroConfig,
} from './macro';

type UploadState =
    | { status: 'idle' }
    | { status: 'uploading'; progress: number }
    | { status: 'done' }
    | { status: 'error'; message: string };

const EMPTY: Axes = { x: 0, y: 0, z: 0 };
const UPLOAD_TIMEOUT_MS = 60_000;

const STEP_TITLES = [
    'Get ready',
    'Sensor location',
    'Tool change position',
    'Upload macro',
    'Enable macro',
    'Done',
];

const isSet = (pos: Axes | null | undefined) => !!pos && (pos.x !== 0 || pos.y !== 0);
const fmt = (pos: Axes | null | undefined) =>
    pos ? `X${round(pos.x)} Y${round(pos.y)} Z${round(pos.z)}` : 'not set';

const Check = ({ ok, children }: { ok: boolean; children: ReactNode }) => (
    <li className={ok ? 'check check--ok' : 'check'}>
        <span className="check__icon">{ok ? '✓' : '•'}</span>
        {children}
    </li>
);

const App = () => {
    // ---- host state ----------------------------------------------------------
    const isConnected = useTypedSelector(
        (s: HostState) => !!s.connection?.isConnected,
    );
    const controllerType = useTypedSelector((s: HostState) => s.controller?.type);
    const hasHomed = useTypedSelector((s: HostState) => !!s.controller?.hasHomed);
    const activeState = useTypedSelector(
        (s: HostState) => s.controller?.state?.status?.activeState ?? '',
    );
    const mpos = useTypedSelector(
        (s: HostState) => toAxes(s.controller?.mpos),
        axesMatch,
    );
    const tlsStored = useTypedSelector(
        (s: HostState) => toAxes(s.controller?.settings?.parameters?.['G59.3']),
        (a, b) => a === b || axesMatch(a, b, 0),
    );
    const manualStored = useTypedSelector(
        (s: HostState) => toAxes(s.controller?.settings?.parameters?.['G59.2']),
        (a, b) => a === b || axesMatch(a, b, 0),
    );
    const eeprom = useTypedSelector(
        (s: HostState) => s.controller?.settings?.settings ?? {},
    );
    const tcMode = eeprom?.$675;

    const isGrblHAL = controllerType === 'grblHAL';
    const isIdle = activeState === 'Idle';
    const ready = !!isConnected && isGrblHAL && !!hasHomed;
    // Every machine action requires a homed, idle grblHAL controller.
    const canAct = ready && isIdle;

    // Refresh offsets ($#) whenever we (re)connect.
    useEffect(() => {
        if (isConnected && isGrblHAL) {
            void machine.command('gcode', '$#');
        }
    }, [isConnected, isGrblHAL]);

    // ---- positions -----------------------------------------------------------
    const [tls, setTls] = useState<Axes>(EMPTY);
    const [manual, setManual] = useState<Axes>(EMPTY);
    const tlsInit = useRef(false);
    const manualInit = useRef(false);

    // Start from the stored offset if there is one, otherwise from a sensible guess.
    useEffect(() => {
        if (tlsInit.current) return;
        if (isSet(tlsStored)) {
            setTls(tlsStored!);
            tlsInit.current = true;
        } else if (mpos) {
            setTls({ x: round(mpos.x), y: round(mpos.y), z: 0 });
            tlsInit.current = true;
        }
    }, [tlsStored, mpos]);

    useEffect(() => {
        if (manualInit.current) return;
        if (isSet(manualStored)) {
            setManual(manualStored!);
            manualInit.current = true;
            return;
        }
        const def = defaultToolChangePosition(eeprom);
        if (def) {
            setManual({ ...def, z: 0 });
            manualInit.current = true;
        }
    }, [manualStored, eeprom]);

    const fromCurrent = (setter: (a: Axes) => void) => () => {
        if (mpos) {
            setter({ x: round(mpos.x), y: round(mpos.y), z: round(mpos.z) });
        }
    };

    const zError = (pos: Axes) =>
        pos.z > 0 ? 'Z must be 0 or negative (machine coordinates).' : null;

    const storeOffset = (p: 8 | 9, pos: Axes) => {
        if (!canAct) return;
        void machine.command('gcode', [
            `G21 G10 L2 P${p} X${round(pos.x)} Y${round(pos.y)} Z${round(pos.z)}`,
            '$#',
        ]);
    };

    const goTo = (pos: Axes) => {
        if (!canAct) return;
        const lines = [
            `G53 G21 G0 Z${retractZ(eeprom)}`,
            `G53 G21 G0 X${round(pos.x)} Y${round(pos.y)}`,
        ];
        if (pos.z !== 0) lines.push(`G53 G21 G0 Z${round(pos.z)}`);
        void machine.command('gcode', lines);
    };

    const home = () => {
        if (isConnected && isGrblHAL && isIdle) {
            void machine.command('homing');
        }
    };

    const tlsDone = isSet(tlsStored) && axesMatch(tlsStored, tls);
    const manualDone = isSet(manualStored) && axesMatch(manualStored, manual);

    // ---- macro ---------------------------------------------------------------
    const [config, setConfig] = useState<MacroConfig>(() => parseMacroDefaults());
    const configErrors = useMemo(() => validateMacroConfig(config), [config]);
    const [upload, setUpload] = useState<UploadState>({ status: 'idle' });
    const uploadTimer = useRef<number | null>(null);

    useEffect(() => {
        const clearTimer = () => {
            if (uploadTimer.current !== null) {
                window.clearTimeout(uploadTimer.current);
                uploadTimer.current = null;
            }
        };
        const finish = (next: UploadState) => {
            clearTimer();
            setUpload((prev) => (prev.status === 'idle' ? prev : next));
            void machine.setBusy(false);
        };
        const offs = [
            machine.addListener('ymodem:start', () =>
                setUpload((prev) =>
                    prev.status === 'idle' ? prev : { status: 'uploading', progress: 0 },
                ),
            ),
            machine.addListener('ymodem:progress', (progress: unknown) =>
                setUpload((prev) =>
                    prev.status === 'uploading'
                        ? { status: 'uploading', progress: Number(progress) || 0 }
                        : prev,
                ),
            ),
            machine.addListener('ymodem:complete', () => finish({ status: 'done' })),
            machine.addListener('ymodem:error', (err: unknown) =>
                finish({ status: 'error', message: String(err) }),
            ),
        ];
        return () => {
            clearTimer();
            offs.forEach((off) => off());
        };
    }, []);

    const uploadMacro = () => {
        if (!canAct) return;
        let content: string;
        try {
            content = buildMacro(config);
        } catch (err) {
            setUpload({ status: 'error', message: (err as Error).message });
            return;
        }
        setUpload({ status: 'uploading', progress: 0 });
        void machine.setBusy(true, `Uploading ${MACRO_FILENAME}`);
        void machine.command('ymodem:uploadFiles', [
            { name: MACRO_FILENAME, content, size: content.length },
        ]);
        uploadTimer.current = window.setTimeout(() => {
            setUpload({
                status: 'error',
                message: 'No response from the controller. Check the SD card and try again.',
            });
            void machine.setBusy(false);
        }, UPLOAD_TIMEOUT_MS);
    };

    const enableMacroHandling = () => {
        if (!canAct) return;
        void machine.command('gcode', ['$675=3', '$$']);
    };

    // ---- wizard --------------------------------------------------------------
    const [step, setStep] = useState(0);
    const stepComplete = [
        ready,
        tlsDone,
        manualDone,
        upload.status === 'done',
        tcMode === '3',
        true,
    ];
    // Furthest step reachable: every step before it must be complete.
    const reachable = stepComplete.findIndex((done) => !done);
    const maxStep = reachable === -1 ? STEP_TITLES.length - 1 : reachable;

    // Losing homing (alarm, reset, reconnect) sends the user back to the start.
    useEffect(() => {
        if (!ready) setStep(0);
    }, [ready]);

    const goToStep = (i: number) => {
        if (i <= maxStep) setStep(i);
    };

    const notReadyBanner = !canAct && step > 0 && (
        <p className="banner banner--warn">
            {ready
                ? `Machine must be Idle to continue (currently ${activeState || 'unknown'}).`
                : 'The machine needs to be homed before continuing.'}
        </p>
    );

    const renderStep = () => {
        switch (step) {
            case 0:
                return (
                    <>
                        <p>
                            This wizard sets up <code>tc.macro</code> so grblHAL runs a guided manual
                            tool change with your tool length sensor whenever a program calls{' '}
                            <code>M6</code>. You will:
                        </p>
                        <ol>
                            <li>Store the sensor location (G59.3)</li>
                            <li>Store the manual tool change position (G59.2)</li>
                            <li>Upload a configured <code>tc.macro</code> to the SD card</li>
                            <li>Turn on tool change macro handling (<code>$675=3</code>)</li>
                        </ol>
                        <h3>Before you start</h3>
                        <ul className="checks">
                            <Check ok={!!isConnected}>Controller connected</Check>
                            <Check ok={!!isConnected && isGrblHAL}>grblHAL firmware</Check>
                            <Check ok={!!isConnected && isIdle}>
                                Machine idle{activeState ? ` (${activeState})` : ''}
                            </Check>
                            <Check ok={!!hasHomed}>Machine homed</Check>
                        </ul>
                        {!hasHomed && (
                            <div className="actions">
                                <button
                                    type="button"
                                    className="primary"
                                    disabled={!isConnected || !isGrblHAL || !isIdle}
                                    onClick={home}
                                >
                                    Home machine
                                </button>
                                <span className="hint">
                                    Positions are stored in machine coordinates, so homing is required.
                                </span>
                            </div>
                        )}
                    </>
                );
            case 1:
                return (
                    <>
                        <p>
                            Jog so the spindle is centred over the tool length sensor. Z is the
                            machine height probing starts from. It must clear the sensor with your
                            longest tool. Use 0 to start probing from safe Z.
                        </p>
                        <PositionFields
                            value={tls}
                            onChange={setTls}
                            onUseCurrent={fromCurrent(setTls)}
                            zHint="Tip: jog down to just above the sensor with your longest tool, then Use current position."
                            disabled={!canAct}
                        />
                        {zError(tls) && <p className="error">{zError(tls)}</p>}
                        <p className="hint">Stored: {fmt(tlsStored)}</p>
                        <div className="actions">
                            <button
                                type="button"
                                className="primary"
                                disabled={!canAct || !!zError(tls)}
                                onClick={() => storeOffset(9, tls)}
                            >
                                Set sensor location
                            </button>
                            <button type="button" disabled={!canAct || !isSet(tls)} onClick={() => goTo(tls)}>
                                Go to
                            </button>
                            {tlsDone && <span className="ok">Sensor location stored.</span>}
                        </div>
                    </>
                );
            case 2:
                return (
                    <>
                        <p>
                            This is where the machine parks so you can swap tools. Z is the machine
                            height to swap at. Use 0 to stay at safe Z.
                        </p>
                        <PositionFields
                            value={manual}
                            onChange={setManual}
                            onUseCurrent={fromCurrent(setManual)}
                            zHint="The default X/Y is toward the front of the machine for easy access."
                            disabled={!canAct}
                        />
                        {zError(manual) && <p className="error">{zError(manual)}</p>}
                        <p className="hint">Stored: {fmt(manualStored)}</p>
                        <div className="actions">
                            <button
                                type="button"
                                className="primary"
                                disabled={!canAct || !!zError(manual)}
                                onClick={() => storeOffset(8, manual)}
                            >
                                Set change position
                            </button>
                            <button type="button" disabled={!canAct || !isSet(manual)} onClick={() => goTo(manual)}>
                                Go to
                            </button>
                            {manualDone && <span className="ok">Tool change position stored.</span>}
                        </div>
                    </>
                );
            case 3:
                return (
                    <>
                        <p>
                            Check the probing settings, then upload <code>{MACRO_FILENAME}</code> to the
                            root of the controller SD card. Any existing file with that name is replaced.
                        </p>
                        <div className="form">
                            {MACRO_FIELDS.map(({ key, label, help }) => (
                                <label key={key}>
                                    {label}
                                    <input
                                        type="number"
                                        value={Number.isFinite(config[key]) ? config[key] : ''}
                                        disabled={upload.status === 'uploading'}
                                        onChange={(e) => {
                                            setConfig({ ...config, [key]: Number(e.target.value) });
                                            if (upload.status !== 'uploading') {
                                                setUpload({ status: 'idle' });
                                            }
                                        }}
                                    />
                                    {help && <small>{help}</small>}
                                </label>
                            ))}
                        </div>
                        {tls.z !== 0 && tls.z > config.safe_z && (
                            <p className="warn">
                                The sensor start Z ({tls.z}) is above safe Z ({config.safe_z}).
                                Probing will start higher than travel height.
                            </p>
                        )}
                        {configErrors.length > 0 && (
                            <ul className="error">
                                {configErrors.map((e) => (
                                    <li key={e}>{e}</li>
                                ))}
                            </ul>
                        )}
                        <div className="actions">
                            <button
                                type="button"
                                className="primary"
                                disabled={!canAct || configErrors.length > 0 || upload.status === 'uploading'}
                                onClick={uploadMacro}
                            >
                                Upload to SD card
                            </button>
                            {upload.status === 'uploading' && (
                                <span>
                                    Uploading… {Math.round(upload.progress)}%
                                    <progress max={100} value={upload.progress} />
                                </span>
                            )}
                            {upload.status === 'done' && <span className="ok">Uploaded {MACRO_FILENAME}.</span>}
                            {upload.status === 'error' && <span className="error">Upload failed: {upload.message}</span>}
                        </div>
                    </>
                );
            case 4:
                return (
                    <>
                        <p>
                            <code>$675=3</code> makes grblHAL run <code>tc.macro</code> on every M6
                            (including <code>M6 T0</code>) and fail the M6 if the file is missing.
                        </p>
                        <p>
                            Current value: <strong>{tcMode ?? 'unknown'}</strong>
                        </p>
                        <div className="actions">
                            <button
                                type="button"
                                className="primary"
                                disabled={!canAct || tcMode === '3'}
                                onClick={enableMacroHandling}
                            >
                                Set $675=3
                            </button>
                            {tcMode === '3' && <span className="ok">Tool change macro enabled.</span>}
                        </div>
                    </>
                );
            default:
                return (
                    <>
                        <p className="ok">Manual tool change is set up.</p>
                        <dl className="status">
                            <dt>Sensor (G59.3)</dt>
                            <dd>{fmt(tlsStored)}</dd>
                            <dt>Change position (G59.2)</dt>
                            <dd>{fmt(manualStored)}</dd>
                            <dt>Macro</dt>
                            <dd>{MACRO_FILENAME} on SD card</dd>
                            <dt>$675</dt>
                            <dd>{tcMode}</dd>
                        </dl>
                        <h3>Using it</h3>
                        <ol>
                            <li>Home the machine and zero work Z with the first tool.</li>
                            <li>
                                The first M6 measures that tool as the length reference, then each
                                new tool is measured and offset from it.
                            </li>
                            <li>
                                If a tool change is interrupted, check which tool is in the spindle
                                before retrying. See the notes at the top of <code>tc.macro</code>.
                            </li>
                        </ol>
                    </>
                );
        }
    };

    const showJog = step === 1 || step === 2;

    return (
        <main className="app">
            <header className="app__header">
                <h1>grblHAL Manual Tool Change Setup</h1>
                <Stepper
                    titles={STEP_TITLES}
                    current={step}
                    complete={stepComplete}
                    maxStep={maxStep}
                    onSelect={goToStep}
                />
            </header>

            <div className={showJog ? 'layout' : 'layout layout--single'}>
                <section className="card">
                    <h2>
                        Step {step + 1}: {STEP_TITLES[step]}
                    </h2>
                    {notReadyBanner}
                    {renderStep()}
                    <footer className="nav">
                        <button type="button" disabled={step === 0} onClick={() => setStep(step - 1)}>
                            Back
                        </button>
                        {step < STEP_TITLES.length - 1 && (
                            <button
                                type="button"
                                className="primary"
                                disabled={!stepComplete[step] || !ready}
                                onClick={() => setStep(step + 1)}
                            >
                                Next
                            </button>
                        )}
                    </footer>
                </section>

                {showJog && (
                    <aside className="card layout__jog">
                        <h2>Jog</h2>
                        <p className="hint mono">{mpos ? fmt(mpos) : 'Position unknown'}</p>
                        <JogPad disabled={!canAct} />
                    </aside>
                )}
            </div>
        </main>
    );
};

export default App;
