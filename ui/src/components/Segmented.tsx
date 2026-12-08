/** One choice from a few, as a row of joined boxes; native radios underneath for keyboard and screen readers. */
export function Segmented<T extends string>({
  name,
  legend,
  options,
  value,
  onChange,
  label = (o) => o,
}: {
  name: string;
  legend: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  label?: (option: T) => string;
}) {
  return (
    <fieldset className="segmented">
      <legend className="ink-legend">{legend}</legend>
      <div className="segments">
        {options.map((option) => (
          <label key={option} data-selected={option === value}>
            <input
              type="radio"
              name={name}
              value={option}
              checked={option === value}
              onChange={() => onChange(option)}
            />
            {label(option)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
