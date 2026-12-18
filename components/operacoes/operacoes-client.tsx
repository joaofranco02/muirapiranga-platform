"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  FileSignature,
  FileX2,
  Filter,
  Info,
  PlusCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type { UsuarioPublico } from "@/lib/domain/auth";
import type { PoliticaDescontoRow } from "@/lib/domain/alcada";
import {
  cleanDigits,
  DATA_REFERENCIA_OFICIAL,
  formatBRL,
  formatCPF,
  formatDateBR,
  formatInt,
  formatPct,
  formatPerfilLabel,
} from "@/lib/formatters";
import { ComboboxPesquisa } from "@/components/ui/combobox-pesquisa";
import { cn } from "@/components/ui/utils";

interface ProjetoCatalogo {
  id_projeto: number;
  nome: string;
  cidade: string;
  uf: string;
  fase: string;
  segmento: string;
  regime_canonico: string;
  dt_entrega_prevista: string;
  unidades_disponiveis: number;
  total_unidades: number;
}

interface UnidadeDisponivel {
  id_unidade: number;
  id_projeto: number;
  nome_projeto: string;
  fase_projeto: string;
  bloco: string;
  numero: string;
  tipologia: string;
  area_m2: number;
  preco_tabela: number;
  identificador_completo: string;
  flag_divergencia_legado: number;
  situacao_bruta: string;
}

interface CorretorAtivo {
  id_corretor: number;
  nome: string;
  imobiliaria: string;
}

interface PessoaBusca {
  id_pessoa: number;
  nome: string;
  cpf: string | null;
  telefone: string | null;
  cidade: string | null;
  uf: string | null;
  qtd_cadastros_cluster: number;
}

interface DuplicataMatch {
  id_pessoa: number;
  id_pessoa_canonico: number;
  nome_canonico: string;
  cpf_canonico: string | null;
  telefone: string | null;
  cidade: string | null;
  uf: string | null;
  motivo_match: "CPF" | "NOME_E_TELEFONE";
}

interface ItemFilaAprovacao {
  id_contrato: number;
  id_unidade: number;
  id_projeto: number;
  nome_projeto: string;
  identificador_unidade: string;
  id_pessoa_canonico: number;
  nome_cliente: string;
  cpf_cliente: string | null;
  nome_corretor: string | null;
  imobiliaria_corretor: string | null;
  registrado_por: number;
  nome_registrador: string;
  perfil_registrador: string;
  dt_assinatura: string;
  preco_tabela: number;
  valor_contrato: number;
  forma_pagamento: string;
  desconto_rs: number;
  desconto_pct: number;
  alcada_registrador_pct: number;
  alcada_usuario_na_assinatura_pct: number;
  perfil_exigido: string;
  alcada_exigida_teto_pct: number;
  pode_decidir: boolean;
  motivo_bloqueio: string | null;
}

interface ContratoAtivoItem {
  id_contrato: number;
  id_unidade: number;
  id_projeto: number;
  nome_projeto: string;
  identificador_unidade: string;
  id_pessoa_canonico: number;
  nome_cliente: string;
  cpf_cliente: string | null;
  dt_assinatura: string;
  preco_tabela: number;
  valor_contrato: number;
  desconto_pct: number;
  forma_pagamento: string;
  situacao_efetiva: string;
  qtd_contratos_vigentes: number;
  flag_venda_dupla: number;
  total_parcelas: number;
  qtd_parcelas_abertas: number;
  saldo_aberto_rs: number;
  atraso_gt30_rs: number;
}

interface CatalogoData {
  projetos: ProjetoCatalogo[];
  unidades_disponiveis: UnidadeDisponivel[];
  corretores_ativos: CorretorAtivo[];
  politicas_desconto: PoliticaDescontoRow[];
  origens_clientes: string[];
}

type AbaOperacoes = "venda" | "aprovacoes" | "distratos";

const UFS_BR = [
  "AC","AL","AM","AP","BA","CE","DF","ES","GO","MA","MG","MS","MT",
  "PA","PB","PE","PI","PR","RJ","RN","RO","RR","RS","SC","SE","SP","TO",
];

function calcularAlcadaLocal(
  politicas: PoliticaDescontoRow[],
  perfil: string,
  dtAssinatura: string
): PoliticaDescontoRow | null {
  const candidatas = politicas
    .filter(
      (p) =>
        p.perfil === perfil &&
        p.vigencia_inicio <= dtAssinatura &&
        (p.vigencia_fim === null || dtAssinatura <= p.vigencia_fim)
    )
    .sort((a, b) => b.vigencia_inicio.localeCompare(a.vigencia_inicio));
  return candidatas[0] ?? null;
}

function calcularPerfilExigidoLocal(
  politicas: PoliticaDescontoRow[],
  descontoPct: number,
  dtAssinatura: string
): { perfil: string; teto: number } | null {
  const candidatas = politicas
    .filter(
      (p) =>
        p.vigencia_inicio <= dtAssinatura &&
        (p.vigencia_fim === null || dtAssinatura <= p.vigencia_fim) &&
        p.desconto_max_pct >= descontoPct - 1e-9
    )
    .sort((a, b) => a.desconto_max_pct - b.desconto_max_pct);
  return candidatas[0]
    ? { perfil: candidatas[0].perfil, teto: candidatas[0].desconto_max_pct }
    : null;
}

export function OperacoesClient({
  usuario,
  catalogoInicial,
  clientesIniciais,
  filaInicial,
  contratosIniciais,
}: {
  usuario: UsuarioPublico;
  catalogoInicial: CatalogoData;
  clientesIniciais: PessoaBusca[];
  filaInicial: ItemFilaAprovacao[];
  contratosIniciais: { total_ativos_elegiveis: number; contratos: ContratoAtivoItem[] };
}) {
  const podeVender = ["comercial", "gerente_comercial", "diretoria"].includes(usuario.perfil);
  const podeDistratar = ["gerente_comercial", "diretoria", "financeiro"].includes(usuario.perfil);

  const [abaAtiva, setAbaAtiva] = useState<AbaOperacoes>(
    usuario.perfil === "financeiro" ? "distratos" : "venda"
  );
  const [catalogo, setCatalogo] = useState<CatalogoData>(catalogoInicial);
  const [fila, setFila] = useState<ItemFilaAprovacao[]>(filaInicial);
  const [contratosData, setContratosData] = useState(contratosIniciais);
  const [feedback, setFeedback] = useState<{
    tipo: "sucesso" | "erro" | "aviso";
    titulo: string;
    mensagem: string;
  } | null>(null);

  // Estado — Aba 1: Nova Venda
  const primeiroProjetoDisp =
    catalogoInicial.unidades_disponiveis[0]?.id_projeto ??
    catalogoInicial.projetos[0]?.id_projeto ??
    1;
  const [projetoVendaId, setProjetoVendaId] = useState<number>(primeiroProjetoDisp);
  const [idUnidadeSel, setIdUnidadeSel] = useState<number | null>(null);
  const [dtAssinatura, setDtAssinatura] = useState<string>(DATA_REFERENCIA_OFICIAL);
  const [valorContratoStr, setValorContratoStr] = useState("");
  const [formaPagamento, setFormaPagamento] = useState<
    "À vista" | "Financiamento bancário" | "Direto com a incorporadora"
  >("Financiamento bancário");
  const [idCorretor, setIdCorretor] = useState<string>(
    catalogoInicial.corretores_ativos[0]
      ? String(catalogoInicial.corretores_ativos[0].id_corretor)
      : ""
  );
  const [confirmarAcimaTabela, setConfirmarAcimaTabela] = useState(false);

  // Cliente existente vs novo
  const [modoCliente, setModoCliente] = useState<"existente" | "novo">("existente");
  const [termoCliente, setTermoCliente] = useState("");
  const [listaClientes, setListaClientes] = useState<PessoaBusca[]>(clientesIniciais);
  const [idPessoaSel, setIdPessoaSel] = useState<number>(clientesIniciais[0]?.id_pessoa ?? 0);

  const [novoNome, setNovoNome] = useState("");
  const [novoCpf, setNovoCpf] = useState("");
  const [novoTelefone, setNovoTelefone] = useState("");
  const [novoCidade, setNovoCidade] = useState("Belém");
  const [novoUf, setNovoUf] = useState("PA");
  const [novoOrigem, setNovoOrigem] = useState(
    catalogoInicial.origens_clientes[0] || "Plantão"
  );
  const [duplicatasDetectadas, setDuplicatasDetectadas] = useState<DuplicataMatch[]>([]);
  const [confirmarDuplicidadeCliente, setConfirmarDuplicidadeCliente] = useState(false);
  const [enviandoVenda, setEnviandoVenda] = useState(false);

  // Estado — Aba 2: Fila de Aprovações
  const [obsPorContrato, setObsPorContrato] = useState<Record<number, string>>({});
  const [processandoAprovId, setProcessandoAprovId] = useState<number | null>(null);

  // Estado — Aba 3: Contratos Ativos & Distrato
  const [filtroProjetoDistrato, setFiltroProjetoDistrato] = useState<string>("");
  const [buscaDistrato, setBuscaDistrato] = useState<string>("");
  const [carregandoContratos, setCarregandoContratos] = useState(false);
  const [modalDistrato, setModalDistrato] = useState<ContratoAtivoItem | null>(null);
  const [dtDistratoModal, setDtDistratoModal] = useState<string>(DATA_REFERENCIA_OFICIAL);
  const [motivoDistratoModal, setMotivoDistratoModal] = useState<string>("");
  const [enviandoDistrato, setEnviandoDistrato] = useState(false);

  const unidadesDoProjeto = useMemo(
    () => catalogo.unidades_disponiveis.filter((u) => u.id_projeto === projetoVendaId),
    [catalogo.unidades_disponiveis, projetoVendaId]
  );
  const unidadeSelecionada = unidadesDoProjeto.find((u) => u.id_unidade === idUnidadeSel);

  function selecionarUnidade(unidade?: UnidadeDisponivel) {
    setIdUnidadeSel(unidade?.id_unidade ?? null);
    setValorContratoStr(unidade ? unidade.preco_tabela.toFixed(2) : "");
    setConfirmarAcimaTabela(false);
  }

  // A unidade pode sair do catálogo após uma venda ou atualização de estoque.
  useEffect(() => {
    if (idUnidadeSel !== null && !unidadeSelecionada) selecionarUnidade();
  }, [idUnidadeSel, unidadeSelecionada]);

  // Busca dinâmica de clientes existentes
  useEffect(() => {
    if (modoCliente !== "existente") return;
    const handle = setTimeout(async () => {
      try {
        const res = await fetch(`/api/pessoas?q=${encodeURIComponent(termoCliente)}&limite=50`);
        const data = await res.json();
        if (res.ok && data.ok) {
          setListaClientes(data.pessoas);
          if (
            data.pessoas.length > 0 &&
            !data.pessoas.some((p: PessoaBusca) => p.id_pessoa === idPessoaSel)
          ) {
            setIdPessoaSel(data.pessoas[0].id_pessoa);
          }
        }
      } catch {
        // silencioso
      }
    }, 220);
    return () => clearTimeout(handle);
  }, [termoCliente, modoCliente, idPessoaSel]);

  // Alerta preventivo de duplicidade em tempo real para Novo Cliente
  useEffect(() => {
    if (modoCliente !== "novo") {
      setDuplicatasDetectadas([]);
      return;
    }
    const cpfDig = cleanDigits(novoCpf);
    const telDig = cleanDigits(novoTelefone);
    if (cpfDig.length !== 11 && !(novoNome.trim().length >= 3 && telDig.length >= 10)) {
      setDuplicatasDetectadas([]);
      return;
    }

    const handle = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({
          modo: "duplicidade",
          cpf: cpfDig,
          nome: novoNome.trim(),
          telefone: telDig,
        });
        const res = await fetch(`/api/pessoas?${qs.toString()}`);
        const data = await res.json();
        if (res.ok && data.ok) {
          setDuplicatasDetectadas(data.duplicatas || []);
        }
      } catch {
        // silencioso
      }
    }, 250);
    return () => clearTimeout(handle);
  }, [modoCliente, novoCpf, novoNome, novoTelefone]);

  // Recarrega tudo após qualquer operação de escrita
  async function recarregarDadosOperacionais(filtrosDistrato?: {
    idProjeto?: string;
    busca?: string;
  }) {
    const idProj = filtrosDistrato?.idProjeto ?? filtroProjetoDistrato;
    const termo = filtrosDistrato?.busca ?? buscaDistrato;
    const qsDistrato = new URLSearchParams({ limite: "80" });
    if (idProj) qsDistrato.set("id_projeto", idProj);
    if (termo.trim()) qsDistrato.set("busca", termo.trim());

    const [resCat, resFila, resCont] = await Promise.all([
      fetch("/api/vendas"),
      fetch("/api/aprovacoes"),
      fetch(`/api/distratos?${qsDistrato.toString()}`),
    ]);

    const [dCat, dFila, dCont] = await Promise.all([
      resCat.json(),
      resFila.json(),
      resCont.json(),
    ]);

    if (resCat.ok && dCat.ok) {
      setCatalogo({
        projetos: dCat.projetos,
        unidades_disponiveis: dCat.unidades_disponiveis,
        corretores_ativos: dCat.corretores_ativos,
        politicas_desconto: dCat.politicas_desconto,
        origens_clientes: dCat.origens_clientes,
      });
    }
    if (resFila.ok && dFila.ok) {
      setFila(dFila.fila);
    }
    if (resCont.ok && dCont.ok) {
      setContratosData({
        total_ativos_elegiveis: dCont.total_ativos_elegiveis,
        contratos: dCont.contratos,
      });
    }
  }

  // Busca filtrada na Aba 3 (Contratos Ativos & Distrato)
  useEffect(() => {
    const handle = setTimeout(async () => {
      setCarregandoContratos(true);
      try {
        const qs = new URLSearchParams({ limite: "80" });
        if (filtroProjetoDistrato) qs.set("id_projeto", filtroProjetoDistrato);
        if (buscaDistrato.trim()) qs.set("busca", buscaDistrato.trim());
        const res = await fetch(`/api/distratos?${qs.toString()}`);
        const data = await res.json();
        if (res.ok && data.ok) {
          setContratosData({
            total_ativos_elegiveis: data.total_ativos_elegiveis,
            contratos: data.contratos,
          });
        }
      } finally {
        setCarregandoContratos(false);
      }
    }, 220);
    return () => clearTimeout(handle);
  }, [filtroProjetoDistrato, buscaDistrato]);

  // Simulador em tempo real (alçada temporal + desconto + proteção 10x)
  const simulacao = useMemo(() => {
    const politica = calcularAlcadaLocal(
      catalogo.politicas_desconto,
      usuario.perfil,
      dtAssinatura || DATA_REFERENCIA_OFICIAL
    );
    const alcadaMaxPct = politica ? politica.desconto_max_pct : 0;
    const precoTabela = unidadeSelecionada?.preco_tabela ?? 0;
    const valorNum = Number(valorContratoStr.replace(",", "."));
    const valorValido = Number.isFinite(valorNum) && valorNum > 0;

    if (!unidadeSelecionada || !valorValido || precoTabela <= 0) {
      return {
        politica,
        alcadaMaxPct,
        valorValido: false,
        valorNum: 0,
        descontoRs: 0,
        descontoPct: 0,
        acimaTabela: false,
        bloqueado10x: false,
        cabeNaAlcada: true,
        perfilAprovadorExigido: null as { perfil: string; teto: number } | null,
      };
    }

    const acimaTabela = valorNum > precoTabela;
    const bloqueado10x = valorNum > precoTabela * 2;
    const descontoRs = acimaTabela ? 0 : precoTabela - valorNum;
    const descontoPct = ((precoTabela - valorNum) / precoTabela) * 100.0;
    const cabeNaAlcada = descontoPct <= alcadaMaxPct + 1e-9;
    const perfilAprovadorExigido = !cabeNaAlcada
      ? calcularPerfilExigidoLocal(
          catalogo.politicas_desconto,
          descontoPct,
          dtAssinatura || DATA_REFERENCIA_OFICIAL
        )
      : null;

    return {
      politica,
      alcadaMaxPct,
      valorValido: true,
      valorNum,
      descontoRs,
      descontoPct,
      acimaTabela,
      bloqueado10x,
      cabeNaAlcada,
      perfilAprovadorExigido,
    };
  }, [catalogo.politicas_desconto, usuario.perfil, dtAssinatura, unidadeSelecionada, valorContratoStr]);

  function aplicarDescontoPreset(pct: number) {
    if (!unidadeSelecionada) return;
    if (pct <= 0) {
      setValorContratoStr(unidadeSelecionada.preco_tabela.toFixed(2));
      setConfirmarAcimaTabela(false);
      return;
    }
    // Arredonda para cima no centavo para nunca estourar o teto de alçada por fração de centavo
    const centavos = Math.ceil(
      Math.round(unidadeSelecionada.preco_tabela * (100 - pct) * 10000) / 10000
    );
    setValorContratoStr((centavos / 100).toFixed(2));
    setConfirmarAcimaTabela(false);
  }

  async function handleSubmeterVenda(e: React.FormEvent) {
    e.preventDefault();
    if (!unidadeSelecionada) return;
    setFeedback(null);
    setEnviandoVenda(true);

    try {
      const payload = {
        id_unidade: unidadeSelecionada.id_unidade,
        dt_assinatura: dtAssinatura,
        valor_contrato: Number(valorContratoStr),
        forma_pagamento: formaPagamento,
        id_corretor: idCorretor === "" ? null : Number(idCorretor),
        modo_cliente: modoCliente,
        id_pessoa: modoCliente === "existente" ? idPessoaSel : null,
        novo_cliente:
          modoCliente === "novo"
            ? {
                nome: novoNome,
                cpf: novoCpf || null,
                telefone: novoTelefone,
                cidade: novoCidade,
                uf: novoUf,
                origem: novoOrigem,
                confirmar_duplicidade_cliente: confirmarDuplicidadeCliente,
              }
            : null,
        confirmar_acima_tabela: confirmarAcimaTabela,
      };

      const res = await fetch("/api/vendas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        if (data.details?.duplicatas) {
          setDuplicatasDetectadas(data.details.duplicatas);
        }
        setFeedback({
          tipo: "erro",
          titulo: "Não foi possível concluir a venda",
          mensagem: data.error || "Verifique os dados informados.",
        });
        setEnviandoVenda(false);
        return;
      }

      const r = data.resultado;
      await recarregarDadosOperacionais();

      setFeedback({
        tipo: r.situacao_contrato === "Ativo" ? "sucesso" : "aviso",
        titulo:
          r.situacao_contrato === "Ativo"
            ? `Venda Direta Concluída — Contrato #${r.id_contrato} Ativo`
            : `Venda Encaminhada para Aprovação — Contrato #${r.id_contrato}`,
        mensagem:
          r.situacao_contrato === "Ativo"
            ? `Unidade #${r.id_unidade} marcada como 'Vendida' com ${r.qtd_parcelas_geradas} parcela(s) gerada(s) e auditoria registrada.`
            : `Desconto de ${formatPct(r.desconto_pct)} excede sua alçada (${formatPct(r.alcada_aplicada_pct)}). Unidade #${r.id_unidade} foi bloqueada como 'Reservada' e aguarda decisão na Fila de Aprovações.`,
      });

      if (modoCliente === "novo") {
        setNovoNome("");
        setNovoCpf("");
        setNovoTelefone("");
        setConfirmarDuplicidadeCliente(false);
        setDuplicatasDetectadas([]);
      }
      setConfirmarAcimaTabela(false);
    } catch {
      setFeedback({
        tipo: "erro",
        titulo: "Erro de comunicação",
        mensagem: "Falha ao conectar com o servidor ao registrar venda.",
      });
    } finally {
      setEnviandoVenda(false);
    }
  }

  async function handleDecisaoAprovacao(idContrato: number, decisao: "aprovar" | "reprovar") {
    setFeedback(null);
    setProcessandoAprovId(idContrato);
    try {
      const observacao = obsPorContrato[idContrato] || "";
      const res = await fetch(`/api/aprovacoes/${idContrato}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decisao, observacao }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback({
          tipo: "erro",
          titulo: `Operação negada (${res.status})`,
          mensagem: data.error || "Não foi possível processar a decisão.",
        });
        return;
      }

      await recarregarDadosOperacionais();
      const r = data.resultado;
      setFeedback({
        tipo: decisao === "aprovar" ? "sucesso" : "aviso",
        titulo:
          decisao === "aprovar"
            ? `Contrato #${r.id_contrato} Aprovado com Sucesso`
            : `Contrato #${r.id_contrato} Reprovado`,
        mensagem:
          decisao === "aprovar"
            ? `Contrato ativado, unidade #${r.id_unidade} marcada como 'Vendida' e ${r.qtd_parcelas_geradas} parcela(s) gerada(s).`
            : `Venda reprovada e unidade #${r.id_unidade} devolvida para '${r.situacao_unidade}'.`,
      });
    } catch {
      setFeedback({
        tipo: "erro",
        titulo: "Erro de comunicação",
        mensagem: "Falha de rede ao enviar decisão de alçada.",
      });
    } finally {
      setProcessandoAprovId(null);
    }
  }

  async function handleConfirmarDistrato(e: React.FormEvent) {
    e.preventDefault();
    if (!modalDistrato) return;
    setFeedback(null);
    setEnviandoDistrato(true);
    try {
      const res = await fetch(`/api/distratos/${modalDistrato.id_contrato}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dt_distrato: dtDistratoModal,
          motivo: motivoDistratoModal,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback({
          tipo: "erro",
          titulo: "Falha ao registrar distrato",
          mensagem: data.error || "Verifique a data e situação do contrato.",
        });
        setEnviandoDistrato(false);
        return;
      }

      const r = data.resultado;
      setModalDistrato(null);
      setMotivoDistratoModal("");
      await recarregarDadosOperacionais();

      setFeedback({
        tipo: "sucesso",
        titulo: `Distrato Registrado — Contrato #${r.id_contrato}`,
        mensagem: r.unidade_devolvida_estoque
          ? `${r.qtd_parcelas_suspensas} parcela(s) suspensa(s) (${formatBRL(r.valor_parcelas_suspensas_rs)}) e unidade #${r.id_unidade} devolvida para 'Disponível'.`
          : `${r.qtd_parcelas_suspensas} parcela(s) suspensa(s) (${formatBRL(r.valor_parcelas_suspensas_rs)}). Unidade #${r.id_unidade} mantida como 'Vendida' pois possui outro contrato vigente (#${r.outros_contratos_vigentes_unidade.join(", #")}).`,
      });
    } catch {
      setFeedback({
        tipo: "erro",
        titulo: "Erro de comunicação",
        mensagem: "Falha ao comunicar com a API de distratos.",
      });
    } finally {
      setEnviandoDistrato(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho Operacional */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Central de Operações & Camada de Escrita
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Transações atômicas (<code className="bg-slate-200/70 px-1.5 py-0.5 rounded text-xs">BEGIN IMMEDIATE</code>)
            sobre o estoque reconciliado, alçadas temporais e trilha integral de auditoria.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => recarregarDadosOperacionais()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Atualizar Estoque & Filas
          </button>
        </div>
      </div>

      {/* Banner de Feedback */}
      {feedback && (
        <div
          role="status"
          className={cn(
            "rounded-xl border p-4 flex items-start justify-between gap-3 shadow-sm",
            feedback.tipo === "sucesso" && "bg-emerald-50 border-emerald-200 text-emerald-900",
            feedback.tipo === "aviso" && "bg-amber-50 border-amber-200 text-amber-900",
            feedback.tipo === "erro" && "bg-red-50 border-red-200 text-red-900"
          )}
        >
          <div className="flex items-start gap-3">
            {feedback.tipo === "sucesso" && (
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
            )}
            {feedback.tipo === "aviso" && (
              <Clock className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            )}
            {feedback.tipo === "erro" && (
              <AlertTriangle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            )}
            <div className="text-sm">
              <p className="font-bold">{feedback.titulo}</p>
              <p className="mt-0.5 opacity-90">{feedback.mensagem}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-slate-500 hover:text-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Seletor de Abas */}
      <div className="border-b border-slate-200 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setAbaAtiva("venda")}
          className={cn(
            "inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors",
            abaAtiva === "venda"
              ? "border-emerald-600 text-emerald-700"
              : "border-transparent text-slate-600 hover:text-slate-900"
          )}
        >
          <PlusCircle className="h-4 w-4" />
          Registrar Venda
          <span className="text-xs bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full">
            {formatInt(catalogo.unidades_disponiveis.length)} disp.
          </span>
        </button>

        <button
          type="button"
          onClick={() => setAbaAtiva("aprovacoes")}
          className={cn(
            "inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors",
            abaAtiva === "aprovacoes"
              ? "border-emerald-600 text-emerald-700"
              : "border-transparent text-slate-600 hover:text-slate-900"
          )}
        >
          <ShieldCheck className="h-4 w-4" />
          Fila de Aprovações
          <span
            className={cn(
              "text-xs px-2 py-0.5 rounded-full font-bold",
              fila.length > 0
                ? "bg-amber-100 text-amber-800"
                : "bg-slate-100 text-slate-600"
            )}
          >
            {fila.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setAbaAtiva("distratos")}
          className={cn(
            "inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors",
            abaAtiva === "distratos"
              ? "border-emerald-600 text-emerald-700"
              : "border-transparent text-slate-600 hover:text-slate-900"
          )}
        >
          <FileX2 className="h-4 w-4" />
          Contratos Ativos & Distrato
          <span className="text-xs bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full">
            {formatInt(contratosData.total_ativos_elegiveis)}
          </span>
        </button>
      </div>

      {/* ===================================================================
          ABA 1 — REGISTRAR VENDA
         =================================================================== */}
      {abaAtiva === "venda" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSubmeterVenda}
            className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-6"
          >
            {!podeVender && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3 text-sm text-amber-900">
                <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">
                    Perfil Financeiro — Bloqueado para Registro Comercial de Vendas
                  </p>
                  <p className="mt-0.5 text-amber-800">
                    Conforme a política de governança, o perfil <strong>Financeiro</strong> não
                    possui alçada comercial para registrar ou aprovar vendas (a API bloqueia com
                    HTTP 403). Utilize a aba <strong>Contratos Ativos & Distrato</strong> para
                    operações de rescisão e suspensão de cobrança.
                  </p>
                </div>
              </div>
            )}

            {/* 1. Seleção de Empreendimento e Unidade */}
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 mb-3">
                <FileSignature className="h-4 w-4 text-emerald-600" />
                1. Empreendimento e Unidade Disponível
              </h2>

              <div className="space-y-3">
                <ComboboxPesquisa
                  rotulo="Empreendimento (Projeto)"
                  placeholder="Pesquisar por nome, código ou cidade"
                  valor={projetoVendaId}
                  opcoes={catalogo.projetos.map((p) => ({
                    id: p.id_projeto,
                    texto: `P${String(p.id_projeto).padStart(2, "0")} · ${p.nome} (${p.cidade}/${p.uf})`,
                    detalhe: `${p.unidades_disponiveis} disp.`,
                  }))}
                  aoSelecionar={(id) => {
                    setProjetoVendaId(id);
                    selecionarUnidade();
                  }}
                  desabilitado={!podeVender}
                />
                <ComboboxPesquisa
                  key={projetoVendaId}
                  rotulo="Unidade"
                  placeholder={
                    unidadesDoProjeto.length
                      ? "(#id_unidade — Bloco · Número · Tipologia · Área m²)"
                      : "Nenhuma unidade disponível neste empreendimento"
                  }
                  valor={idUnidadeSel}
                  opcoes={unidadesDoProjeto.map((u) => ({
                    id: u.id_unidade,
                    texto: u.identificador_completo,
                    detalhe: `Tabela: ${formatBRL(u.preco_tabela)}`,
                  }))}
                  aoSelecionar={(id) => selecionarUnidade(unidadesDoProjeto.find((u) => u.id_unidade === id))}
                  desabilitado={!podeVender || !unidadesDoProjeto.length}
                />
              </div>
              <div>
                <p className="text-[11px] text-slate-500 mt-1">
                  As 8 unidades inconsistentes do legado (marcadas como &ldquo;Disponível&rdquo;,
                  mas já com contrato ativo) estão automaticamente bloqueadas pela{" "}
                  <code>vw_unidade_canonica</code>.
                </p>
              </div>
            </div>

            {/* 2. Condições Comerciais e Data de Assinatura */}
            <div className="pt-4 border-t border-slate-100">
              <h2 className="text-base font-bold text-slate-900 mb-3">
                2. Condições Comerciais e Data da Venda
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">
                    Data de Assinatura (define política de alçada)
                  </label>
                  <input
                    type="date"
                    required
                    value={dtAssinatura}
                    onChange={(e) => setDtAssinatura(e.target.value)}
                    disabled={!podeVender}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Padrão: 30/11/2026. Antes de 01/07/2025 os tetos eram maiores (5% / 10%).
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">
                    Valor Proposto do Contrato (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={valorContratoStr}
                    onChange={(e) => setValorContratoStr(e.target.value)}
                    disabled={!podeVender || !unidadeSelecionada}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold focus:border-emerald-600 focus:outline-none"
                  />
                  {unidadeSelecionada && podeVender && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      <button
                        type="button"
                        onClick={() => aplicarDescontoPreset(0)}
                        className="text-[11px] px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium"
                      >
                        Tabela (0%)
                      </button>
                      {simulacao.alcadaMaxPct > 0 && simulacao.alcadaMaxPct < 100 && (
                        <button
                          type="button"
                          onClick={() => aplicarDescontoPreset(simulacao.alcadaMaxPct)}
                          className="text-[11px] px-2 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold border border-emerald-200"
                        >
                          Teto ({formatPct(simulacao.alcadaMaxPct)})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => aplicarDescontoPreset(4)}
                        className="text-[11px] px-2 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 font-medium border border-amber-200"
                      >
                        Simular 4,0%
                      </button>
                      <button
                        type="button"
                        onClick={() => aplicarDescontoPreset(9)}
                        className="text-[11px] px-2 py-0.5 rounded bg-purple-50 hover:bg-purple-100 text-purple-800 font-medium border border-purple-200"
                      >
                        Simular 9,0%
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">
                    Forma de Pagamento
                  </label>
                  <select
                    value={formaPagamento}
                    onChange={(e) =>
                      setFormaPagamento(
                        e.target.value as
                          | "À vista"
                          | "Financiamento bancário"
                          | "Direto com a incorporadora"
                      )
                    }
                    disabled={!podeVender}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="Financiamento bancário">
                      Financiamento bancário (10% Entrada + Mensais + Chaves)
                    </option>
                    <option value="Direto com a incorporadora">
                      Direto com a incorporadora (15% Entrada + 24 Mensais + Chaves)
                    </option>
                    <option value="À vista">À vista (Parcela única de Entrada)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">
                    Corretor Responsável (apenas ativos)
                  </label>
                  <select
                    value={idCorretor}
                    onChange={(e) => setIdCorretor(e.target.value)}
                    disabled={!podeVender}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="">Venda direta / sem corretor vinculado</option>
                    {catalogo.corretores_ativos.map((c) => (
                      <option key={c.id_corretor} value={c.id_corretor}>
                        {c.nome} — {c.imobiliaria}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Proteção 10x / Ágio acima da tabela */}
              {simulacao.bloqueado10x && (
                <div className="mt-4 rounded-xl border border-red-300 bg-red-50 p-3.5 flex items-start gap-2.5 text-xs text-red-900">
                  <Ban className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">
                      Bloqueio contra Erro de Escala (10x): Valor superior a 2x a tabela
                    </p>
                    <p className="mt-0.5">
                      Na base legada ocorreram 3 contratos com dígito extra (erro 10x). Valores
                      acima de 2x o preço de tabela são bloqueados preventivamente.
                    </p>
                  </div>
                </div>
              )}

              {simulacao.acimaTabela && !simulacao.bloqueado10x && (
                <label className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3.5 flex items-start gap-2.5 text-xs text-amber-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmarAcimaTabela}
                    onChange={(e) => setConfirmarAcimaTabela(e.target.checked)}
                    className="mt-0.5 rounded border-amber-400 text-emerald-600"
                  />
                  <span>
                    <strong>Confirmação obrigatória de ágio:</strong> Confirmo que o valor do
                    contrato ({formatBRL(simulacao.valorNum)}) é intencionalmente superior ao preço
                    de tabela ({formatBRL(unidadeSelecionada?.preco_tabela ?? 0)}) e não um erro de
                    digitação.
                  </span>
                </label>
              )}
            </div>

            {/* 3. Seleção ou Cadastro de Cliente */}
            <div className="pt-4 border-t border-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Users className="h-4 w-4 text-emerald-600" />
                  3. Comprador (Cliente Existente ou Novo)
                </h2>

                <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-100">
                  <button
                    type="button"
                    disabled={!podeVender}
                    onClick={() => setModoCliente("existente")}
                    className={cn(
                      "px-3 py-1 rounded-md text-xs font-semibold transition-colors",
                      modoCliente === "existente"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    )}
                  >
                    Cliente Existente
                  </button>
                  <button
                    type="button"
                    disabled={!podeVender}
                    onClick={() => setModoCliente("novo")}
                    className={cn(
                      "px-3 py-1 rounded-md text-xs font-semibold transition-colors inline-flex items-center gap-1",
                      modoCliente === "novo"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    )}
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Novo Cliente
                  </button>
                </div>
              </div>

              {modoCliente === "existente" ? (
                <div className="space-y-3">
                  <div className="relative">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      value={termoCliente}
                      onChange={(e) => setTermoCliente(e.target.value)}
                      disabled={!podeVender}
                      placeholder="Buscar por nome, CPF (com ou sem pontos), telefone ou #ID..."
                      className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <select
                    value={idPessoaSel}
                    onChange={(e) => setIdPessoaSel(Number(e.target.value))}
                    disabled={!podeVender || listaClientes.length === 0}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm bg-white focus:border-emerald-600 focus:outline-none"
                  >
                    {listaClientes.length === 0 ? (
                      <option value={0}>Nenhum cliente encontrado para a busca</option>
                    ) : (
                      listaClientes.map((p) => (
                        <option key={p.id_pessoa} value={p.id_pessoa}>
                          #{p.id_pessoa} · {p.nome} — CPF: {formatCPF(p.cpf)} · {p.cidade}/{p.uf}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Nome Completo *
                      </label>
                      <input
                        type="text"
                        required
                        value={novoNome}
                        onChange={(e) => setNovoNome(e.target.value)}
                        placeholder="Ex.: Helena Ribeiro Costa"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        CPF (11 dígitos numéricos — sem módulo 11)
                      </label>
                      <input
                        type="text"
                        value={novoCpf}
                        onChange={(e) => setNovoCpf(e.target.value)}
                        placeholder="Ex.: 123.456.789-00"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Telefone com DDD *
                      </label>
                      <input
                        type="text"
                        required
                        value={novoTelefone}
                        onChange={(e) => setNovoTelefone(e.target.value)}
                        placeholder="Ex.: (91) 98888-7777"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Cidade *
                      </label>
                      <input
                        type="text"
                        required
                        value={novoCidade}
                        onChange={(e) => setNovoCidade(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          UF *
                        </label>
                        <select
                          value={novoUf}
                          onChange={(e) => setNovoUf(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm bg-white"
                        >
                          {UFS_BR.map((uf) => (
                            <option key={uf} value={uf}>
                              {uf}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Origem *
                        </label>
                        <select
                          value={novoOrigem}
                          onChange={(e) => setNovoOrigem(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm bg-white"
                        >
                          {(catalogo.origens_clientes.length > 0
                            ? catalogo.origens_clientes
                            : ["Plantão", "Site", "Instagram", "Indicação", "Feirão"]
                          ).map((orig) => (
                            <option key={orig} value={orig}>
                              {orig}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Alerta Preventivo de Duplicidade Cadastral */}
                  {duplicatasDetectadas.length > 0 && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2.5 text-xs text-amber-950">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-bold">
                            Alerta Preventivo de Duplicidade de Cliente ({duplicatasDetectadas.length}{" "}
                            correspondência encontrada)
                          </p>
                          <p className="text-amber-800 mt-0.5">
                            Para evitar os 65 cadastros duplicados observados no legado, recomendamos
                            reaproveitar o cadastro canônico existente:
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        {duplicatasDetectadas.map((dup) => (
                          <div
                            key={dup.id_pessoa_canonico}
                            className="flex flex-wrap items-center justify-between gap-2 bg-white border border-amber-200 rounded-lg px-3 py-2"
                          >
                            <div>
                              <span className="font-bold">
                                #{dup.id_pessoa_canonico} · {dup.nome_canonico}
                              </span>{" "}
                              <span className="text-slate-600">
                                (CPF: {formatCPF(dup.cpf_canonico)} · {dup.telefone} · {dup.cidade}/
                                {dup.uf})
                              </span>
                              <span className="ml-2 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                                Match: {dup.motivo_match === "CPF" ? "CPF idêntico" : "Nome + Telefone"}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setModoCliente("existente");
                                setTermoCliente(String(dup.id_pessoa_canonico));
                                setIdPessoaSel(dup.id_pessoa_canonico);
                              }}
                              className="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs"
                            >
                              Usar cadastro #{dup.id_pessoa_canonico}
                            </button>
                          </div>
                        ))}
                      </div>

                      <label className="flex items-center gap-2 pt-1 cursor-pointer font-medium text-amber-900">
                        <input
                          type="checkbox"
                          checked={confirmarDuplicidadeCliente}
                          onChange={(e) => setConfirmarDuplicidadeCliente(e.target.checked)}
                          className="rounded border-amber-400"
                        />
                        Trata-se de homônimo/novo cadastro intencional — confirmar criação mesmo
                        assim.
                      </label>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-100 flex items-center justify-end">
              <button
                type="submit"
                disabled={
                  !podeVender ||
                  !unidadeSelecionada ||
                  !simulacao.valorValido ||
                  simulacao.bloqueado10x ||
                  (simulacao.acimaTabela && !confirmarAcimaTabela) ||
                  enviandoVenda
                }
                className="rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold px-6 py-3 text-sm shadow-sm transition-colors"
              >
                {enviandoVenda
                  ? "Processando transação..."
                  : simulacao.cabeNaAlcada
                    ? "Confirmar Venda Direta (Nasce Ativo)"
                    : "Registrar Venda Acima da Alçada (Reservar & Enviar p/ Aprovação)"}
              </button>
            </div>
          </form>

          {/* Painel Lateral — Simulador de Alçada e Resumo em Tempo Real */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500">
                  Simulador de Alçada Temporal
                </h3>
                <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                  {formatDateBR(dtAssinatura)}
                </span>
              </div>

              {unidadeSelecionada ? (
                <>
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1">
                    <p className="text-xs font-semibold text-emerald-700">
                      {unidadeSelecionada.nome_projeto} ({unidadeSelecionada.fase_projeto})
                    </p>
                    <p className="text-sm font-bold text-slate-900">
                      {unidadeSelecionada.identificador_completo}
                    </p>
                    {unidadeSelecionada.flag_divergencia_legado === 1 && (
                      <p className="text-[11px] text-blue-700 bg-blue-50 border border-blue-200 rounded px-2 py-1 mt-1">
                        Unidade recuperada ao estoque vendável pela reconciliação canônica (status
                        bruto legado: &ldquo;{unidadeSelecionada.situacao_bruta}&rdquo;).
                      </p>
                    )}
                  </div>

                  <dl className="space-y-2.5 text-sm">
                    <div className="flex justify-between">
                      <dt className="text-slate-600">Preço de Tabela:</dt>
                      <dd className="font-semibold text-slate-900">
                        {formatBRL(unidadeSelecionada.preco_tabela)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-600">Valor do Contrato:</dt>
                      <dd className="font-bold text-slate-900">
                        {simulacao.valorValido ? formatBRL(simulacao.valorNum) : "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-600">Desconto Calculado:</dt>
                      <dd
                        className={cn(
                          "font-bold",
                          simulacao.acimaTabela
                            ? "text-blue-700"
                            : simulacao.cabeNaAlcada
                              ? "text-emerald-700"
                              : "text-amber-700"
                        )}
                      >
                        {!simulacao.valorValido
                          ? "—"
                          : simulacao.acimaTabela
                            ? `Ágio +${formatBRL(simulacao.valorNum - unidadeSelecionada.preco_tabela)}`
                            : `${formatBRL(simulacao.descontoRs)} (${formatPct(Math.max(0, simulacao.descontoPct))})`}
                      </dd>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-slate-100">
                      <dt className="text-slate-600">
                        Sua Alçada ({formatPerfilLabel(usuario.perfil)}):
                      </dt>
                      <dd className="font-bold text-slate-900">
                        {podeVender ? `até ${formatPct(simulacao.alcadaMaxPct)}` : "0,00% (Bloqueado)"}
                      </dd>
                    </div>
                  </dl>

                  {podeVender && simulacao.valorValido && !simulacao.bloqueado10x && (
                    <div
                      className={cn(
                        "rounded-xl border p-3.5 text-xs space-y-1",
                        simulacao.cabeNaAlcada
                          ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                          : "bg-amber-50 border-amber-200 text-amber-900"
                      )}
                    >
                      <p className="font-bold flex items-center gap-1.5">
                        {simulacao.cabeNaAlcada ? (
                          <>
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            Dentro da Alçada → Nasce ATIVO
                          </>
                        ) : (
                          <>
                            <Clock className="h-4 w-4 text-amber-600" />
                            Acima da Alçada → AGUARDANDO APROVAÇÃO
                          </>
                        )}
                      </p>
                      <p className="leading-relaxed">
                        {simulacao.cabeNaAlcada ? (
                          <>
                            A unidade passará imediatamente para <strong>Vendida</strong> e o
                            cronograma de parcelas será gerado no ato.
                          </>
                        ) : (
                          <>
                            A unidade ficará bloqueada como <strong>Reservada</strong>. Exigirá
                            aprovação de outro usuário com perfil{" "}
                            <strong>
                              {simulacao.perfilAprovadorExigido
                                ? `${formatPerfilLabel(simulacao.perfilAprovadorExigido.perfil)} (teto ${formatPct(simulacao.perfilAprovadorExigido.teto)})`
                                : "Diretoria"}
                            </strong>
                            .
                          </>
                        )}
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs text-slate-500">
                  Selecione uma unidade disponível para visualizar o cálculo de desconto e alçada.
                </p>
              )}
            </div>

            {/* Tabela de Referência da Política de Desconto */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
                <Info className="h-3.5 w-3.5 text-slate-400" />
                Tabela Oficial · Política de Desconto
              </h4>
              <div className="space-y-2 text-xs">
                {catalogo.politicas_desconto.map((p) => {
                  const ativaNaData =
                    p.vigencia_inicio <= dtAssinatura &&
                    (p.vigencia_fim === null || dtAssinatura <= p.vigencia_fim);
                  return (
                    <div
                      key={p.id_politica}
                      className={cn(
                        "flex items-center justify-between rounded-lg px-2.5 py-1.5 border",
                        ativaNaData && p.perfil === usuario.perfil
                          ? "border-emerald-500 bg-emerald-50 font-semibold text-emerald-950"
                          : ativaNaData
                            ? "border-slate-200 bg-slate-50 text-slate-800"
                            : "border-slate-100 text-slate-400"
                      )}
                    >
                      <div>
                        <span>{formatPerfilLabel(p.perfil)}</span>
                        <span className="block text-[10px] opacity-80">
                          {formatDateBR(p.vigencia_inicio)} até{" "}
                          {p.vigencia_fim ? formatDateBR(p.vigencia_fim) : "vigente"}
                        </span>
                      </div>
                      <span className="font-bold">{formatPct(p.desconto_max_pct)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* ===================================================================
          ABA 2 — FILA DE APROVAÇÕES
         =================================================================== */}
      {abaAtiva === "aprovacoes" && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Fila de Vendas Aguardando Aprovação ({fila.length})
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Regra literal do edital: tanto para <strong>aprovar</strong> quanto para{" "}
                <strong>reprovar</strong>, o usuário não pode ter registrado a venda e precisa ter
                alçada vigente na data de assinatura capaz de cobrir o desconto solicitado.
              </p>
            </div>
            <span className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 shrink-0">
              Logado como: {usuario.nome} ({formatPerfilLabel(usuario.perfil)})
            </span>
          </div>

          {fila.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
              <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto mb-3" />
              <h3 className="text-base font-bold text-slate-900">
                Nenhuma venda pendente de aprovação
              </h3>
              <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                Registre uma venda com desconto acima da alçada na aba &ldquo;Registrar Venda&rdquo;
                para vê-la entrar imediatamente nesta fila com a unidade reservada.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {fila.map((item) => {
                const emProcessamento = processandoAprovId === item.id_contrato;
                return (
                  <div
                    key={item.id_contrato}
                    className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800">
                            Contrato #{item.id_contrato} · Aguardando Aprovação
                          </span>
                          <span className="text-xs font-semibold text-emerald-700">
                            {item.nome_projeto}
                          </span>
                          <span className="text-xs text-slate-500">
                            Assinatura: {formatDateBR(item.dt_assinatura)}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-slate-900">
                          {item.identificador_unidade}
                        </h3>
                        <p className="text-xs text-slate-600">
                          <strong>Comprador:</strong> {item.nome_cliente} (CPF:{" "}
                          {formatCPF(item.cpf_cliente)}) · <strong>Pagamento:</strong>{" "}
                          {item.forma_pagamento} · <strong>Corretor:</strong>{" "}
                          {item.nome_corretor
                            ? `${item.nome_corretor} (${item.imobiliaria_corretor})`
                            : "Venda direta"}
                        </p>
                        <p className="text-xs text-slate-600">
                          <strong>Registrado por:</strong> {item.nome_registrador} (
                          {formatPerfilLabel(item.perfil_registrador)} — teto{" "}
                          {formatPct(item.alcada_registrador_pct)} na data)
                        </p>
                      </div>

                      <div className="grid grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3 text-right shrink-0">
                        <div>
                          <span className="block text-[11px] text-slate-500">Preço Tabela</span>
                          <span className="text-xs font-semibold text-slate-800">
                            {formatBRL(item.preco_tabela)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[11px] text-slate-500">Valor Proposto</span>
                          <span className="text-xs font-bold text-slate-900">
                            {formatBRL(item.valor_contrato)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[11px] text-slate-500">Desconto</span>
                          <span className="text-sm font-extrabold text-amber-700">
                            {formatPct(item.desconto_pct)}
                          </span>
                          <span className="block text-[10px] text-slate-500">
                            ({formatBRL(item.desconto_rs)} · Exige{" "}
                            {formatPerfilLabel(item.perfil_exigido)})
                          </span>
                        </div>
                      </div>
                    </div>

                    {!item.pode_decidir && item.motivo_bloqueio && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-slate-700">
                        <Ban className="h-4 w-4 text-red-500 shrink-0" />
                        <span>{item.motivo_bloqueio}</span>
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
                      <input
                        type="text"
                        disabled={!item.pode_decidir || emProcessamento}
                        value={obsPorContrato[item.id_contrato] || ""}
                        onChange={(e) =>
                          setObsPorContrato((prev) => ({
                            ...prev,
                            [item.id_contrato]: e.target.value,
                          }))
                        }
                        placeholder="Observação / justificativa da decisão (opcional)..."
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-100 focus:border-emerald-600 focus:outline-none"
                      />

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={!item.pode_decidir || emProcessamento}
                          onClick={() => handleDecisaoAprovacao(item.id_contrato, "reprovar")}
                          className="rounded-lg border border-red-300 bg-white hover:bg-red-50 disabled:opacity-45 disabled:cursor-not-allowed text-red-700 font-semibold px-4 py-2 text-xs transition-colors"
                        >
                          Reprovar & Liberar Unidade
                        </button>
                        <button
                          type="button"
                          disabled={!item.pode_decidir || emProcessamento}
                          onClick={() => handleDecisaoAprovacao(item.id_contrato, "aprovar")}
                          className="rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold px-4 py-2 text-xs shadow-sm transition-colors"
                        >
                          {emProcessamento ? "Processando..." : "Aprovar Venda"}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================
          ABA 3 — CONTRATOS ATIVOS & DISTRATO
         =================================================================== */}
      {abaAtiva === "distratos" && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Contratos Ativos Elegíveis a Distrato (
                  {formatInt(contratosData.total_ativos_elegiveis)})
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  O distrato encerra o contrato, suspende a cobrança das parcelas em aberto (
                  <code className="bg-slate-100 px-1 rounded">cancelada_distrato = 1</code> sem
                  apagar registros) e devolve a unidade para disponível — protegendo unidades com
                  venda dupla legada.
                </p>
              </div>
              {!podeDistratar && (
                <span className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800">
                  Perfil Comercial: consulta habilitada (distrato restrito a Gerência, Diretoria e
                  Financeiro)
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-7 relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  value={buscaDistrato}
                  onChange={(e) => setBuscaDistrato(e.target.value)}
                  placeholder="Buscar por #contrato, #unidade, cliente, CPF ou bloco/número..."
                  className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div className="md:col-span-5 relative">
                <Filter className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
                <select
                  value={filtroProjetoDistrato}
                  onChange={(e) => setFiltroProjetoDistrato(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm bg-white focus:border-emerald-600 focus:outline-none"
                >
                  <option value="">Todos os 14 Empreendimentos</option>
                  {catalogo.projetos.map((p) => (
                    <option key={p.id_projeto} value={p.id_projeto}>
                      P{String(p.id_projeto).padStart(2, "0")} · {p.nome}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-slate-600 uppercase tracking-wider font-semibold">
                  <tr>
                    <th className="px-4 py-3 text-left">Contrato</th>
                    <th className="px-4 py-3 text-left">Projeto & Unidade</th>
                    <th className="px-4 py-3 text-left">Cliente</th>
                    <th className="px-4 py-3 text-right">Valor Contrato</th>
                    <th className="px-4 py-3 text-right">Carteira em Aberto</th>
                    <th className="px-4 py-3 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {carregandoContratos ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        Carregando contratos ativos...
                      </td>
                    </tr>
                  ) : contratosData.contratos.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        Nenhum contrato ativo encontrado com os filtros aplicados.
                      </td>
                    </tr>
                  ) : (
                    contratosData.contratos.map((c) => (
                      <tr key={c.id_contrato} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-bold text-slate-900">#{c.id_contrato}</div>
                          <div className="text-[11px] text-slate-500">
                            Assin.: {formatDateBR(c.dt_assinatura)}
                          </div>
                          {c.flag_venda_dupla === 1 && (
                            <span className="inline-block mt-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                              Venda Dupla Legada
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-emerald-800">{c.nome_projeto}</div>
                          <div className="text-slate-700 font-medium">
                            {c.identificador_unidade}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{c.nome_cliente}</div>
                          <div className="text-[11px] text-slate-500">
                            CPF: {formatCPF(c.cpf_cliente)} · {c.forma_pagamento}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="font-bold text-slate-900">
                            {formatBRL(c.valor_contrato)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Desc.: {formatPct(Math.max(0, c.desconto_pct))}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="font-bold text-slate-900">
                            {formatBRL(c.saldo_aberto_rs)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {c.qtd_parcelas_abertas} de {c.total_parcelas} parc. em aberto
                          </div>
                          {c.atraso_gt30_rs > 0 && (
                            <div className="text-[10px] font-semibold text-red-600">
                              Atraso &gt;30d: {formatBRL(c.atraso_gt30_rs)}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            disabled={!podeDistratar}
                            title={
                              podeDistratar
                                ? "Abrir simulação e confirmação de distrato"
                                : "Perfil Comercial não realiza distrato"
                            }
                            onClick={() => {
                              setModalDistrato(c);
                              setDtDistratoModal(
                                c.dt_assinatura > DATA_REFERENCIA_OFICIAL
                                  ? c.dt_assinatura
                                  : DATA_REFERENCIA_OFICIAL
                              );
                              setMotivoDistratoModal("");
                            }}
                            className="rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 disabled:opacity-40 disabled:cursor-not-allowed text-red-700 font-semibold px-3 py-1.5 text-xs transition-colors"
                          >
                            Distratar
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
          MODAL DE CONFIRMAÇÃO DE DISTRATO
         =================================================================== */}
      {modalDistrato && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <span className="text-[11px] uppercase tracking-wider text-red-300 font-bold">
                  Rescisão Contratual & Suspensão de Cobrança
                </span>
                <h3 className="text-lg font-bold">
                  Distratar Contrato #{modalDistrato.id_contrato}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalDistrato(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmarDistrato} className="p-6 space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1">
                <p>
                  <strong>Empreendimento:</strong> {modalDistrato.nome_projeto}
                </p>
                <p>
                  <strong>Unidade:</strong> {modalDistrato.identificador_unidade}
                </p>
                <p>
                  <strong>Comprador:</strong> {modalDistrato.nome_cliente} (CPF:{" "}
                  {formatCPF(modalDistrato.cpf_cliente)})
                </p>
                <p>
                  <strong>Assinatura:</strong> {formatDateBR(modalDistrato.dt_assinatura)} ·{" "}
                  <strong>Valor do Contrato:</strong> {formatBRL(modalDistrato.valor_contrato)}
                </p>
              </div>

              {/* Resumo de Impacto Financeiro e de Estoque */}
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-2 text-xs text-red-950">
                <p className="font-bold text-sm text-red-900">
                  Impacto Imediato da Operação de Distrato:
                </p>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    <strong>{modalDistrato.qtd_parcelas_abertas} parcela(s) em aberto</strong>{" "}
                    deixarão de ser cobradas (marcadas com{" "}
                    <code className="bg-red-100 px-1 rounded">cancelada_distrato = 1</code>, sem
                    exclusão física).
                  </li>
                  <li>
                    Montante total suspenso da carteira a receber:{" "}
                    <strong className="text-sm">{formatBRL(modalDistrato.saldo_aberto_rs)}</strong>.
                  </li>
                  <li>
                    {modalDistrato.qtd_contratos_vigentes > 1 ? (
                      <span className="font-semibold text-amber-900">
                        Proteção de Venda Dupla Legada: Esta unidade possui{" "}
                        {modalDistrato.qtd_contratos_vigentes} contratos vigentes simultâneos. Ao
                        distratar este contrato, a unidade permanecerá como{" "}
                        <strong>&lsquo;Vendida&rsquo;</strong> para proteger o outro comprador ativo.
                      </span>
                    ) : (
                      <span>
                        A unidade retornará imediatamente para{" "}
                        <strong>&lsquo;Disponível&rsquo;</strong> no estoque comercial.
                      </span>
                    )}
                  </li>
                </ul>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-700 mb-1">
                  Data Efetiva do Distrato * (mín.: {formatDateBR(modalDistrato.dt_assinatura)})
                </label>
                <input
                  type="date"
                  required
                  min={modalDistrato.dt_assinatura}
                  value={dtDistratoModal}
                  onChange={(e) => setDtDistratoModal(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-700 mb-1">
                  Motivo / Observação de Auditoria
                </label>
                <textarea
                  rows={2}
                  value={motivoDistratoModal}
                  onChange={(e) => setMotivoDistratoModal(e.target.value)}
                  placeholder="Ex.: Distrato amigável a pedido do comprador / inadimplência de entrada..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalDistrato(null)}
                  className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviandoDistrato}
                  className="rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold px-5 py-2 text-xs shadow-sm"
                >
                  {enviandoDistrato ? "Registrando Distrato..." : "Confirmar Distrato Definitivo"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
