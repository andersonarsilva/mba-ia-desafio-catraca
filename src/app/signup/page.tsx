import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FormField } from "@/app/_components/form-field";
import { getCurrentUser } from "@/server/auth/current-user";
import { readFormFlash } from "@/server/auth/read-flash";
import { ROLE_HOME } from "@/server/auth/roles";

export const metadata: Metadata = { title: "Criar conta — Catraca" };

export default async function SignupPage() {
  const user = await getCurrentUser();
  if (user) redirect(ROLE_HOME[user.role]);
  const { errors, values } = await readFormFlash();

  return (
    <main className="auth-page">
      <h1>Criar conta</h1>
      <form method="post" action="/api/auth/signup" noValidate>
        <FormField name="name" label="Nome" type="text" autoComplete="name" defaultValue={values.name} error={errors.name} />
        <FormField name="email" label="E-mail" type="email" autoComplete="email" defaultValue={values.email} error={errors.email} />
        <FormField name="password" label="Senha" type="password" autoComplete="new-password" error={errors.password} />
        <button type="submit">Criar conta</button>
      </form>
      <p>
        Já tem conta? <Link href="/login">Entrar</Link>
      </p>
    </main>
  );
}
