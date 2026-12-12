import type { EventStatus } from "@prisma/client";

export const EVENT_STATUS_LABELS: Record<EventStatus, string> = {
  draft: "Rascunho",
  published: "Publicado",
  cancelled: "Cancelado",
};

const currencyFormatter = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatPriceCents(priceCents: number): string {
  return currencyFormatter.format(priceCents / 100).replace(/ /g, " ");
}

export function formatPriceInput(priceCents: number): string {
  const reais = Math.floor(priceCents / 100);
  const centavos = String(priceCents % 100).padStart(2, "0");
  return `${reais},${centavos}`;
}

export function formatEventDateTime(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone, dateStyle: "short", timeStyle: "short" }).format(instant).replace(/ /g, " ");
}
