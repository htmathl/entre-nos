import { createClient } from "@/lib/supabase/client";

export type Moeda = "BRL" | "USD" | "EUR";
export type Recorrencia = "semanal" | "mensal" | "anual" | "unica";
export type FonteRenda = "salario" | "pix_devolucao" | "receita_extraordinaria";
export type Banco = "itau" | "inter" | "caixa" | "mercado_pago";
export type Bandeira = "visa" | "mastercard" | "elo";
export type OrigemDespesa = "manual" | "fatura";
export type StatusAporte = "planejado" | "guardado" | "nao_guardado";
export type TipoRegraDia = "dia_fixo" | "ultimo_dia" | "dia_util";
export type TipoAdiantamento = "percentual_bruto" | "valor_fixo";

export interface Pessoa {
  id: string;
  nome_pessoa: string;
  apelido: string;
}

export interface Categoria {
  id: number;
  nome_categoria: string;
}

export interface Cartao {
  id: number;
  nome_cartao: string;
  banco: Banco;
  bandeira: Bandeira | null;
  fk_id_pessoa: string | null;
  pessoa_apelido: string | null;
}

export interface Despesa {
  id: number;
  nome_despesa: string;
  data_despesa: string;
  data_inicio: string | null;
  data_fim: string | null;
  recorrencia: Recorrencia;
  eh_projecao: boolean;
  valor_original: string;
  moeda: Moeda;
  valor_brl: string;
  taxa_cambio: string | null;
  n_parcela: number;
  total_parcelas: number;
  origem: OrigemDespesa;
  fk_id_importacao: number | null;
  fk_id_compra_parcelada: number | null;
  fk_id_categoria: number | null;
  categoria_nome: string | null;
  fk_id_cartao: number | null;
  cartao_nome: string | null;
  fk_id_pessoa: string;
  pessoa_apelido: string;
}

export interface DespesaCreatePayload {
  nome_despesa: string;
  data_despesa: string;
  valor_original: number;
  moeda: Moeda;
  taxa_cambio_manual?: number | null;
  recorrencia: Recorrencia;
  data_fim: string | null;
  total_parcelas: number;
  valor_e_total: boolean;
  fk_id_categoria: number | null;
  fk_id_cartao: number | null;
  fk_id_pessoa: string | null;
}

export interface DespesaUpdatePayload {
  nome_despesa?: string;
  data_despesa?: string;
  valor_original?: number;
  moeda?: Moeda;
  taxa_cambio_manual?: number | null;
  recorrencia?: Recorrencia;
  data_fim?: string | null;
  fk_id_categoria?: number | null;
  fk_id_cartao?: number | null;
  fk_id_pessoa?: string | null;
}

export interface Entrada {
  id: number;
  nome_entrada: string;
  data_entrada: string;
  data_inicio: string | null;
  data_fim: string | null;
  eh_projecao: boolean;
  origem_salario_id: number | null;
  valor: string;
  recorrencia: Recorrencia;
  fonte_renda: FonteRenda;
  fk_id_pessoa: string;
  pessoa_apelido: string;
}

export interface DescontoSalarioItem {
  nome: string;
  valor: number;
}

export interface SalarioCalculo {
  salario_bruto: string;
  inss_calculado: string;
  irrf_calculado: string;
  inss_efetivo: string;
  irrf_efetivo: string;
  total_outros_descontos: string;
  total_descontos: string;
  salario_liquido: string;
  valor_adiantamento_brl: string;
  valor_fechamento_brl: string;
}

export interface Salario {
  id: number;
  nome: string;
  salario_bruto: string;
  dependentes: number;
  inss_manual: string | null;
  irrf_manual: string | null;
  outros_descontos: Array<{ nome: string; valor: string | number }>;
  pago_em_duas_vezes: boolean;
  tipo_adiantamento: TipoAdiantamento;
  valor_adiantamento: string;
  regra_dia_1: TipoRegraDia;
  dia_1: number;
  regra_dia_2: TipoRegraDia;
  dia_2: number;
  data_inicio: string;
  data_fim: string | null;
  fk_id_pessoa: string;
  pessoa_apelido: string;
  calculo: SalarioCalculo;
}

export interface SalarioSimulacaoPayload {
  salario_bruto: number;
  dependentes: number;
  inss_manual: number | null;
  irrf_manual: number | null;
  outros_descontos: DescontoSalarioItem[];
  pago_em_duas_vezes: boolean;
  tipo_adiantamento: TipoAdiantamento;
  valor_adiantamento: number;
}

export interface SalarioCreatePayload extends SalarioSimulacaoPayload {
  nome: string;
  regra_dia_1: TipoRegraDia;
  dia_1: number;
  regra_dia_2: TipoRegraDia;
  dia_2: number;
  data_inicio: string;
  data_fim: string | null;
  fk_id_pessoa: string | null;
}

export type SalarioUpdatePayload = Partial<SalarioCreatePayload>;

export interface EntradaCreatePayload {
  nome_entrada: string;
  data_entrada: string;
  valor: number;
  recorrencia: Recorrencia;
  data_fim: string | null;
  fonte_renda: FonteRenda;
  fk_id_pessoa: string | null;
}

export type EntradaUpdatePayload = Partial<EntradaCreatePayload>;

export interface Reserva {
  id: number;
  nome: string;
  banco: Banco;
  meta: string | null;
  compartilhada: boolean;
  fk_id_pessoa: string;
  pessoa_apelido: string;
  total_guardado: string;
  total_planejado: string;
}

export interface ReservaCreatePayload {
  nome: string;
  banco: Banco;
  meta: number | null;
  compartilhada: boolean;
  fk_id_pessoa: string | null;
}

export interface Aporte {
  id: number;
  fk_id_reserva: number;
  reserva_nome: string;
  valor: string;
  data_prevista: string;
  recorrencia: Recorrencia;
  status: StatusAporte;
  data_realizacao: string | null;
  fk_id_pessoa: string;
  pessoa_apelido: string;
}

export interface AporteCreatePayload {
  fk_id_reserva: number;
  valor: number;
  data_prevista: string;
  recorrencia: Recorrencia;
  status: StatusAporte;
  data_realizacao: string | null;
  fk_id_pessoa: string | null;
}

export interface BreakdownItem {
  label: string;
  total_brl: string;
}

export interface ResumoMensal {
  periodo: string;
  total_despesas_brl: string;
  total_entradas_brl: string;
  total_salario_bruto_brl: string;
  total_descontos_folha_brl: string;
  saldo_brl: string;
  total_guardado_brl: string;
  total_planejado_brl: string;
  por_categoria: BreakdownItem[];
  por_pessoa: BreakdownItem[];
  por_cartao: BreakdownItem[];
}

export interface Cotacao {
  moeda: Moeda;
  taxa_brl: string;
  fonte: string;
  atualizado_em: string | null;
}

export const BANCO_LABELS: Record<Banco, string> = {
  itau: "Itaú",
  inter: "Inter",
  caixa: "Caixa",
  mercado_pago: "Mercado Pago",
};

export const BANDEIRA_LABELS: Record<Bandeira, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  elo: "Elo",
};

export const RECORRENCIA_LABELS: Record<Recorrencia, string> = {
  unica: "Única",
  semanal: "Semanal",
  mensal: "Mensal",
  anual: "Anual",
};

export const FONTE_RENDA_LABELS: Record<FonteRenda, string> = {
  salario: "Salário",
  pix_devolucao: "Pix / Devolução",
  receita_extraordinaria: "Extraordinária",
};

export const STATUS_APORTE_LABELS: Record<StatusAporte, string> = {
  planejado: "Planejado",
  guardado: "Guardado",
  nao_guardado: "Não guardado",
};

export const REGRA_DIA_LABELS: Record<TipoRegraDia, string> = {
  dia_fixo: "Dia fixo do mês",
  dia_util: "N-ésimo dia útil",
  ultimo_dia: "Último dia do mês",
};

export const TIPO_ADIANTAMENTO_LABELS: Record<TipoAdiantamento, string> = {
  percentual_bruto: "% do salário bruto",
  valor_fixo: "Valor fixo (R$)",
};

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new ApiError(401, "Sessão expirada. Faça login novamente.");
  }

  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${session.access_token}`);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`/api/financeiro${path}`, {
    ...init,
    headers,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;

  if (!response.ok) {
    const detail =
      data && typeof data === "object" && "detail" in data
        ? String(data.detail)
        : `Erro HTTP ${response.status}`;
    throw new ApiError(response.status, detail);
  }

  return data as T;
}

function buildQuery(params: Record<string, string | number | null | undefined>): string {
  const qs = new URLSearchParams();
  for (const [key, val] of Object.entries(params)) {
    if (val !== undefined && val !== null && val !== "") {
      qs.set(key, String(val));
    }
  }
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : "";
}

export const financeiroApi = {
  listPessoas: () => apiRequest<Pessoa[]>("/pessoas"),
  getCambio: () => apiRequest<Cotacao[]>("/cambio"),
  getResumo: (mes: string, pessoa_id?: string | null) =>
    apiRequest<ResumoMensal>(`/resumo${buildQuery({ mes, pessoa_id })}`),

  listCategorias: () => apiRequest<Categoria[]>("/categorias"),
  createCategoria: (nome_categoria: string) =>
    apiRequest<Categoria>("/categorias", {
      method: "POST",
      body: JSON.stringify({ nome_categoria }),
    }),
  deleteCategoria: (id: number) =>
    apiRequest<void>(`/categorias/${id}`, { method: "DELETE" }),

  listCartoes: (pessoa_id?: string | null) =>
    apiRequest<Cartao[]>(`/cartoes${buildQuery({ pessoa_id })}`),
  createCartao: (payload: {
    nome_cartao: string;
    banco: Banco;
    bandeira: Bandeira | null;
    fk_id_pessoa: string | null;
  }) =>
    apiRequest<Cartao>("/cartoes", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteCartao: (id: number) =>
    apiRequest<void>(`/cartoes/${id}`, { method: "DELETE" }),

  listDespesas: (filters: {
    mes?: string;
    categoria_id?: number | null;
    cartao_id?: number | null;
    pessoa_id?: string | null;
    q?: string;
  }) => apiRequest<Despesa[]>(`/despesas${buildQuery(filters)}`),
  createDespesa: (payload: DespesaCreatePayload) =>
    apiRequest<Despesa[]>("/despesas", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateDespesa: (id: number, payload: DespesaUpdatePayload) =>
    apiRequest<Despesa>(`/despesas/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteDespesa: (id: number, apagarTodasParcelas = false) =>
    apiRequest<void>(
      `/despesas/${id}${buildQuery({
        apagar_todas_parcelas: apagarTodasParcelas ? "true" : undefined,
      })}`,
      { method: "DELETE" }
    ),

  listEntradas: (filters: { mes?: string; pessoa_id?: string | null }) =>
    apiRequest<Entrada[]>(`/entradas${buildQuery(filters)}`),
  createEntrada: (payload: EntradaCreatePayload) =>
    apiRequest<Entrada>("/entradas", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateEntrada: (id: number, payload: EntradaUpdatePayload) =>
    apiRequest<Entrada>(`/entradas/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteEntrada: (id: number) =>
    apiRequest<void>(`/entradas/${id}`, { method: "DELETE" }),

  listSalarios: (pessoa_id?: string | null) =>
    apiRequest<Salario[]>(`/salarios${buildQuery({ pessoa_id })}`),
  simularSalario: (payload: SalarioSimulacaoPayload) =>
    apiRequest<SalarioCalculo>("/salarios/simular", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  createSalario: (payload: SalarioCreatePayload) =>
    apiRequest<Salario>("/salarios", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateSalario: (id: number, payload: SalarioUpdatePayload) =>
    apiRequest<Salario>(`/salarios/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteSalario: (id: number) =>
    apiRequest<void>(`/salarios/${id}`, { method: "DELETE" }),

  listReservas: (pessoa_id?: string | null) =>
    apiRequest<Reserva[]>(`/reservas${buildQuery({ pessoa_id })}`),
  createReserva: (payload: ReservaCreatePayload) =>
    apiRequest<Reserva>("/reservas", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteReserva: (id: number) =>
    apiRequest<void>(`/reservas/${id}`, { method: "DELETE" }),

  listAportes: (filters: {
    mes?: string;
    reserva_id?: number | null;
    pessoa_id?: string | null;
  }) => apiRequest<Aporte[]>(`/aportes${buildQuery(filters)}`),
  createAporte: (payload: AporteCreatePayload) =>
    apiRequest<Aporte>("/aportes", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateAporte: (
    id: number,
    payload: Partial<AporteCreatePayload>
  ) =>
    apiRequest<Aporte>(`/aportes/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteAporte: (id: number) =>
    apiRequest<void>(`/aportes/${id}`, { method: "DELETE" }),
};

export function formatMoney(value: string | number, currency: Moeda = "BRL"): string {
  const num = typeof value === "string" ? Number(value) : value;
  if (Number.isNaN(num)) return "R$ 0,00";
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency,
  }).format(num);
}

export function formatDateBR(isoDate: string): string {
  const [y, m, d] = isoDate.split("-");
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function currentMonthISO(): string {
  return todayISO().slice(0, 7);
}

export function shiftMonth(mes: string, delta: number): string {
  const [y, m] = mes.split("-").map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
}

export function formatMonthLabel(mes: string): string {
  const [y, m] = mes.split("-").map(Number);
  const dt = new Date(y, m - 1, 1);
  return new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
  }).format(dt);
}

/** Retorna o último dia do mês anterior ao informado (`YYYY-MM`). */
export function endOfPreviousMonthISO(mes: string): string {
  const [y, m] = mes.split("-").map(Number);
  const dt = new Date(y, m - 1, 0);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}
