import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FormField } from "@/app/_components/form-field";
import { getCurrentUser } from "@/server/auth/current-user";
import { readFormFlash } from "@/server/auth/read-flash";
import { ROLE_HOME } from "@/server/auth/roles";
import { safeNext } from "@/server/auth/safe-next";

export const metadata: Metadata = { title: "Entrar — Catraca" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getCurrentUser();
  if (user) redirect(ROLE_HOME[user.role]);
  const next = safeNext((await searchParams).next);
  const { errors, values } = await readFormFlash();

  return (
    <main className="auth-page">
      <h1>Entrar</h1>
      <form method="post" action="/api/auth/login" noValidate>
        <FormField name="email" label="E-mail" type="email" autoComplete="email" defaultValue={values.email} />
        <FormField name="password" label="Senha" type="password" autoComplete="current-password" />
        {next ? <input type="hidden" name="next" value={next} /> : null}
        {errors.form ? (
          <p className="form-error" role="alert">
            {errors.form}
          </p>
        ) : null}
        <button type="submit">Entrar</button>
      </form>
      <p>
        Não tem conta? <Link href="/signup">Criar conta</Link>
      </p>
    </main>
  );
}
