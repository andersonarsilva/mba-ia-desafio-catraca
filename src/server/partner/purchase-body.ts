import { z } from "zod";

export const MAX_PURCHASE_BODY_BYTES = 16 * 1024;

const purchaseBodySchema = z.object({ buyerEmail: z.string(), cardNumber: z.string() });

export type PurchaseBody = z.infer<typeof purchaseBodySchema>;

export type ParsedPurchaseBody = { ok: true; body: PurchaseBody } | { ok: false };

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export async function parsePurchaseBody(request: Request): Promise<ParsedPurchaseBody> {
  const text = await request.text();
  if (text.length === 0 || Buffer.byteLength(text, "utf8") > MAX_PURCHASE_BODY_BYTES) return { ok: false };
  const result = purchaseBodySchema.safeParse(parseJson(text));
  return result.success ? { ok: true, body: result.data } : { ok: false };
}
