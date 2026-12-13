import { EVENT_STATUS_LABELS, formatEventDateTime, formatPriceCents, formatPriceInput } from "@/server/events/labels";
import { isEventOnSale } from "@/server/events/on-sale";

describe("event labels", () => {
  it("labels statuses in portuguese", () => {
    expect(EVENT_STATUS_LABELS).toEqual({ draft: "Rascunho", published: "Publicado", cancelled: "Cancelado" });
  });

  it("formats prices in pt-BR with a regular space", () => {
    expect(formatPriceCents(15000)).toBe("R$ 150,00");
    expect(formatPriceCents(100000000)).toBe("R$ 1.000.000,00");
  });

  it("formats prices for the edit form", () => {
    expect(formatPriceInput(10050)).toBe("100,50");
    expect(formatPriceInput(5)).toBe("0,05");
  });

  it("formats date and time in the app timezone", () => {
    expect(formatEventDateTime(new Date("2027-03-10T23:00:00Z"), "America/Sao_Paulo")).toBe("10/03/2027, 20:00");
  });
});

describe("isEventOnSale", () => {
  it.each([
    ["draft", false],
    ["published", true],
    ["cancelled", false],
  ] as const)("%s → %p", (status, expected) => {
    expect(isEventOnSale({ status })).toBe(expected);
  });
});
