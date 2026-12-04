import { fireEvent, render, screen } from '@testing-library/react';
import { MathUnitInput } from 'app/components/MathUnitInput';

function setup(value = 0) {
    const onValueChange = jest.fn();
    render(
        <MathUnitInput
            units="mm"
            label="X"
            value={value}
            onValueChange={onValueChange}
        />,
    );
    const input = screen.getByRole('textbox') as HTMLInputElement;
    return { input, onValueChange };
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

    it('flags an invalid formula on Enter and reverts it on blur', () => {
        const { input, onValueChange } = setup(7);
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '=5 +' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(onValueChange).not.toHaveBeenCalled();
        expect(input.getAttribute('aria-invalid')).toBe('true');
        fireEvent.blur(input);
        expect(onValueChange).not.toHaveBeenCalled();
        expect(input.value).toBe('7');
    });

    it('typing "=" over the whole value starts a formula from it', () => {
        const { input, onValueChange } = setup(20);
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '=' } });
        expect(input.value).toBe('= 20');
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
});
