import { redirect } from "next/navigation";
import { OperacoesClient } from "@/components/operacoes/operacoes-client";
import { getDb } from "@/lib/db/connection";
import { getServerSessionUser } from "@/lib/domain/auth";
import {
  buscarPessoasCanonicas,
  listarContratosAtivosParaDistrato,
  listarFilaAprovacoes,
  obterCatalogoOperacional,
} from "@/lib/domain/operacoes-queries";

export const dynamic = "force-dynamic";

export default async function OperacoesPage() {
  const usuario = await getServerSessionUser();
  if (!usuario) {
    redirect("/login");
  }

  const db = getDb();
  const catalogo = obterCatalogoOperacional(db);
  const clientesIniciais = buscarPessoasCanonicas(db, "", 50);
  const filaInicial = listarFilaAprovacoes(db, usuario);
  const contratosIniciais = listarContratosAtivosParaDistrato(db, { limite: 80 });

  return (
    <OperacoesClient
      usuario={usuario}
      catalogoInicial={catalogo as never}
      clientesIniciais={clientesIniciais as never}
      filaInicial={filaInicial as never}
      contratosIniciais={contratosIniciais as never}
    />
  );
}
