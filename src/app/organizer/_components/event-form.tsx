import { FormField } from "@/app/_components/form-field";
import type { EventFieldErrors, EventFormValues } from "@/server/events/validation";

interface EventFormProps {
  action: string;
  submitLabel: string;
  values: Partial<EventFormValues>;
  errors: EventFieldErrors & { form?: string };
}

export function EventForm({ action, submitLabel, values, errors }: EventFormProps) {
  return (
    <form method="post" action={action} noValidate className="event-form">
      <FormField name="name" label="Nome" type="text" autoComplete="off" defaultValue={values.name} error={errors.name} />
      <FormField
        name="startsAt"
        label="Data e hora de início"
        type="datetime-local"
        autoComplete="off"
        defaultValue={values.startsAt}
        error={errors.startsAt}
      />
      <FormField name="venue" label="Local" type="text" autoComplete="off" defaultValue={values.venue} error={errors.venue} />
      <FormField
        name="capacity"
        label="Lotação"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        defaultValue={values.capacity}
        error={errors.capacity}
      />
      <FormField
        name="price"
        label="Preço (R$)"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        defaultValue={values.price}
        error={errors.price}
      />
      {errors.form ? (
        <p className="form-error" role="alert">
          {errors.form}
        </p>
      ) : null}
      <button type="submit">{submitLabel}</button>
    </form>
  );
}
