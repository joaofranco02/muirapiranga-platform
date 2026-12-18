export const DATA_REFERENCIA_OFICIAL = "2026-11-30";

const brlFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const numberFormatter = new Intl.NumberFormat("pt-BR");

const areaFormatter = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 2,
});

export function formatBRL(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "R$ 0,00";
  return brlFormatter.format(value);
}

export function formatInt(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "0";
  return numberFormatter.format(Math.round(value));
}

export function formatPct(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "0,00%";
  return `${value.toLocaleString("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}%`;
}

export function formatDateBR(isoDate: string | null | undefined): string {
  if (!isoDate) return "—";
  const datePart = isoDate.slice(0, 10);
  const parts = datePart.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatDateTimeBR(isoDateTime: string | null | undefined): string {
  if (!isoDateTime) return "—";
  if (isoDateTime.length === 10) return formatDateBR(isoDateTime);
  const d = new Date(isoDateTime);
  if (Number.isNaN(d.getTime())) return isoDateTime;
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function cleanDigits(value: string | null | undefined): string {
  if (!value) return "";
  return value.replace(/\D+/g, "");
}

export function formatCPF(value: string | null | undefined): string {
  const digits = cleanDigits(value);
  if (digits.length !== 11) return value || "Sem CPF";
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
}

export function formatPhone(value: string | null | undefined): string {
  const digits = cleanDigits(value);
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return value || "—";
}

export function normalizeTextKey(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .trim()
    .replace(/\s+/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function formatUnidadeLabel(u: {
  id_unidade: number;
  bloco: string;
  numero: string;
  tipologia: string;
  area_m2: number;
}): string {
  return `#${u.id_unidade} — Bloco ${u.bloco} · ${u.numero} (${u.tipologia} · ${areaFormatter.format(u.area_m2)} m²)`;
}

export function formatPerfilLabel(perfil: string): string {
  const map: Record<string, string> = {
    comercial: "Comercial",
    gerente_comercial: "Gerente Comercial",
    diretoria: "Diretoria",
    financeiro: "Financeiro",
  };
  return map[perfil] || perfil;
}
