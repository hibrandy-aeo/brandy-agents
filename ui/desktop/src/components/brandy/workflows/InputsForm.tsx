import type { WorkflowInput } from './types';

export const missingInputs = (inputs: WorkflowInput[], values: Record<string, string>) =>
  inputs.filter((input) => !input.optional && !values[input.key]?.trim());

/** Puts the cursor in the first question that still needs an answer. */
export const focusMissing = (form: HTMLElement | null) =>
  requestAnimationFrame(() => form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());

export function InputsForm({
  inputs,
  values,
  onChange,
  showMissing = false,
}: {
  inputs: WorkflowInput[];
  values: Record<string, string>;
  onChange: (values: Record<string, string>) => void;
  showMissing?: boolean;
}) {
  if (inputs.length === 0) return null;
  return (
    <div className="b-fields">
      {inputs.map((input) => {
        const missing = showMissing && missingInputs([input], values).length > 0;
        const field = {
          value: values[input.key] ?? '',
          placeholder: input.placeholder,
          'aria-invalid': missing || undefined,
          onChange: (event: { target: { value: string } }) =>
            onChange({ ...values, [input.key]: event.target.value }),
        };
        return (
          <label key={input.key}>
            <span>
              {input.label}
              {input.optional && <span className="b-dim"> (optional)</span>}
            </span>
            {input.long ? (
              <textarea rows={3} className="b-input b-area" {...field} />
            ) : (
              <input className="b-input" {...field} />
            )}
            {missing && <small className="b-missing">The agents need this to start.</small>}
          </label>
        );
      })}
    </div>
  );
}
