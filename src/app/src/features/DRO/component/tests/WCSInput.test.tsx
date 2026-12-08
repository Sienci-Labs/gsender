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
        expect(input.value).toBe('150.000');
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

    it('typing "=" over the whole value replaces it', () => {
        const { input, movementHandler } = setup('150.00');
        fireEvent.focus(input);
        // selecting everything and typing "=" leaves just "=" in the field
        fireEvent.change(input, { target: { value: '=' } });
        expect(input.value).toBe('= ');
        fireEvent.change(input, { target: { value: '= 50+100' } });
        expect(input.value).toBe('= 50 + 100');
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(movementHandler).toHaveBeenCalledWith(150, 'x');
    });

    it('typing "=" after the value keeps it', () => {
        const { input } = setup('165.59');
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '165.59=' } });
        expect(input.value).toBe('= 165.59');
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

    it('leaves position limits to the controller', () => {
        const { input, movementHandler } = setup();
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '=999*999' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(movementHandler).toHaveBeenCalledWith(998001, 'x');
    });

    it('does not send a result that would print in exponent form', () => {
        const { input, movementHandler } = setup();
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '=10^21' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(movementHandler).not.toHaveBeenCalled();
        expect(input.getAttribute('aria-invalid')).toBe('true');
    });

    it('rounds to the displayed decimals before sending', () => {
        const { input, movementHandler } = setup('0.00');
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '12.3456' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(movementHandler).toHaveBeenCalledWith(12.35, 'x');
        expect(input.value).toBe('12.35');
    });

    it('rounds formula results to the displayed decimals too', () => {
        const { input, movementHandler } = setup('0.000');
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '=10/3' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(movementHandler).toHaveBeenCalledWith(3.333, 'x');
        expect(input.value).toBe('3.333');
    });

    it('does not send a plain number the controller cannot report', () => {
        const { input, movementHandler } = setup('0.00');
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '1145384810510000' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(movementHandler).not.toHaveBeenCalled();
        expect(input.value).toBe('1145384810510000');
        expect(input.getAttribute('aria-invalid')).toBe('true');
        expect(input.title).toContain('Too large');
    });

    it('does not send a formula result the controller cannot report', () => {
        const { input, movementHandler } = setup('0.00');
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '=2^40' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(movementHandler).not.toHaveBeenCalled();
        expect(input.title).toContain('Too large');
    });

    it('sends the largest value the controller can report', () => {
        const { input, movementHandler } = setup('0.00');
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '4294967295' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(movementHandler).toHaveBeenCalledWith(4294967295, 'x');
    });

    it('clicking away cancels the edit without sending', () => {
        const { input, movementHandler } = setup('5.00');
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '1145384810510000' } });
        fireEvent.blur(input);
        expect(movementHandler).not.toHaveBeenCalled();
        expect(input.value).toBe('5.00');
    });

    it('clicking away cancels a formula without sending', () => {
        const { input, movementHandler } = setup('5.00');
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '=50+100' } });
        fireEvent.blur(input);
        expect(movementHandler).not.toHaveBeenCalled();
        expect(input.value).toBe('5.00');
    });

    it('does not set a position that would put work zero off the machine', () => {
        const movementHandler = jest.fn();
        render(
            <WCSInput
                value="0.00"
                axis="X"
                movementHandler={movementHandler}
                range={{ min: -300, max: 950 }}
            />,
        );
        const input = screen.getByTestId('wcs-input-X') as HTMLInputElement;
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '=1000 - 20' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(movementHandler).not.toHaveBeenCalled();
        expect(input.getAttribute('aria-invalid')).toBe('true');
        expect(input.title).toBe(
            'Outside machine travel: use -300.00 to 950.00',
        );

        fireEvent.change(input, { target: { value: '950' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(movementHandler).toHaveBeenCalledWith(950, 'X');
    });

    it('arrow keys and the wheel nudge a number without sending it', () => {
        const { input, movementHandler } = setup('12.30');
        input.focus();
        fireEvent.focus(input);
        fireEvent.keyDown(input, { key: 'ArrowUp' });
        expect(input.value).toBe('13.30');
        fireEvent.keyDown(input, { key: 'ArrowDown' });
        fireEvent.keyDown(input, { key: 'ArrowDown' });
        expect(input.value).toBe('11.30');
        fireEvent.wheel(input, { deltaY: -100 });
        expect(input.value).toBe('12.30');
        expect(movementHandler).not.toHaveBeenCalled();
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(movementHandler).toHaveBeenCalledWith(12.3, 'x');
    });

    it('arrow keys leave a formula alone', () => {
        const { input } = setup('12.30');
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '=5+1' } });
        fireEvent.keyDown(input, { key: 'ArrowUp' });
        expect(input.value).toBe('= 5 + 1');
    });
});
