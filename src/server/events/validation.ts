import { z } from "zod";
import { getEnv } from "@/config/env";
import { localDateTimeToUtc } from "./local-datetime";

export const EVENT_MESSAGES = {
  name: "Informe o nome (até 120 caracteres)",
  startsAtMissing: "Informe a data e hora de início",
  startsAtPast: "A data de início precisa estar no futuro",
  venue: "Informe o local (até 200 caracteres)",
  capacity: "A lotação deve ser um número inteiro maior ou igual a 1",
  price: "O preço deve ser maior que zero",
  publishNotDraft: "Só é possível publicar um rascunho",
  cancelledNotEditable: "Evento cancelado não pode ser alterado",
  capacityBelowOccupied: (occupied: number) => `A lotação não pode ser menor que as vagas ocupadas (${occupied})`,
  saved: "Evento salvo",
  published: "Evento publicado",
  notFound: "Evento não encontrado",
} as const;

export const EVENT_FORM_FIELDS = ["name", "startsAt", "venue", "capacity", "price"] as const;

export type EventFormField = (typeof EVENT_FORM_FIELDS)[number];
export type EventFormValues = Record<EventFormField, string>;

export interface EventData {
  name: string;
  startsAt: Date;
  venue: string;
  capacity: number;
  priceCents: number;
}

export type EventFieldErrors = Partial<Record<EventFormField, string>>;
export type EventValidationResult = { success: true; data: EventData } | { success: false; errors: EventFieldErrors };

export interface EventValidationContext {
  now?: Date;
  timeZone?: string;
}

const MAX_CAPACITY = 100_000;
const MAX_PRICE_CENTS = 100_000_000;
const CAPACITY_PATTERN = /^\d+$/;
const PRICE_PATTERN = /^(\d{1,7})(?:[.,](\d{1,2}))?$/;

export function parsePriceCents(raw: string): number | null {
  const match = PRICE_PATTERN.exec(raw.trim());
  if (!match) return null;
  const [, reais, centavos = ""] = match;
  return Number(reais) * 100 + Number(centavos.padEnd(2, "0"));
}

function parseCapacity(raw: string): number | null {
  const trimmed = raw.trim();
  return CAPACITY_PATTERN.test(trimmed) ? Number(trimmed) : null;
}

export function eventFormSchema({ now = new Date(), timeZone = getEnv().APP_TIMEZONE }: EventValidationContext = {}) {
  return z.object({
    name: z.string().trim().min(1, EVENT_MESSAGES.name).max(120, EVENT_MESSAGES.name),
    startsAt: z.string().transform((raw, ctx) => {
      const instant = localDateTimeToUtc(raw.trim(), timeZone);
      if (!instant) {
        ctx.addIssue({ code: "custom", message: EVENT_MESSAGES.startsAtMissing });
        return z.NEVER;
      }
      if (instant.getTime() <= now.getTime()) {
        ctx.addIssue({ code: "custom", message: EVENT_MESSAGES.startsAtPast });
        return z.NEVER;
      }
      return instant;
    }),
    venue: z.string().trim().min(1, EVENT_MESSAGES.venue).max(200, EVENT_MESSAGES.venue),
    capacity: z.string().transform((raw, ctx) => {
      const capacity = parseCapacity(raw);
      if (capacity === null || capacity < 1 || capacity > MAX_CAPACITY) {
        ctx.addIssue({ code: "custom", message: EVENT_MESSAGES.capacity });
        return z.NEVER;
      }
      return capacity;
    }),
    price: z.string().transform((raw, ctx) => {
      const priceCents = parsePriceCents(raw);
      if (priceCents === null || priceCents <= 0 || priceCents > MAX_PRICE_CENTS) {
        ctx.addIssue({ code: "custom", message: EVENT_MESSAGES.price });
        return z.NEVER;
      }
      return priceCents;
    }),
  });
}

export function readEventFormValues(read: (field: EventFormField) => string): EventFormValues {
  return Object.fromEntries(EVENT_FORM_FIELDS.map((field) => [field, read(field)])) as EventFormValues;
}

export function validateEventForm(values: EventFormValues, context: EventValidationContext = {}): EventValidationResult {
  const result = eventFormSchema(context).safeParse(values);
  if (result.success) {
    const { price, ...rest } = result.data;
    return { success: true, data: { ...rest, priceCents: price } };
  }
  const errors: EventFieldErrors = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0] as EventFormField;
    errors[field] ??= issue.message;
  }
  return { success: false, errors };
}
