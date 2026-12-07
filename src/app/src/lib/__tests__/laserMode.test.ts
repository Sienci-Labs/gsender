import { LASER_MODE, SPINDLE_MODE } from '../../constants';

const mockStoreGet = jest.fn();
const mockGetState = jest.fn();

jest.mock('../../store', () => ({
    __esModule: true,
    default: { get: (...args: unknown[]) => mockStoreGet(...args) },
}));
jest.mock('../../store/redux', () => ({
    __esModule: true,
    default: { getState: () => mockGetState() },
}));

import { getControllerLaserFlag, isLaserMode } from '../laserMode';

const reduxState = ({
    isConnected = true,
    $32,
}: {
    isConnected?: boolean;
    $32?: string;
}) => ({
    connection: { isConnected },
    controller: {
        settings: { settings: $32 === undefined ? {} : { $32 } },
    },
});

describe('isLaserMode', () => {
    beforeEach(() => {
        mockStoreGet.mockReset();
        mockGetState.mockReset();
    });

    it('follows $32 over the saved mode while connected', () => {
        mockStoreGet.mockReturnValue(SPINDLE_MODE);
        mockGetState.mockReturnValue(reduxState({ $32: '1' }));
        expect(isLaserMode()).toBe(true);

        mockStoreGet.mockReturnValue(LASER_MODE);
        mockGetState.mockReturnValue(reduxState({ $32: '0' }));
        expect(isLaserMode()).toBe(false);
    });

    it('falls back to the saved mode when disconnected', () => {
        mockStoreGet.mockReturnValue(LASER_MODE);
        mockGetState.mockReturnValue(
            reduxState({ isConnected: false, $32: '0' }),
        );
        expect(getControllerLaserFlag()).toBeNull();
        expect(isLaserMode()).toBe(true);
    });

    it('falls back to the saved mode when $32 is not known yet', () => {
        mockStoreGet.mockReturnValue(LASER_MODE);
        mockGetState.mockReturnValue(reduxState({}));
        expect(getControllerLaserFlag()).toBeNull();
        expect(isLaserMode()).toBe(true);
    });
});
