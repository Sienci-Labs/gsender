import { render, screen } from '@testing-library/react';
import { changeLanguage } from 'app/i18n';
import RunProgress from '../RunProgress';

let mockReceived = 0;

jest.mock('../../../../hooks/useJobProgress', () => ({
    useJobProgress: () => ({
        displaySent: mockReceived,
        received: mockReceived,
        totalLines: 20,
        progressPercent: mockReceived * 5,
    }),
}));

jest.mock('../../../../hooks/useStartingFromLine', () => ({
    useStartingFromLine: (): number | null => null,
}));

jest.mock('../../../../hooks/useToolTimeline', () => ({
    useToolTimeline: () => [
        { startLine: 0, endLine: 9, label: 'T1', color: 'red' },
        { startLine: 10, endLine: 20, label: 'T2', color: 'blue' },
    ],
}));

afterEach(async () => {
    await changeLanguage('en');
});

it.each([
    ['en', 1, 'Next: T2 in 1 line'],
    ['en', 2, 'Next: T2 in 2 lines'],
    ['de', 2, 'Danach: T2 in 2 Zeilen'],
    ['es', 2, 'Siguiente: T2 en 2 líneas'],
    ['fr', 2, 'Ensuite : T2 dans 2 lignes'],
    ['it', 2, 'Poi: T2 tra 2 righe'],
    ['ru', 1, 'Далее: T2 через 1 строку'],
    ['ru', 2, 'Далее: T2 через 2 строки'],
    ['ru', 5, 'Далее: T2 через 5 строк'],
] as const)(
    'renders the next tool in %s with %i lines left',
    async (language, lines, expected) => {
        await changeLanguage(language);
        mockReceived = 10 - lines;
        render(<RunProgress />);
        const message = screen.getByText('T2').parentElement;
        expect(message).toHaveTextContent(expected);
        expect(message?.querySelector('[aria-hidden="true"]')).toHaveStyle({
            'background-color': 'rgb(0, 0, 255)',
        });
    },
);
