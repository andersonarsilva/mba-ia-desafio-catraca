import Link from "next/link";
import { getCurrentUser } from "@/server/auth/current-user";

export async function SiteHeader() {
  const user = await getCurrentUser();

  return (
    <header className="site-header">
      <Link href="/" className="brand">
        Catraca
      </Link>
      <nav aria-label="Conta">
        {user ? (
          <>
            <span className="user-name">{user.name}</span>
            {user.role === "organizer" ? <Link href="/organizer">Meus eventos</Link> : <Link href="/my-tickets">Meus ingressos</Link>}
            <form method="post" action="/api/auth/logout">
              <button type="submit">Sair</button>
            </form>
          </>
        ) : (
          <>
            <Link href="/login">Entrar</Link>
            <Link href="/signup">Criar conta</Link>
          </>
        )}
      </nav>
    </header>
  );
}
