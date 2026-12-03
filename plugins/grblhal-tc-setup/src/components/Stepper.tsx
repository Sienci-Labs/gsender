type Props = {
    titles: string[];
    current: number;
    complete: boolean[];
    maxStep: number;
    onSelect: (index: number) => void;
};

// Wizard progress bar. Steps past the first incomplete one can't be selected.
const Stepper = ({ titles, current, complete, maxStep, onSelect }: Props) => (
    <ol className="stepper">
        {titles.map((title, i) => {
            const classes = ['stepper__item'];
            if (i === current) classes.push('stepper__item--current');
            if (complete[i] && i !== titles.length - 1) classes.push('stepper__item--done');
            return (
                <li key={title} className={classes.join(' ')}>
                    <button type="button" disabled={i > maxStep} onClick={() => onSelect(i)}>
                        <span className="stepper__badge">
                            {complete[i] && i !== titles.length - 1 ? '✓' : i + 1}
                        </span>
                        <span className="stepper__title">{title}</span>
                    </button>
                </li>
            );
        })}
    </ol>
);

export default Stepper;
