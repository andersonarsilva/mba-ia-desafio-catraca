import { MAX_PURCHASE_BODY_BYTES, parsePurchaseBody } from "@/server/partner/purchase-body";

function requestWith(body: string): Request {
  return new Request("http://localhost/api/partner/events/evt_x/purchases", { method: "POST", body });
}

describe("parsePurchaseBody", () => {
  it("parses a valid body and drops extra fields", async () => {
    const result = await parsePurchaseBody(
      requestWith(JSON.stringify({ buyerEmail: "ana@example.com", cardNumber: "4000000000000001", extra: true })),
    );

    expect(result).toEqual({ ok: true, body: { buyerEmail: "ana@example.com", cardNumber: "4000000000000001" } });
  });

  it.each(["{", "", "null", "[]", '"x"', '{"buyerEmail":'])("rejects malformed json %p", async (body) => {
    await expect(parsePurchaseBody(requestWith(body))).resolves.toEqual({ ok: false });
  });

  it.each([
    '{"cardNumber":"4000000000000001"}',
    '{"buyerEmail":"ana@example.com"}',
    '{"buyerEmail":"ana@example.com","cardNumber":4000000000000001}',
    '{"buyerEmail":null,"cardNumber":"4000000000000001"}',
  ])("rejects missing or non-string fields %p", async (body) => {
    await expect(parsePurchaseBody(requestWith(body))).resolves.toEqual({ ok: false });
  });

  it("rejects oversized bodies", async () => {
    const padding = "x".repeat(MAX_PURCHASE_BODY_BYTES + 1024);
    const body = JSON.stringify({ buyerEmail: "ana@example.com", cardNumber: "4000000000000001", padding });

    await expect(parsePurchaseBody(requestWith(body))).resolves.toEqual({ ok: false });
  });
});
