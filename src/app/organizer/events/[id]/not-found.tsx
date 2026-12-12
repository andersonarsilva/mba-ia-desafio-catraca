import Link from "next/link";

export default function EventNotFound() {
  return (
    <main>
      <h1>Evento não encontrado</h1>
      <p>
        <Link href="/organizer">Voltar para meus eventos</Link>
      </p>
    </main>
  );
}
