import { useId, type CSSProperties, type ReactNode } from 'react';
import './Segmented.css';

interface Option<T> {
  value: T;
  label: ReactNode;
  /** Nom accessible, si le libellé visible ne suffit pas. */
  name?: string;
}

interface SegmentedProps<T> {
  legend: string;
  hideLegend?: boolean;
  options: readonly Option<T>[];
  value: T;
  isSame?: (a: T, b: T) => boolean;
  onChange: (value: T) => void;
}

/** Choix exclusif, avec un curseur qui glisse d'une option à l'autre. */
export function Segmented<T>({
  legend,
  hideLegend,
  options,
  value,
  isSame = Object.is,
  onChange,
}: SegmentedProps<T>) {
  const name = useId();
  const index = options.findIndex((option) => isSame(option.value, value));
  return (
    <fieldset className="segmented">
      <legend className={hideLegend ? 'visually-hidden' : 'segmented__legend'}>{legend}</legend>
      <div
        className="segmented__track"
        style={{ '--count': options.length, '--index': Math.max(index, 0) } as CSSProperties}
      >
        {index >= 0 && <span className="segmented__thumb" />}
        {options.map((option, i) => (
          <label key={i}>
            <input
              type="radio"
              name={name}
              checked={i === index}
              aria-label={option.name}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
