import { fireEvent, render, screen } from '@testing-library/react';
import { WCSInput } from 'app/features/DRO/component/WCSInput';

jest.mock('@posthog/react', () => ({ usePostHog: () => null }));

function setup(value = '1.000') {
    const movementHandler = jest.fn();
    render(
        <WCSInput value={value} axis="x" movementHandler={movementHandler} />,
    );
    const input = screen.getByTestId('wcs-input-x') as HTMLInputElement;
    return { input, movementHandler };
}

describe('WCSInput', () => {
    it('sets the offset from a plain number', () => {
        const { input, movementHandler } = setup();
        fireEvent.change(input, { target: { value: '25' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(movementHandler).toHaveBeenCalledWith(25, 'x');
    });

    it('evaluates a formula starting with "="', () => {
        const { input, movementHandler } = setup();
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '=50 + 100' } });
        expect(input.value).toBe('= 50 + 100');
        expect(input.className).toContain('text-orange-400');
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(movementHandler).toHaveBeenCalledWith(150, 'x');
        expect(input.value).toBe('150');
    });

    it('keeps an invalid formula and does not move', () => {
        const { input, movementHandler } = setup();
        fireEvent.change(input, { target: { value: '=50 +' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(movementHandler).not.toHaveBeenCalled();
        expect(input.value).toBe('= 50 + ');
        expect(input.getAttribute('aria-invalid')).toBe('true');
    });

    it('does not send NaN for non-numeric text', () => {
        const { input, movementHandler } = setup();
        fireEvent.change(input, { target: { value: 'abc' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(movementHandler).not.toHaveBeenCalled();
        expect(input.value).toBe('1.000');
    });

    it('cancels on blur', () => {
        const { input, movementHandler } = setup();
        fireEvent.change(input, { target: { value: '=2*3' } });
        fireEvent.blur(input);
        expect(movementHandler).not.toHaveBeenCalled();
        expect(input.value).toBe('1.000');
    });

    it('typing "=" over the whole value starts a formula from it', () => {
        const { input, movementHandler } = setup('165.59');
        fireEvent.focus(input);
        // selecting everything and typing "=" leaves just "=" in the field
        fireEvent.change(input, { target: { value: '=' } });
        expect(input.value).toBe('= 165.59');
        fireEvent.change(input, { target: { value: '= 165.59 + 10' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(movementHandler).toHaveBeenCalledWith(175.59, 'x');
    });

    it('typing "=" over part of the value behaves normally', () => {
        const { input } = setup('165.59');
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '=.59' } });
        expect(input.value).toBe('= .59');
    });

    it('typing "=" into an empty field starts an empty formula', () => {
        const { input } = setup('165.59');
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '' } });
        fireEvent.change(input, { target: { value: '=' } });
        expect(input.value).toBe('= ');
    });

    it('an operator typed into a number starts a formula', () => {
        const { input, movementHandler } = setup('165.59');
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '165.59+' } });
        expect(input.value).toBe('= 165.59 + ');
        expect(input.className).toContain('text-orange-400');
        fireEvent.change(input, { target: { value: '= 165.59+10' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(movementHandler).toHaveBeenCalledWith(175.59, 'x');
    });

    it('a leading minus stays a plain number', () => {
        const { input, movementHandler } = setup('165.59');
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '-' } });
        expect(input.value).toBe('-');
        fireEvent.change(input, { target: { value: '-5' } });
        expect(input.value).toBe('-5');
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(movementHandler).toHaveBeenCalledWith(-5, 'x');
    });
});
