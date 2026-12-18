import { redirect } from "next/navigation";
import { LoginClient } from "@/components/auth/login-client";
import { getServerSessionUser, listarUsuariosDemo } from "@/lib/domain/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const sessao = await getServerSessionUser();
  if (sessao) {
    redirect("/operacoes");
  }

  const usuariosDemo = listarUsuariosDemo();

  return <LoginClient usuariosDemo={usuariosDemo} />;
}
