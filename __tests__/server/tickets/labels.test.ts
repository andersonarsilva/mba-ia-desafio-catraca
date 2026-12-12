import { TICKET_STATUS_LABELS } from "@/server/tickets/labels";

describe("ticket status labels", () => {
  it("labels every status in portuguese", () => {
    expect(TICKET_STATUS_LABELS).toEqual({
      pending: "pendente",
      confirmed: "confirmado",
      declined: "recusado",
      cancelled: "cancelado",
      refunded: "estornado",
    });
  });
});
