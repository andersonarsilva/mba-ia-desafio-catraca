export const CHECKIN_OUTCOMES = ["missing_code", "invalid_ticket", "event_cancelled", "not_confirmed", "already_used", "admitted"] as const;

export type CheckInOutcome = (typeof CHECKIN_OUTCOMES)[number];

export const CHECKIN_MESSAGES: Record<CheckInOutcome, string> = {
  missing_code: "Informe o código do ingresso",
  invalid_ticket: "Ingresso inválido para este evento",
  event_cancelled: "Evento cancelado",
  not_confirmed: "Ingresso não confirmado",
  already_used: "Ingresso já utilizado",
  admitted: "Entrada liberada",
};
