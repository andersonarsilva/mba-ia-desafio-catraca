import { purchaseErrorFlash } from "@/server/storefront/messages";

describe("purchaseErrorFlash", () => {
  it("maps invalid_request to card field", () => {
    expect(purchaseErrorFlash("invalid_request")).toEqual({ errors: { cardNumber: "Informe um número de cartão com 16 dígitos" } });
  });

  it("maps sold_out to form error", () => {
    expect(purchaseErrorFlash("sold_out")).toEqual({ errors: { form: "Ingressos esgotados" } });
  });

  it("maps event_not_available to form error", () => {
    expect(purchaseErrorFlash("event_not_available")).toEqual({ errors: { form: "Este evento não está mais à venda" } });
  });
});
