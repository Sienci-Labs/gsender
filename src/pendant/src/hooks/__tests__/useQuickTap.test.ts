import { act, renderHook } from '@testing-library/react';
import { isQuickTap, setQuickTap, useQuickTap } from '../useQuickTap';

describe('useQuickTap', () => {
    afterEach(() => setQuickTap(false));

    it('starts off and is shared between hooks', () => {
        const a = renderHook(() => useQuickTap());
        const b = renderHook(() => useQuickTap());
        expect(a.result.current[0]).toBe(false);

        act(() => a.result.current[1](true));
        expect(isQuickTap()).toBe(true);
        expect(a.result.current[0]).toBe(true);
        expect(b.result.current[0]).toBe(true);
    });

    it('can be reset from outside React', () => {
        const { result } = renderHook(() => useQuickTap());
        act(() => setQuickTap(true));
        expect(result.current[0]).toBe(true);
        act(() => setQuickTap(false));
        expect(result.current[0]).toBe(false);
    });
});
