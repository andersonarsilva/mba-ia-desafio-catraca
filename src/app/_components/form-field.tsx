interface FormFieldProps {
  name: string;
  label: string;
  type: "text" | "email" | "password" | "datetime-local";
  autoComplete: string;
  inputMode?: "numeric" | "decimal";
  defaultValue?: string;
  error?: string;
}

export function FormField({ name, label, type, autoComplete, inputMode, defaultValue, error }: FormFieldProps) {
  const errorId = `${name}-error`;
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        type={type}
        autoComplete={autoComplete}
        inputMode={inputMode}
        defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
      />
      {error ? (
        <p id={errorId} className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
