"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import {
  type Aporte,
  type Cartao,
  type Categoria,
  type Cotacao,
  type Despesa,
  type Entrada,
  type Pessoa,
  type Reserva,
  type ResumoMensal,
  type Salario,
  currentMonthISO,
  financeiroApi,
  formatMoney,
  formatMonthLabel,
  shiftMonth,
} from "@/lib/api/financeiro";
import { useFinanceiroRealtime } from "@/lib/supabase/use-financeiro-realtime";
import { NEO_BTN_GHOST, NEO_CARD } from "./financeiro-styles";
import { DespesasTab } from "./despesas-tab";
import { EntradasTab } from "./entradas-tab";
import { ReservasTab } from "./reservas-tab";
import { CadastrosTab } from "./cadastros-tab";

type TabId = "despesas" | "entradas" | "reservas" | "cadastros";

interface FinanceiroDashboardProps {
  currentUserId: string;
}

export function FinanceiroDashboard({ currentUserId }: FinanceiroDashboardProps) {
  const [mes, setMes] = useState<string>(currentMonthISO);
  const [viewMode, setViewMode] = useState<string>(currentUserId);
  const [tab, setTab] = useState<TabId>("despesas");

  const [filterCategoria, setFilterCategoria] = useState("");
  const [filterCartao, setFilterCartao] = useState("");
  const [filterPessoa, setFilterPessoa] = useState("");
  const [filterBusca, setFilterBusca] = useState("");

  const [resumo, setResumo] = useState<ResumoMensal | null>(null);
  const [despesas, setDespesas] = useState<Despesa[]>([]);
  const [entradas, setEntradas] = useState<Entrada[]>([]);
  const [salarios, setSalarios] = useState<Salario[]>([]);
  const [reservas, setReservas] = useState<Reserva[]>([]);
  const [aportes, setAportes] = useState<Aporte[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [cartoes, setCartoes] = useState<Cartao[]>([]);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [cotacoes, setCotacoes] = useState<Cotacao[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activePessoaId = viewMode === "casal" ? null : viewMode;
  const defaultPessoaId = activePessoaId ?? currentUserId;
  const isCasalView = activePessoaId === null;

  const fetchSnapshot = useCallback(async () => {
    const [
      resumoData,
      despesasData,
      entradasData,
      salariosData,
      reservasData,
      aportesData,
      categoriasData,
      cartoesData,
      pessoasData,
    ] = await Promise.all([
      financeiroApi.getResumo(mes, activePessoaId),
      financeiroApi.listDespesas({
        mes,
        categoria_id: filterCategoria ? Number(filterCategoria) : null,
        cartao_id: filterCartao ? Number(filterCartao) : null,
        pessoa_id: activePessoaId ?? (filterPessoa || null),
        q: filterBusca.trim() || undefined,
      }),
      financeiroApi.listEntradas({ mes, pessoa_id: activePessoaId }),
      financeiroApi.listSalarios(activePessoaId),
      financeiroApi.listReservas(activePessoaId),
      financeiroApi.listAportes({ mes, pessoa_id: activePessoaId }),
      financeiroApi.listCategorias(),
      financeiroApi.listCartoes(activePessoaId),
      financeiroApi.listPessoas(),
    ]);

    return {
      resumo: resumoData,
      despesas: despesasData,
      entradas: entradasData,
      salarios: salariosData,
      reservas: reservasData,
      aportes: aportesData,
      categorias: categoriasData,
      cartoes: cartoesData,
      pessoas: pessoasData,
    };
  }, [mes, activePessoaId, filterCategoria, filterCartao, filterPessoa, filterBusca]);

  const applySnapshot = useCallback(
    (data: Awaited<ReturnType<typeof fetchSnapshot>>) => {
      setResumo(data.resumo);
      setDespesas(data.despesas);
      setEntradas(data.entradas);
      setSalarios(data.salarios);
      setReservas(data.reservas);
      setAportes(data.aportes);
      setCategorias(data.categorias);
      setCartoes(data.cartoes);
      setPessoas(data.pessoas);
      setErrorMsg(null);
    },
    []
  );

  const loadData = useCallback(
    async (silent = false) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const snapshot = await fetchSnapshot();
        applySnapshot(snapshot);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Não foi possível carregar os dados do Financeiro."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [fetchSnapshot, applySnapshot]
  );

  useEffect(() => {
    let cancelled = false;
    fetchSnapshot()
      .then((snapshot) => {
        if (!cancelled) {
          applySnapshot(snapshot);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "Não foi possível carregar os dados do Financeiro."
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [fetchSnapshot, applySnapshot]);

  useEffect(() => {
    financeiroApi
      .getCambio()
      .then(setCotacoes)
      .catch(() => {
        // Câmbio é informativo no formulário; falha pontual não bloqueia a tela.
      });
  }, []);

  useFinanceiroRealtime(
    useCallback(() => {
      void loadData(true);
    }, [loadData])
  );

  const saldoNum = resumo ? Number(resumo.saldo_brl) : 0;
  const sortedPessoas = [...pessoas].sort((a, b) =>
    a.id === currentUserId ? -1 : b.id === currentUserId ? 1 : a.apelido.localeCompare(b.apelido)
  );
  const viewOptions: Array<{ id: string; label: string }> = [
    ...(sortedPessoas.length > 0
      ? sortedPessoas.map((p) => ({
          id: p.id,
          label: p.id === currentUserId ? `Meu (${p.apelido})` : p.apelido,
        }))
      : [{ id: currentUserId, label: "Meu" }]),
    { id: "casal", label: "Casal (Tudo)" },
  ];

  return (
    <div className="space-y-6">
      {/* Cabeçalho + seletor de mês + seletor de visão */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-black text-[#fff8e7]">Financeiro</h1>
          <p className="text-xs text-[#fff8e7]/65 capitalize">
            {formatMonthLabel(mes)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            className="inline-flex rounded-lg border-2 border-[#fff8e7]/35 bg-[#1f1f1f] p-0.5"
            role="group"
            aria-label="Selecionar visão financeira"
          >
            {viewOptions.map((opt) => {
              const active = viewMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setViewMode(opt.id);
                    setFilterPessoa("");
                  }}
                  className={`rounded-md px-3 py-1 text-xs font-extrabold transition-colors ${
                    active
                      ? "bg-[#9b59d0] text-[#fff8e7]"
                      : "text-[#fff8e7]/70 hover:text-[#fff433]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
          <button
            type="button"
            className={NEO_BTN_GHOST}
            onClick={() => setMes((m) => shiftMonth(m, -1))}
            aria-label="Mês anterior"
          >
            <ChevronLeft className="size-4" />
          </button>
          <span className="min-w-24 text-center text-sm font-black text-[#fff433]">
            {mes}
          </span>
          <button
            type="button"
            className={NEO_BTN_GHOST}
            onClick={() => setMes((m) => shiftMonth(m, 1))}
            aria-label="Próximo mês"
          >
            <ChevronRight className="size-4" />
          </button>
          <button
            type="button"
            className={NEO_BTN_GHOST}
            onClick={() => void loadData(true)}
            disabled={refreshing}
            aria-label="Atualizar dados"
          >
            <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
          </button>
          </div>
        </div>
      </div>

      {/* Erro global */}
      {errorMsg ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border-2 border-[#ff6b6b] bg-[#ff6b6b]/15 px-4 py-3 text-sm font-bold text-[#ffd6d6]"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            className="text-xs underline"
            onClick={() => setErrorMsg(null)}
          >
            Dispensar
          </button>
        </div>
      ) : null}

      {/* Cards de resumo do mês */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className={NEO_CARD}>
          <p className="text-xs font-bold uppercase text-[#fff8e7]/65">Entradas</p>
          <p className="mt-1 text-lg font-black text-[#80ed99] sm:text-xl">
            {resumo ? formatMoney(resumo.total_entradas_brl, "BRL") : "—"}
          </p>
          {resumo && Number(resumo.total_salario_bruto_brl) > 0 ? (
            <p className="text-[11px] text-[#fff8e7]/60">
              Bruto {formatMoney(resumo.total_salario_bruto_brl, "BRL")} (−
              {formatMoney(resumo.total_descontos_folha_brl, "BRL")})
            </p>
          ) : null}
        </div>
        <div className={NEO_CARD}>
          <p className="text-xs font-bold uppercase text-[#fff8e7]/65">Despesas</p>
          <p className="mt-1 text-lg font-black text-[#fff433] sm:text-xl">
            {resumo ? formatMoney(resumo.total_despesas_brl, "BRL") : "—"}
          </p>
        </div>
        <div className={NEO_CARD}>
          <p className="text-xs font-bold uppercase text-[#fff8e7]/65">Saldo do mês</p>
          <p
            className={`mt-1 text-lg font-black sm:text-xl ${
              saldoNum >= 0 ? "text-[#80ed99]" : "text-[#ff6b6b]"
            }`}
          >
            {resumo ? formatMoney(resumo.saldo_brl, "BRL") : "—"}
          </p>
        </div>
        <div className={NEO_CARD}>
          <p className="text-xs font-bold uppercase text-[#fff8e7]/65">Guardado</p>
          <p className="mt-1 text-lg font-black text-[#d8b4fe] sm:text-xl">
            {resumo ? formatMoney(resumo.total_guardado_brl, "BRL") : "—"}
          </p>
          {resumo && Number(resumo.total_planejado_brl) > 0 ? (
            <p className="text-[11px] text-[#fff8e7]/60">
              +{formatMoney(resumo.total_planejado_brl, "BRL")} planejado
            </p>
          ) : null}
        </div>
      </div>

      {/* Breakdown rápido por categoria e pessoa */}
      {resumo && (resumo.por_categoria.length > 0 || (isCasalView && resumo.por_pessoa.length > 0)) ? (
        <div className={`grid gap-3 ${isCasalView ? "md:grid-cols-2" : ""}`}>
          <div className={NEO_CARD}>
            <p className="mb-2 text-xs font-bold uppercase text-[#fff8e7]/70">
              Por categoria
            </p>
            <div className="flex flex-wrap gap-2">
              {resumo.por_categoria.map((item) => (
                <span
                  key={item.label}
                  className="rounded border border-[#fff8e7]/25 bg-[#1f1f1f] px-2.5 py-1 text-xs"
                >
                  <strong>{item.label}:</strong> {formatMoney(item.total_brl, "BRL")}
                </span>
              ))}
            </div>
          </div>

          {isCasalView ? (
            <div className={NEO_CARD}>
              <p className="mb-2 text-xs font-bold uppercase text-[#fff8e7]/70">
                Por pessoa
              </p>
              <div className="flex flex-wrap gap-2">
                {resumo.por_pessoa.map((item) => (
                  <span
                    key={item.label}
                    className="rounded border border-[#fff433]/40 bg-[#1f1f1f] px-2.5 py-1 text-xs"
                  >
                    <strong>{item.label}:</strong> {formatMoney(item.total_brl, "BRL")}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Abas */}
      <div className="flex flex-wrap gap-2 border-b-2 border-[#fff8e7]/20 pb-3">
        {(
          [
            ["despesas", `Despesas (${despesas.length})`],
            ["entradas", `Entradas (${entradas.length})`],
            ["reservas", `Reservas (${reservas.length})`],
            ["cadastros", "Categorias & Cartões"],
          ] as [TabId, string][]
        ).map(([id, label]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-lg border-2 px-3.5 py-1.5 text-sm font-extrabold transition-all ${
                active
                  ? "border-[#fff8e7] bg-[#9b59d0] text-[#fff8e7] shadow-[2px_3px_0px_0px_#fff433]"
                  : "border-[#fff8e7]/30 bg-[#1f1f1f] text-[#fff8e7]/75 hover:border-[#fff433]"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Conteúdo da aba */}
      {loading ? (
        <div className={`${NEO_CARD} text-center text-sm text-[#fff8e7]/70`}>
          Carregando dados do Financeiro...
        </div>
      ) : tab === "despesas" ? (
        <DespesasTab
          mes={mes}
          despesas={despesas}
          categorias={categorias}
          cartoes={cartoes}
          pessoas={pessoas}
          cotacoes={cotacoes}
          currentUserId={defaultPessoaId}
          isCasalView={isCasalView}
          filterCategoria={filterCategoria}
          filterCartao={filterCartao}
          filterPessoa={filterPessoa}
          filterBusca={filterBusca}
          onFilterCategoria={setFilterCategoria}
          onFilterCartao={setFilterCartao}
          onFilterPessoa={setFilterPessoa}
          onFilterBusca={setFilterBusca}
          onChanged={() => loadData(true)}
          onError={setErrorMsg}
        />
      ) : tab === "entradas" ? (
        <EntradasTab
          mes={mes}
          entradas={entradas}
          salarios={salarios}
          pessoas={pessoas}
          currentUserId={defaultPessoaId}
          onChanged={() => loadData(true)}
          onError={setErrorMsg}
        />
      ) : tab === "reservas" ? (
        <ReservasTab
          mes={mes}
          reservas={reservas}
          aportes={aportes}
          pessoas={pessoas}
          currentUserId={defaultPessoaId}
          onChanged={() => loadData(true)}
          onError={setErrorMsg}
        />
      ) : (
        <CadastrosTab
          categorias={categorias}
          cartoes={cartoes}
          pessoas={pessoas}
          defaultPessoaId={defaultPessoaId}
          onChanged={() => loadData(true)}
          onError={setErrorMsg}
        />
      )}
    </div>
  );
}
