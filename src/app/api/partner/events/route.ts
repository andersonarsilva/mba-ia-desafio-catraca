import { withPartnerAuth } from "@/server/partner/handler";
import { listEventsOnSale } from "@/server/partner/events";
import { partnerJson } from "@/server/partner/responses";

export const dynamic = "force-dynamic";

export const GET = withPartnerAuth("GET /api/partner/events", async () => ({ response: partnerJson(await listEventsOnSale(), 200) }));
