import type { FormFlash } from "@/server/auth/form-flash";
import type { PurchaseError } from "@/server/tickets/purchase";

export const STOREFRONT_MESSAGES = {
  invalidCard: "Informe um número de cartão com 16 dígitos",
  soldOut: "Ingressos esgotados",
  notAvailable: "Este evento não está mais à venda",
  purchased: "Compra registrada. Recarregue a página para acompanhar o pagamento.",
  noEvents: "Nenhum evento à venda no momento",
  loginToBuy: "Entre para comprar",
  organizerCannotBuy: "Organizadores não compram ingressos",
} as const;

export function seatsLabel(available: number): string {
  return available === 0 ? STOREFRONT_MESSAGES.soldOut : `Vagas disponíveis: ${available}`;
}

export function purchaseErrorFlash(error: PurchaseError): Pick<FormFlash, "errors"> {
  switch (error) {
    case "invalid_request":
      return { errors: { cardNumber: STOREFRONT_MESSAGES.invalidCard } };
    case "sold_out":
      return { errors: { form: STOREFRONT_MESSAGES.soldOut } };
    case "event_not_available":
      return { errors: { form: STOREFRONT_MESSAGES.notAvailable } };
  }
}
