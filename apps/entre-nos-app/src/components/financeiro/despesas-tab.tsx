"use client";

import { useState } from "react";
import { Pencil, Plus, Repeat, Search, Trash2, X } from "lucide-react";
import {
  type Cartao,
  type Categoria,
  type Cotacao,
  type Despesa,
  type Moeda,
  type Pessoa,
  type Recorrencia,
  RECORRENCIA_LABELS,
  endOfPreviousMonthISO,
  financeiroApi,
  formatDateBR,
  formatMoney,
  todayISO,
} from "@/lib/api/financeiro";
import {
  NEO_BTN_DANGER,
  NEO_BTN_GHOST,
  NEO_BTN_PRIMARY,
  NEO_CARD,
  NEO_CARD_ACCENT,
  NEO_INPUT,
  NEO_LABEL,
  NEO_SELECT,
} from "./financeiro-styles";

interface DespesasTabProps {
  mes: string;
  despesas: Despesa[];
  categorias: Categoria[];
  cartoes: Cartao[];
  pessoas: Pessoa[];
  cotacoes: Cotacao[];
  currentUserId: string;
  isCasalView: boolean;
  filterCategoria: string;
  filterCartao: string;
  filterPessoa: string;
  filterBusca: string;
  onFilterCategoria: (v: string) => void;
  onFilterCartao: (v: string) => void;
  onFilterPessoa: (v: string) => void;
  onFilterBusca: (v: string) => void;
  onChanged: () => Promise<void>;
  onError: (msg: string) => void;
}

export function DespesasTab({
  mes,
  despesas,
  categorias,
  cartoes,
  pessoas,
  cotacoes,
  currentUserId,
  isCasalView,
  filterCategoria,
  filterCartao,
  filterPessoa,
  filterBusca,
  onFilterCategoria,
  onFilterCartao,
  onFilterPessoa,
  onFilterBusca,
  onChanged,
  onError,
}: DespesasTabProps) {
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Despesa | null>(null);

  const [nome, setNome] = useState("");
  const [dataDespesa, setDataDespesa] = useState(todayISO());
  const [valor, setValor] = useState("");
  const [moeda, setMoeda] = useState<Moeda>("BRL");
  const [taxaManual, setTaxaManual] = useState("");
  const [recorrencia, setRecorrencia] = useState<Recorrencia>("unica");
  const [dataFim, setDataFim] = useState("");
  const [totalParcelas, setTotalParcelas] = useState("1");
  const [valorETotal, setValorETotal] = useState(true);
  const [categoriaId, setCategoriaId] = useState("");
  const [cartaoId, setCartaoId] = useState("");
  const [pessoaId, setPessoaId] = useState(currentUserId);
  const [saving, setSaving] = useState(false);

  const defaultDateForMonth = () => {
    const today = todayISO();
    return today.startsWith(mes) ? today : `${mes}-01`;
  };

  const openCreate = () => {
    setEditing(null);
    setNome("");
    setDataDespesa(defaultDateForMonth());
    setValor("");
    setMoeda("BRL");
    setTaxaManual("");
    setRecorrencia("unica");
    setDataFim("");
    setTotalParcelas("1");
    setValorETotal(true);
    setCategoriaId("");
    setCartaoId("");
    setPessoaId(currentUserId);
    setShowForm(true);
  };

  const openEdit = (d: Despesa) => {
    setEditing(d);
    setNome(d.nome_despesa);
    setDataDespesa(d.data_inicio ?? d.data_despesa);
    setValor(d.valor_original);
    setMoeda(d.moeda);
    setTaxaManual(d.taxa_cambio ?? "");
    setRecorrencia(d.recorrencia);
    setDataFim(d.data_fim ?? "");
    setTotalParcelas(String(d.total_parcelas));
    setCategoriaId(d.fk_id_categoria ? String(d.fk_id_categoria) : "");
    setCartaoId(d.fk_id_cartao ? String(d.fk_id_cartao) : "");
    setPessoaId(d.fk_id_pessoa);
    setShowForm(true);
  };

  const handleRecorrenciaChange = (next: Recorrencia) => {
    setRecorrencia(next);
    if (next !== "unica") {
      setTotalParcelas("1");
    } else {
      setDataFim("");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericVal = Number(valor.replace(",", "."));
    if (!nome.trim() || Number.isNaN(numericVal) || numericVal <= 0) {
      onError("Informe um nome e um valor maior que zero.");
      return;
    }

    const manualRate =
      moeda !== "BRL" && taxaManual.trim()
        ? Number(taxaManual.replace(",", "."))
        : null;
    if (manualRate !== null && (Number.isNaN(manualRate) || manualRate <= 0)) {
      onError("Taxa de câmbio manual inválida.");
      return;
    }

    const effectiveDataFim =
      recorrencia !== "unica" && dataFim.trim() ? dataFim.trim() : null;

    setSaving(true);
    try {
      if (editing) {
        await financeiroApi.updateDespesa(editing.id, {
          nome_despesa: nome.trim(),
          data_despesa: dataDespesa,
          valor_original: numericVal,
          moeda,
          taxa_cambio_manual: manualRate,
          recorrencia: editing.fk_id_compra_parcelada ? "unica" : recorrencia,
          data_fim: effectiveDataFim,
          fk_id_categoria: categoriaId ? Number(categoriaId) : null,
          fk_id_cartao: cartaoId ? Number(cartaoId) : null,
          fk_id_pessoa: pessoaId || currentUserId,
        });
      } else {
        const parcelas =
          recorrencia !== "unica"
            ? 1
            : Math.max(1, Math.min(60, Number(totalParcelas) || 1));
        await financeiroApi.createDespesa({
          nome_despesa: nome.trim(),
          data_despesa: dataDespesa,
          valor_original: numericVal,
          moeda,
          taxa_cambio_manual: manualRate,
          recorrencia,
          data_fim: effectiveDataFim,
          total_parcelas: parcelas,
          valor_e_total: parcelas > 1 ? valorETotal : false,
          fk_id_categoria: categoriaId ? Number(categoriaId) : null,
          fk_id_cartao: cartaoId ? Number(cartaoId) : null,
          fk_id_pessoa: pessoaId || currentUserId,
        });
      }
      setShowForm(false);
      setEditing(null);
      await onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao salvar despesa.");
    } finally {
      setSaving(false);
    }
  };

  const handleEndHere = async (d: Despesa) => {
    const dataFimPrev = endOfPreviousMonthISO(mes);
    if (
      !window.confirm(
        `Encerrar "${d.nome_despesa}" a partir de ${mes}? Os meses anteriores ficam preservados.`
      )
    ) {
      return;
    }
    try {
      await financeiroApi.updateDespesa(d.id, { data_fim: dataFimPrev });
      await onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao encerrar recorrência.");
    }
  };

  const handleDelete = async (d: Despesa) => {
    let apagarTodas = false;
    if (d.fk_id_compra_parcelada && d.total_parcelas > 1) {
      apagarTodas = window.confirm(
        `Esta despesa faz parte de uma compra em ${d.total_parcelas}x.\nClique em OK para apagar TODAS as parcelas ou Cancelar para apagar só esta (${d.n_parcela}/${d.total_parcelas}).`
      );
      if (!apagarTodas && !window.confirm("Confirmar exclusão somente desta parcela?")) {
        return;
      }
    } else if (d.recorrencia !== "unica") {
      if (
        !window.confirm(
          `Excluir a série recorrente "${d.nome_despesa}" de TODOS os meses?\n(Se quiser apenas cancelar daqui pra frente, use "Encerrar aqui".)`
        )
      ) {
        return;
      }
    } else if (!window.confirm(`Excluir "${d.nome_despesa}"?`)) {
      return;
    }

    try {
      await financeiroApi.deleteDespesa(d.id, apagarTodas);
      await onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao excluir despesa.");
    }
  };

  const activeQuote = cotacoes.find((c) => c.moeda === moeda);
  const parcelasNum = Number(totalParcelas) || 1;
  const isParceladaEditing = Boolean(editing?.fk_id_compra_parcelada);

  return (
    <div className="space-y-4">
      {/* Barra de filtros + ação */}
      <div className={NEO_CARD}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <div className={`grid flex-1 gap-3 sm:grid-cols-2 ${isCasalView ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
            <div>
              <label className={NEO_LABEL} htmlFor="filtro-busca">
                Buscar
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-[#fff8e7]/40" />
                <input
                  id="filtro-busca"
                  className={`${NEO_INPUT} pl-8`}
                  placeholder="Ex.: mercado..."
                  value={filterBusca}
                  onChange={(e) => onFilterBusca(e.target.value)}
                />
              </div>
            </div>
            <div>
              <label className={NEO_LABEL} htmlFor="filtro-cat">
                Categoria
              </label>
              <select
                id="filtro-cat"
                className={NEO_SELECT}
                value={filterCategoria}
                onChange={(e) => onFilterCategoria(e.target.value)}
              >
                <option value="">Todas</option>
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome_categoria}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={NEO_LABEL} htmlFor="filtro-cartao">
                Cartão
              </label>
              <select
                id="filtro-cartao"
                className={NEO_SELECT}
                value={filterCartao}
                onChange={(e) => onFilterCartao(e.target.value)}
              >
                <option value="">Todos</option>
                {cartoes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome_cartao}
                  </option>
                ))}
              </select>
            </div>
            {isCasalView ? (
              <div>
                <label className={NEO_LABEL} htmlFor="filtro-pessoa">
                  Pessoa
                </label>
                <select
                  id="filtro-pessoa"
                  className={NEO_SELECT}
                  value={filterPessoa}
                  onChange={(e) => onFilterPessoa(e.target.value)}
                >
                  <option value="">Ambos</option>
                  {pessoas.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.apelido}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            className={NEO_BTN_PRIMARY}
            onClick={showForm ? () => setShowForm(false) : openCreate}
          >
            {showForm ? <X className="size-4" /> : <Plus className="size-4" />}
            {showForm ? "Fechar" : "Nova despesa"}
          </button>
        </div>
      </div>

      {/* Formulário criar/editar */}
      {showForm ? (
        <form onSubmit={handleSubmit} className={NEO_CARD_ACCENT}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-black text-[#fff433]">
                {editing ? "Editar despesa" : "Lançar despesa"}
              </h3>
              {editing?.eh_projecao && editing.data_inicio ? (
                <p className="text-xs text-[#fff8e7]/75">
                  Série recorrente iniciada em {formatDateBR(editing.data_inicio)}.
                </p>
              ) : null}
            </div>
            {moeda !== "BRL" && activeQuote ? (
              <span className="rounded bg-[#9b59d0]/30 px-2 py-0.5 text-xs font-bold text-[#fff8e7]">
                1 {moeda} ≈ R$ {Number(activeQuote.taxa_brl).toFixed(2)} ({activeQuote.fonte})
              </span>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className={NEO_LABEL} htmlFor="desp-nome">
                Descrição
              </label>
              <input
                id="desp-nome"
                className={NEO_INPUT}
                placeholder="Ex.: Supermercado, Spotify, Airbnb..."
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                required
              />
            </div>

            <div>
              <label className={NEO_LABEL} htmlFor="desp-data">
                {recorrencia !== "unica" ? "Data inicial" : "Data"}
              </label>
              <input
                id="desp-data"
                type="date"
                className={NEO_INPUT}
                value={dataDespesa}
                onChange={(e) => setDataDespesa(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className={NEO_LABEL} htmlFor="desp-valor">
                  Valor
                </label>
                <input
                  id="desp-valor"
                  inputMode="decimal"
                  className={NEO_INPUT}
                  placeholder="0.00"
                  value={valor}
                  onChange={(e) => setValor(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className={NEO_LABEL} htmlFor="desp-moeda">
                  Moeda
                </label>
                <select
                  id="desp-moeda"
                  className={NEO_SELECT}
                  value={moeda}
                  onChange={(e) => setMoeda(e.target.value as Moeda)}
                >
                  <option value="BRL">BRL</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                </select>
              </div>
            </div>

            <div>
              <label className={NEO_LABEL} htmlFor="desp-cat">
                Categoria
              </label>
              <select
                id="desp-cat"
                className={NEO_SELECT}
                value={categoriaId}
                onChange={(e) => setCategoriaId(e.target.value)}
              >
                <option value="">Sem categoria</option>
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome_categoria}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={NEO_LABEL} htmlFor="desp-cartao">
                Cartão
              </label>
              <select
                id="desp-cartao"
                className={NEO_SELECT}
                value={cartaoId}
                onChange={(e) => setCartaoId(e.target.value)}
              >
                <option value="">Pix / Débito / Dinheiro</option>
                {cartoes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome_cartao}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={NEO_LABEL} htmlFor="desp-pessoa">
                Quem pagou
              </label>
              <select
                id="desp-pessoa"
                className={NEO_SELECT}
                value={pessoaId}
                onChange={(e) => setPessoaId(e.target.value)}
              >
                {pessoas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.apelido}
                  </option>
                ))}
              </select>
            </div>

            {!isParceladaEditing ? (
              <div>
                <label className={NEO_LABEL} htmlFor="desp-rec">
                  Recorrência
                </label>
                <select
                  id="desp-rec"
                  className={NEO_SELECT}
                  value={recorrencia}
                  onChange={(e) => handleRecorrenciaChange(e.target.value as Recorrencia)}
                >
                  {Object.entries(RECORRENCIA_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {!editing && recorrencia === "unica" ? (
              <div>
                <label className={NEO_LABEL} htmlFor="desp-parcelas">
                  Parcelas (1–60)
                </label>
                <input
                  id="desp-parcelas"
                  type="number"
                  min={1}
                  max={60}
                  className={NEO_INPUT}
                  value={totalParcelas}
                  onChange={(e) => setTotalParcelas(e.target.value)}
                />
              </div>
            ) : null}

            {recorrencia !== "unica" ? (
              <div>
                <label className={NEO_LABEL} htmlFor="desp-fim">
                  Data fim (opcional)
                </label>
                <input
                  id="desp-fim"
                  type="date"
                  className={NEO_INPUT}
                  value={dataFim}
                  onChange={(e) => setDataFim(e.target.value)}
                />
              </div>
            ) : null}

            {moeda !== "BRL" ? (
              <div>
                <label className={NEO_LABEL} htmlFor="desp-taxa">
                  Taxa manual (opcional)
                </label>
                <input
                  id="desp-taxa"
                  inputMode="decimal"
                  className={NEO_INPUT}
                  placeholder="Automática (AwesomeAPI)"
                  value={taxaManual}
                  onChange={(e) => setTaxaManual(e.target.value)}
                />
              </div>
            ) : null}
          </div>

          {!editing && recorrencia === "unica" && parcelasNum > 1 ? (
            <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-[#fff8e7]/85">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="radio"
                  name="parcela-modo"
                  checked={valorETotal}
                  onChange={() => setValorETotal(true)}
                />
                Valor digitado é o <strong>total</strong> (divide em {parcelasNum}x)
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="radio"
                  name="parcela-modo"
                  checked={!valorETotal}
                  onChange={() => setValorETotal(false)}
                />
                Valor digitado é o de <strong>cada parcela</strong>
              </label>
            </div>
          ) : null}

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              className={NEO_BTN_GHOST}
              onClick={() => {
                setShowForm(false);
                setEditing(null);
              }}
            >
              Cancelar
            </button>
            <button type="submit" className={NEO_BTN_PRIMARY} disabled={saving}>
              {saving ? "Salvando..." : editing ? "Salvar alterações" : "Adicionar"}
            </button>
          </div>
        </form>
      ) : null}

      {/* Lista vazia */}
      {despesas.length === 0 ? (
        <div className={`${NEO_CARD} text-center text-sm text-[#fff8e7]/70`}>
          Nenhuma despesa encontrada para este filtro em {mes}.
        </div>
      ) : (
        <>
          {/* Mobile: Cards */}
          <div className="space-y-3 md:hidden">
            {despesas.map((d) => (
              <div key={`${d.id}-${d.data_despesa}`} className={NEO_CARD}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-extrabold text-[#fff8e7]">{d.nome_despesa}</p>
                    <p className="text-xs text-[#fff8e7]/65">
                      {formatDateBR(d.data_despesa)} • {d.pessoa_apelido}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-black text-[#fff433]">
                      {formatMoney(d.valor_brl, "BRL")}
                    </p>
                    {d.moeda !== "BRL" ? (
                      <p className="text-[11px] text-[#fff8e7]/65">
                        {formatMoney(d.valor_original, d.moeda)}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                    {d.categoria_nome ? (
                      <span className="rounded border border-[#fff8e7]/30 px-2 py-0.5">
                        {d.categoria_nome}
                      </span>
                    ) : null}
                    {d.cartao_nome ? (
                      <span className="rounded border border-[#9b59d0] bg-[#9b59d0]/20 px-2 py-0.5">
                        {d.cartao_nome}
                      </span>
                    ) : null}
                    {d.total_parcelas > 1 ? (
                      <span className="rounded border border-[#fff433]/60 px-2 py-0.5 text-[#fff433]">
                        {d.n_parcela}/{d.total_parcelas}
                      </span>
                    ) : null}
                    {d.recorrencia !== "unica" ? (
                      <span className="inline-flex items-center gap-1 rounded border border-[#80ed99]/50 px-2 py-0.5 text-[#80ed99]">
                        <Repeat className="size-3" />
                        {RECORRENCIA_LABELS[d.recorrencia]}
                      </span>
                    ) : null}
                  </div>

                  <div className="flex gap-1.5">
                    {d.eh_projecao ? (
                      <button
                        type="button"
                        className={NEO_BTN_GHOST}
                        onClick={() => handleEndHere(d)}
                        title="Encerrar assinatura a partir deste mês"
                      >
                        Encerrar
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className={NEO_BTN_GHOST}
                      onClick={() => openEdit(d)}
                      aria-label={`Editar ${d.nome_despesa}`}
                    >
                      <Pencil className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      className={NEO_BTN_DANGER}
                      onClick={() => handleDelete(d)}
                      aria-label={`Excluir ${d.nome_despesa}`}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop: Tabela */}
          <div className={`${NEO_CARD} hidden overflow-x-auto p-0 md:block`}>
            <table className="w-full text-left text-sm">
              <thead className="border-b-2 border-[#fff8e7]/20 text-xs uppercase text-[#fff8e7]/70">
                <tr>
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3">Despesa</th>
                  <th className="px-4 py-3">Categoria</th>
                  <th className="px-4 py-3">Cartão</th>
                  <th className="px-4 py-3">Pessoa</th>
                  <th className="px-4 py-3 text-right">Valor (BRL)</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#fff8e7]/10">
                {despesas.map((d) => (
                  <tr key={`${d.id}-${d.data_despesa}`} className="hover:bg-[#fff8e7]/5">
                    <td className="whitespace-nowrap px-4 py-3 text-[#fff8e7]/80">
                      {formatDateBR(d.data_despesa)}
                    </td>
                    <td className="px-4 py-3 font-bold text-[#fff8e7]">
                      <span>{d.nome_despesa}</span>
                      {d.total_parcelas > 1 ? (
                        <span className="ml-2 rounded border border-[#fff433]/60 px-1.5 py-0.5 text-[11px] text-[#fff433]">
                          {d.n_parcela}/{d.total_parcelas}
                        </span>
                      ) : null}
                      {d.recorrencia !== "unica" ? (
                        <span className="ml-2 inline-flex items-center gap-1 rounded border border-[#80ed99]/50 px-1.5 py-0.5 text-[11px] text-[#80ed99]">
                          <Repeat className="size-3" />
                          {RECORRENCIA_LABELS[d.recorrencia]}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-[#fff8e7]/80">
                      {d.categoria_nome ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-[#fff8e7]/80">
                      {d.cartao_nome ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-[#fff8e7]/80">{d.pessoa_apelido}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-black text-[#fff433]">
                      {formatMoney(d.valor_brl, "BRL")}
                      {d.moeda !== "BRL" ? (
                        <span className="block text-[11px] font-normal text-[#fff8e7]/65">
                          {formatMoney(d.valor_original, d.moeda)}
                        </span>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        {d.eh_projecao ? (
                          <button
                            type="button"
                            className={NEO_BTN_GHOST}
                            onClick={() => handleEndHere(d)}
                            title="Encerrar assinatura a partir deste mês"
                          >
                            Encerrar
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className={NEO_BTN_GHOST}
                          onClick={() => openEdit(d)}
                        >
                          <Pencil className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          className={NEO_BTN_DANGER}
                          onClick={() => handleDelete(d)}
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
