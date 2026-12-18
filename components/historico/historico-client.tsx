"use client";

import { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  History,
  RefreshCw,
  Search,
} from "lucide-react";
import type { HistoricoAuditoriaItem } from "@/lib/domain/auditoria";
import type { UsuarioPublico } from "@/lib/domain/auth";
import { formatDateTimeBR, formatPerfilLabel } from "@/lib/formatters";
import { cn } from "@/components/ui/utils";

const ACOES_LABELS: Record<string, { label: string; style: string }> = {
  VENDA_DIRETA: {
    label: "Venda Direta (Ativo)",
    style: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  VENDA_AGUARDANDO_APROVACAO: {
    label: "Venda Acima da Alçada (Pendente)",
    style: "bg-amber-100 text-amber-800 border-amber-200",
  },
  APROVACAO: {
    label: "Aprovação de Alçada",
    style: "bg-blue-100 text-blue-800 border-blue-200",
  },
  REPROVACAO: {
    label: "Reprovação de Venda",
    style: "bg-orange-100 text-orange-800 border-orange-200",
  },
  DISTRATO: {
    label: "Distrato Contratual",
    style: "bg-red-100 text-red-800 border-red-200",
  },
};

export function HistoricoClient({
  itensIniciais,
  usuarios,
}: {
  itensIniciais: HistoricoAuditoriaItem[];
  usuarios: UsuarioPublico[];
}) {
  const [itens, setItens] = useState<HistoricoAuditoriaItem[]>(itensIniciais);
  const [acao, setAcao] = useState<string>("TODAS");
  const [idUsuario, setIdUsuario] = useState<string>("");
  const [busca, setBusca] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);
  const [expandidoId, setExpandidoId] = useState<number | null>(null);

  async function carregar() {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limite: "200" });
      if (acao !== "TODAS") qs.set("acao", acao);
      if (idUsuario) qs.set("id_usuario", idUsuario);
      if (busca.trim()) qs.set("busca", busca.trim());

      const res = await fetch(`/api/historico?${qs.toString()}`);
      const data = await res.json();
      if (res.ok && data.ok) {
        setItens(data.itens);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const handle = setTimeout(() => {
      carregar();
    }, 220);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acao, idUsuario, busca]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <History className="h-6 w-6 text-emerald-700" />
            Histórico e Trilha de Auditoria
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Registro imutável de todas as operações da camada de escrita: quem executou, quando,
            qual contrato/unidade foi afetado e snapshot antes/depois.
          </p>
        </div>
        <button
          type="button"
          onClick={carregar}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          Atualizar
        </button>
      </div>

      {/* Filtros */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-5 relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Filtrar por contrato, unidade, cliente, projeto ou resumo..."
            className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <div className="md:col-span-4">
          <select
            value={acao}
            onChange={(e) => setAcao(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-emerald-600 focus:outline-none"
          >
            <option value="TODAS">Todas as Ações ({itens.length})</option>
            <option value="VENDA_DIRETA">Venda Direta (Ativo)</option>
            <option value="VENDA_AGUARDANDO_APROVACAO">Venda Acima da Alçada (Pendente)</option>
            <option value="APROVACAO">Aprovação de Alçada</option>
            <option value="REPROVACAO">Reprovação de Venda</option>
            <option value="DISTRATO">Distrato Contratual</option>
          </select>
        </div>

        <div className="md:col-span-3">
          <select
            value={idUsuario}
            onChange={(e) => setIdUsuario(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-emerald-600 focus:outline-none"
          >
            <option value="">Todos os Usuários</option>
            {usuarios.map((u) => (
              <option key={u.id_usuario} value={u.id_usuario}>
                {u.nome} ({formatPerfilLabel(u.perfil)})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Lista de Eventos */}
      {itens.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
          <History className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800">
            Nenhum evento registrado para este filtro
          </h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Execute uma venda, aprovação, reprovação ou distrato na Central de Operações para
            visualizar a trilha completa de auditoria aqui.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {itens.map((item) => {
            const meta = ACOES_LABELS[item.acao] || {
              label: item.acao,
              style: "bg-slate-100 text-slate-800 border-slate-200",
            };
            const aberto = expandidoId === item.id_historico;

            let antesObj: unknown = null;
            let depoisObj: unknown = null;
            try {
              antesObj = item.estado_anterior_json ? JSON.parse(item.estado_anterior_json) : null;
              depoisObj = item.estado_novo_json ? JSON.parse(item.estado_novo_json) : null;
            } catch {
              // fallback texto
            }

            return (
              <div
                key={item.id_historico}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono text-slate-400">
                      #{item.id_historico}
                    </span>
                    <span
                      className={cn(
                        "text-xs font-bold px-2.5 py-0.5 rounded-full border",
                        meta.style
                      )}
                    >
                      {meta.label}
                    </span>
                    {item.id_contrato && (
                      <span className="text-xs font-semibold bg-slate-100 text-slate-800 px-2 py-0.5 rounded">
                        Contrato #{item.id_contrato}
                      </span>
                    )}
                    {item.nome_projeto && (
                      <span className="text-xs font-semibold text-emerald-700">
                        {item.nome_projeto}
                      </span>
                    )}
                  </div>

                  <div className="text-xs text-slate-500">
                    Por <strong className="text-slate-800">{item.nome_usuario}</strong> (
                    {formatPerfilLabel(item.perfil_usuario)}) ·{" "}
                    <span>{formatDateTimeBR(item.dt_evento)}</span>
                  </div>
                </div>

                {item.identificador_unidade && (
                  <p className="text-xs font-semibold text-slate-700">
                    Unidade: {item.identificador_unidade}
                  </p>
                )}

                <p className="text-sm text-slate-800 leading-relaxed">{item.resumo}</p>

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setExpandidoId(aberto ? null : item.id_historico)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                  >
                    {aberto ? (
                      <>
                        <ChevronUp className="h-3.5 w-3.5" />
                        Ocultar detalhes técnicos (JSON Antes / Depois)
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-3.5 w-3.5" />
                        Inspecionar estado anterior e estado novo
                      </>
                    )}
                  </button>

                  {aberto && (
                    <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                        <p className="font-bold text-slate-600 mb-1.5">Estado Anterior</p>
                        <pre className="text-[11px] text-slate-700 overflow-x-auto whitespace-pre-wrap">
                          {JSON.stringify(antesObj, null, 2)}
                        </pre>
                      </div>
                      <div className="rounded-xl bg-emerald-50/40 border border-emerald-200 p-3">
                        <p className="font-bold text-emerald-800 mb-1.5">Estado Novo Gravado</p>
                        <pre className="text-[11px] text-slate-800 overflow-x-auto whitespace-pre-wrap">
                          {JSON.stringify(depoisObj, null, 2)}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
