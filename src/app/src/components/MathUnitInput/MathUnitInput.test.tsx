import { fireEvent, render, screen } from '@testing-library/react';
import { MathUnitInput } from 'app/components/MathUnitInput';

function setup(value = 0) {
    const onValueChange = jest.fn();
    const onValidityChange = jest.fn();
    render(
        <MathUnitInput
            units="mm"
            label="X"
            value={value}
            onValueChange={onValueChange}
            onValidityChange={onValidityChange}
        />,
    );
    const input = screen.getByRole('textbox') as HTMLInputElement;
    return { input, onValueChange, onValidityChange };
}

describe('MathUnitInput', () => {
    it('commits plain numbers on blur', () => {
        const { input, onValueChange } = setup();
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '12.5' } });
        fireEvent.blur(input);
        expect(onValueChange).toHaveBeenCalledWith(12.5);
    });

    it('styles a leading "=" as a formula and evaluates on Enter', () => {
        const { input, onValueChange } = setup();
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '=50 + 100' } });
        expect(input.value).toBe('= 50 + 100');
        expect(input.className).toContain('text-orange-400');
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(onValueChange).toHaveBeenCalledWith(150);
        expect(input.value).toBe('150');
        expect(input.className).not.toContain('text-orange-400');
    });

    it('evaluates a formula on blur', () => {
        const { input, onValueChange } = setup();
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '=(10-4)/2' } });
        fireEvent.blur(input);
        expect(onValueChange).toHaveBeenCalledWith(3);
    });

    it('keeps an invalid formula in red on blur until Escape', () => {
        const { input, onValueChange, onValidityChange } = setup(7);
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '=5 +' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(onValueChange).not.toHaveBeenCalled();
        expect(input.getAttribute('aria-invalid')).toBe('true');
        fireEvent.blur(input);
        expect(onValueChange).not.toHaveBeenCalled();
        expect(input.value).toBe('= 5 + ');
        expect(onValidityChange).toHaveBeenLastCalledWith(false);
        fireEvent.focus(input);
        fireEvent.keyDown(input, { key: 'Escape' });
        expect(input.value).toBe('7');
        expect(onValidityChange).toHaveBeenLastCalledWith(true);
    });

    it('typing "=" over the whole value replaces it', () => {
        const { input, onValueChange } = setup(20);
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '=' } });
        expect(input.value).toBe('= ');
        fireEvent.change(input, { target: { value: '=20 / 3' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(onValueChange).toHaveBeenCalledWith(6.667);
    });

    it('an operator typed into a number starts a formula', () => {
        const { input, onValueChange } = setup(20);
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '20*' } });
        expect(input.value).toBe('= 20 * ');
        fireEvent.change(input, { target: { value: '= 20*2' } });
        fireEvent.blur(input);
        expect(onValueChange).toHaveBeenCalledWith(40);
    });

    it('leaves position limits to the controller', () => {
        const { input, onValueChange } = setup();
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '=-999*999' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(onValueChange).toHaveBeenCalledWith(-998001);
    });

    it('keeps a formula result the controller cannot report red', () => {
        const { input, onValueChange, onValidityChange } = setup();
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '=10^21' } });
        fireEvent.blur(input);
        expect(onValueChange).not.toHaveBeenCalled();
        expect(input.getAttribute('aria-invalid')).toBe('true');
        expect(onValidityChange).toHaveBeenLastCalledWith(false);
    });

    it('keeps a plain number the controller cannot report red', () => {
        const { input, onValueChange, onValidityChange } = setup();
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '1145384810510000' } });
        fireEvent.blur(input);
        expect(onValueChange).not.toHaveBeenCalled();
        expect(input.value).toBe('1145384810510000');
        expect(input.title).toContain('Too large');
        expect(onValidityChange).toHaveBeenLastCalledWith(false);
    });

    it('keeps a value off the machine red', () => {
        const onValueChange = jest.fn();
        const onValidityChange = jest.fn();
        render(
            <MathUnitInput
                units="mm"
                label="X"
                value={0}
                onValueChange={onValueChange}
                onValidityChange={onValidityChange}
                range={{ min: -850, max: 400 }}
            />,
        );
        const input = screen.getByRole('textbox') as HTMLInputElement;
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '500' } });
        fireEvent.blur(input);
        expect(onValueChange).not.toHaveBeenCalled();
        expect(input.title).toBe(
            'Outside machine travel: use -850.00 to 400.00',
        );
        expect(onValidityChange).toHaveBeenLastCalledWith(false);
    });

    it('arrow keys nudge the value, committed on Enter', () => {
        const { input, onValueChange } = setup(20);
        fireEvent.focus(input);
        fireEvent.keyDown(input, { key: 'ArrowUp' });
        fireEvent.keyDown(input, { key: 'ArrowUp' });
        expect(input.value).toBe('22');
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(onValueChange).toHaveBeenCalledWith(22);
    });
});
