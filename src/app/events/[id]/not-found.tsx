import Link from "next/link";
import { readFormFlash } from "@/server/auth/read-flash";

export default async function StorefrontEventNotFound() {
  const flash = await readFormFlash();

  return (
    <main>
      <h1>Evento não encontrado</h1>
      {flash.errors.form ? (
        <p className="form-error" role="alert">
          {flash.errors.form}
        </p>
      ) : null}
      <p>
        <Link href="/">Ver eventos à venda</Link>
      </p>
    </main>
  );
}
