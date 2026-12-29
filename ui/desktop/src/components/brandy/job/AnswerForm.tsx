import { useState, type FormEvent, type ReactNode } from 'react';
import { Btn, Field } from '../ui';

interface Option {
  const: string;
  title?: string;
}

interface Property {
  type?: string;
  title?: string;
  description?: string;
  default?: unknown;
  enum?: string[];
  oneOf?: Option[];
  items?: { enum?: string[]; anyOf?: Option[] };
  format?: string;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
}

export interface AnswerSchema {
  properties?: Record<string, Property>;
  required?: string[];
}

type Control = HTMLInputElement | HTMLSelectElement;

const INPUT_TYPES: Record<string, string> = {
  email: 'email',
  uri: 'url',
  date: 'date',
  'date-time': 'datetime-local',
};

const labelOf = (key: string, { title }: Property) =>
  title ?? key.replace(/[_-]+/g, ' ').replace(/^./, (first) => first.toUpperCase());

const optionsOf = (values?: string[], titled?: Option[]): Option[] =>
  titled ?? values?.map((value) => ({ const: value })) ?? [];

const isNumber = ({ type }: Property) => type === 'number' || type === 'integer';

function firstValue({ type, default: value }: Property): unknown {
  if (value !== undefined && value !== null) return value;
  if (type === 'boolean') return false;
  return type === 'array' ? [] : '';
}

function toAnswer(property: Property, value: unknown): unknown {
  if (value === '') return undefined;
  if (isNumber(property)) return Number(value);
  if (property.format === 'date-time') return new Date(String(value)).toISOString();
  return value;
}

/** The questions a connected tool asks in the middle of its work. */
export function AnswerForm({
  schema,
  onAnswer,
  children,
}: {
  schema: AnswerSchema;
  onAnswer: (answer: Record<string, unknown>) => void;
  children: ReactNode;
}) {
  const required = new Set(schema.required);
  const properties = Object.entries(schema.properties ?? {}).sort(
    ([a], [b]) => Number(required.has(b)) - Number(required.has(a))
  );
  const [values, setValues] = useState<Record<string, unknown>>(() =>
    Object.fromEntries(properties.map(([key, property]) => [key, firstValue(property)]))
  );
  const [problems, setProblems] = useState<Record<string, string>>({});

  const set = (key: string, value: unknown) => {
    setValues((now) => ({ ...now, [key]: value }));
    setProblems(({ [key]: _solved, ...others }) => others);
  };

  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const wrong = [...event.currentTarget.elements].filter(
      (control): control is Control =>
        (control instanceof HTMLInputElement || control instanceof HTMLSelectElement) &&
        !control.validity.valid
    );
    if (wrong.length > 0) {
      setProblems(
        Object.fromEntries(wrong.map(({ name, validationMessage }) => [name, validationMessage]))
      );
      wrong[0].focus();
      return;
    }
    const answers = properties
      .map(([key, property]) => [key, toAnswer(property, values[key])] as const)
      .filter(([, value]) => value !== undefined);
    onAnswer(Object.fromEntries(answers));
  };

  return (
    <form className="b-form" noValidate onSubmit={send}>
      {properties.map(([key, property]) => {
        const label = `${labelOf(key, property)}${required.has(key) ? '' : ' (optional)'}`;
        const problem = problems[key];

        if (property.type === 'boolean') {
          return (
            <label key={key} className="b-check">
              <input
                type="checkbox"
                name={key}
                checked={values[key] === true}
                onChange={(e) => set(key, e.target.checked)}
              />
              <span>{property.description ?? labelOf(key, property)}</span>
            </label>
          );
        }

        if (property.type === 'array') {
          const picked = values[key] as string[];
          return (
            <fieldset key={key} className="b-fieldset">
              <legend>{label}</legend>
              {optionsOf(property.items?.enum, property.items?.anyOf).map((option) => (
                <label key={option.const} className="b-check">
                  <input
                    type="checkbox"
                    checked={picked.includes(option.const)}
                    onChange={(e) =>
                      set(
                        key,
                        e.target.checked
                          ? [...picked, option.const]
                          : picked.filter((value) => value !== option.const)
                      )
                    }
                  />
                  <span>{option.title ?? option.const}</span>
                </label>
              ))}
            </fieldset>
          );
        }

        const options = optionsOf(property.enum, property.oneOf);
        const shared = {
          name: key,
          className: 'b-input',
          value: String(values[key]),
          required: required.has(key),
          'aria-invalid': !!problem,
          onChange: (e: { target: Control }) => set(key, e.target.value),
        };
        return (
          <Field
            key={key}
            label={label}
            help={problem ? <span role="alert">{problem}</span> : property.description}
          >
            {options.length > 0 ? (
              <select {...shared}>
                <option value="">Choose one</option>
                {options.map((option) => (
                  <option key={option.const} value={option.const}>
                    {option.title ?? option.const}
                  </option>
                ))}
              </select>
            ) : (
              <input
                {...shared}
                type={
                  isNumber(property) ? 'number' : (INPUT_TYPES[property.format ?? ''] ?? 'text')
                }
                step={property.type === 'number' ? 'any' : undefined}
                min={property.minimum}
                max={property.maximum}
                minLength={property.minLength}
                maxLength={property.maxLength}
              />
            )}
          </Field>
        );
      })}
      <div className="b-act">
        <Btn type="submit" look="primary">
          Send answer
        </Btn>
        {children}
      </div>
    </form>
  );
}
