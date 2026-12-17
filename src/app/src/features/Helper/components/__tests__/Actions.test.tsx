import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { WizardActionButtonContext } from '../ActionButtonContext';
import Actions from '../Actions';

const mockCommand = jest.fn();
const mockSetIsLoading = jest.fn();

jest.mock('app/lib/controller', () => ({
    __esModule: true,
    default: { command: (...args: unknown[]) => mockCommand(...args) },
}));

jest.mock('app/i18n', () => ({
    useAppTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('react-redux', () => ({
    useSelector: () => 'Idle',
}));

jest.mock('app/features/Helper/context', () => ({
    useWizardAPI: () => ({
        markActionAsComplete: jest.fn(),
        completeSubStep: jest.fn(),
        setIsLoading: mockSetIsLoading,
        setResumingJob: jest.fn(),
    }),
    useWizardContext: () => ({
        isLoading: false,
        steps: [{ substeps: [{}, {}] }],
    }),
}));

const actions = [{ label: 'Probe Z', gcodeLines: ['G38.2 Z-10 F100'] }];

describe('wizard Actions Run button', () => {
    beforeEach(() => jest.clearAllMocks());

    it('is a plain click button without a host-provided button', () => {
        render(<Actions actions={actions} stepIndex={0} substepIndex={0} />);

        fireEvent.click(screen.getByRole('button'));
        expect(mockCommand).toHaveBeenCalledWith('wizard:step', 0, 0);
        expect(mockCommand).toHaveBeenCalledWith(
            'gcode',
            actions[0].gcodeLines,
        );
    });

    it('renders the provided button and runs only when it activates', () => {
        const Stub = ({
            onActivate,
            children,
        }: {
            onActivate: () => void;
            children: ReactNode;
        }) => (
            <div>
                <span data-testid="stub">{children}</span>
                <button type="button" onClick={onActivate}>
                    activate
                </button>
            </div>
        );

        render(
            <WizardActionButtonContext.Provider value={Stub}>
                <Actions actions={actions} stepIndex={0} substepIndex={0} />
            </WizardActionButtonContext.Provider>,
        );

        expect(screen.getByTestId('stub')).toHaveTextContent(
            'helper:wizard.run',
        );
        expect(mockCommand).not.toHaveBeenCalled();

        fireEvent.click(screen.getByText('activate'));
        expect(mockCommand).toHaveBeenCalledWith('wizard:step', 0, 0);
        expect(mockCommand).toHaveBeenCalledWith(
            'gcode',
            actions[0].gcodeLines,
        );
    });
});
