export const CANCELLATION_MESSAGES = {
  title: "Cancelamento",
  start: "Cancelar evento",
  irreversible: "Esta ação é irreversível",
  effect: "Os ingressos confirmados serão estornados e os pendentes, cancelados.",
  confirm: "Confirmar cancelamento",
  back: "Voltar",
  onlyPublished: "Só é possível cancelar um evento publicado",
  draftHint: "Só eventos publicados podem ser cancelados.",
  cancelledAt: (dateTime: string) => `Cancelado em ${dateTime}`,
  done: (refunded: number, cancelled: number) => `Cancelamento concluído. Estornados: ${refunded}. Cancelados: ${cancelled}.`,
} as const;
