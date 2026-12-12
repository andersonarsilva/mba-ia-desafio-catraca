import { FormField } from "@/app/_components/form-field";

interface PurchaseFormProps {
  eventId: string;
  errors: { cardNumber?: string; form?: string };
  loginNote?: string;
}

export function PurchaseForm({ eventId, errors, loginNote }: PurchaseFormProps) {
  return (
    <form method="post" action={`/api/events/${eventId}/purchases`} noValidate className="purchase-form">
      {loginNote ? <p className="login-note">{loginNote}</p> : null}
      <FormField
        name="cardNumber"
        label="Número do cartão"
        type="text"
        inputMode="numeric"
        autoComplete="cc-number"
        error={errors.cardNumber}
      />
      {errors.form ? (
        <p className="form-error" role="alert">
          {errors.form}
        </p>
      ) : null}
      <button type="submit">Comprar</button>
    </form>
  );
}
