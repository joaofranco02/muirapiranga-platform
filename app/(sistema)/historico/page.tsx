import { redirect } from "next/navigation";
import { HistoricoClient } from "@/components/historico/historico-client";
import { getDb } from "@/lib/db/connection";
import { consultarHistoricoAuditoria } from "@/lib/domain/auditoria";
import { getServerSessionUser, listarUsuariosDemo } from "@/lib/domain/auth";

export const dynamic = "force-dynamic";

export default async function HistoricoPage() {
  const usuario = await getServerSessionUser();
  if (!usuario) {
    redirect("/login");
  }

  const itensIniciais = consultarHistoricoAuditoria(getDb(), { limite: 200 });
  const usuarios = listarUsuariosDemo();

  return <HistoricoClient itensIniciais={itensIniciais} usuarios={usuarios} />;
}
