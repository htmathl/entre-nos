"use client";

import { useState } from "react";
import { Pencil, Plus, Repeat, Trash2, X } from "lucide-react";
import {
  type Entrada,
  type FonteRenda,
  type Pessoa,
  type Recorrencia,
  type Salario,
  FONTE_RENDA_LABELS,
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
import { SalariosSection } from "./salarios-section";

interface EntradasTabProps {
  mes: string;
  entradas: Entrada[];
  salarios: Salario[];
  pessoas: Pessoa[];
  currentUserId: string;
  onChanged: () => Promise<void>;
  onError: (msg: string) => void;
}

export function EntradasTab({
  mes,
  entradas,
  salarios,
  pessoas,
  currentUserId,
  onChanged,
  onError,
}: EntradasTabProps) {
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Entrada | null>(null);
  const [nome, setNome] = useState("");
  const [dataEntrada, setDataEntrada] = useState(todayISO());
  const [dataFim, setDataFim] = useState("");
  const [valor, setValor] = useState("");
  const [fonte, setFonte] = useState<FonteRenda>("pix_devolucao");
  const [recorrencia, setRecorrencia] = useState<Recorrencia>("unica");
  const [pessoaId, setPessoaId] = useState(currentUserId);
  const [saving, setSaving] = useState(false);

  const [salarioFormOpen, setSalarioFormOpen] = useState(false);
  const [editingSalario, setEditingSalario] = useState<Salario | null>(null);

  const openCreate = () => {
    const today = todayISO();
    setEditing(null);
    setDataEntrada(today.startsWith(mes) ? today : `${mes}-01`);
    setDataFim("");
    setNome("");
    setValor("");
    setFonte("pix_devolucao");
    setRecorrencia("unica");
    setPessoaId(currentUserId);
    setShowForm(true);
  };

  const openEdit = (item: Entrada) => {
    if (item.origem_salario_id) {
      const found = salarios.find((s) => s.id === item.origem_salario_id) ?? null;
      if (found) {
        setEditingSalario(found);
        setSalarioFormOpen(true);
      }
      return;
    }
    setEditing(item);
    setNome(item.nome_entrada);
    setDataEntrada(item.data_inicio ?? item.data_entrada);
    setDataFim(item.data_fim ?? "");
    setValor(item.valor);
    setFonte(item.fonte_renda);
    setRecorrencia(item.recorrencia);
    setPessoaId(item.fk_id_pessoa);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericVal = Number(valor.replace(",", "."));
    if (!nome.trim() || Number.isNaN(numericVal) || numericVal <= 0) {
      onError("Informe descrição e valor válido para a entrada.");
      return;
    }

    const effectiveDataFim =
      recorrencia !== "unica" && dataFim.trim() ? dataFim.trim() : null;

    setSaving(true);
    try {
      if (editing) {
        await financeiroApi.updateEntrada(editing.id, {
          nome_entrada: nome.trim(),
          data_entrada: dataEntrada,
          valor: numericVal,
          fonte_renda: fonte,
          recorrencia,
          data_fim: effectiveDataFim,
          fk_id_pessoa: pessoaId || currentUserId,
        });
      } else {
        await financeiroApi.createEntrada({
          nome_entrada: nome.trim(),
          data_entrada: dataEntrada,
          valor: numericVal,
          fonte_renda: fonte,
          recorrencia,
          data_fim: effectiveDataFim,
          fk_id_pessoa: pessoaId || currentUserId,
        });
      }
      setShowForm(false);
      setEditing(null);
      await onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao salvar entrada.");
    } finally {
      setSaving(false);
    }
  };

  const handleEndHere = async (item: Entrada) => {
    const dataFimPrev = endOfPreviousMonthISO(mes);
    if (
      !window.confirm(
        `Encerrar "${item.nome_entrada}" a partir de ${mes}? Os meses anteriores ficam preservados.`
      )
    ) {
      return;
    }
    try {
      await financeiroApi.updateEntrada(item.id, { data_fim: dataFimPrev });
      await onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao encerrar entrada.");
    }
  };

  const handleDelete = async (entrada: Entrada) => {
    const msg =
      entrada.recorrencia !== "unica"
        ? `Excluir a entrada recorrente "${entrada.nome_entrada}" de TODOS os meses?\n(Se quiser encerrar só a partir de ${mes}, use "Encerrar".)`
        : `Excluir entrada "${entrada.nome_entrada}"?`;
    if (!window.confirm(msg)) return;
    try {
      await financeiroApi.deleteEntrada(entrada.id);
      await onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao excluir entrada.");
    }
  };

  return (
    <div className="space-y-6">
      <SalariosSection
        key={editingSalario ? `sal-${editingSalario.id}` : "sal-new"}
        mes={mes}
        salarios={salarios}
        pessoas={pessoas}
        currentUserId={currentUserId}
        onChanged={onChanged}
        onError={onError}
        formOpen={salarioFormOpen}
        onFormOpenChange={setSalarioFormOpen}
        editing={editingSalario}
        onEdit={setEditingSalario}
      />

      <div className="space-y-4 border-t-2 border-[#fff8e7]/15 pt-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-black uppercase tracking-wide text-[#fff8e7]">
            Recebimentos em {mes} ({entradas.length})
          </h2>
          <button
            type="button"
            className={NEO_BTN_PRIMARY}
            onClick={showForm ? () => setShowForm(false) : openCreate}
          >
            {showForm ? <X className="size-4" /> : <Plus className="size-4" />}
            {showForm ? "Fechar" : "Entrada avulsa"}
          </button>
        </div>

        {showForm ? (
          <form onSubmit={handleSubmit} className={NEO_CARD_ACCENT}>
            <div className="mb-3">
              <h3 className="text-base font-black text-[#fff433]">
                {editing ? "Editar entrada" : "Registrar entrada"}
              </h3>
              {editing?.eh_projecao && editing.data_inicio ? (
                <p className="text-xs text-[#fff8e7]/75">
                  Série recorrente iniciada em {formatDateBR(editing.data_inicio)}.
                </p>
              ) : null}
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className={NEO_LABEL} htmlFor="ent-nome">
                  Descrição
                </label>
                <input
                  id="ent-nome"
                  className={NEO_INPUT}
                  placeholder="Ex.: Reembolso, Freelance..."
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  required
                />
              </div>

              <div>
                <label className={NEO_LABEL} htmlFor="ent-data">
                  {recorrencia !== "unica" ? "Data inicial" : "Data"}
                </label>
                <input
                  id="ent-data"
                  type="date"
                  className={NEO_INPUT}
                  value={dataEntrada}
                  onChange={(e) => setDataEntrada(e.target.value)}
                  required
                />
              </div>

              <div>
                <label className={NEO_LABEL} htmlFor="ent-valor">
                  Valor (BRL)
                </label>
                <input
                  id="ent-valor"
                  inputMode="decimal"
                  className={NEO_INPUT}
                  placeholder="0.00"
                  value={valor}
                  onChange={(e) => setValor(e.target.value)}
                  required
                />
              </div>

              <div>
                <label className={NEO_LABEL} htmlFor="ent-fonte">
                  Fonte
                </label>
                <select
                  id="ent-fonte"
                  className={NEO_SELECT}
                  value={fonte}
                  onChange={(e) => setFonte(e.target.value as FonteRenda)}
                >
                  {Object.entries(FONTE_RENDA_LABELS)
                    .filter(([k]) => k !== "salario" || editing?.fonte_renda === "salario")
                    .map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className={NEO_LABEL} htmlFor="ent-rec">
                  Recorrência
                </label>
                <select
                  id="ent-rec"
                  className={NEO_SELECT}
                  value={recorrencia}
                  onChange={(e) => setRecorrencia(e.target.value as Recorrencia)}
                >
                  {Object.entries(RECORRENCIA_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={NEO_LABEL} htmlFor="ent-pessoa">
                  Pessoa
                </label>
                <select
                  id="ent-pessoa"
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

              {recorrencia !== "unica" ? (
                <div>
                  <label className={NEO_LABEL} htmlFor="ent-fim">
                    Data fim (opcional)
                  </label>
                  <input
                    id="ent-fim"
                    type="date"
                    className={NEO_INPUT}
                    value={dataFim}
                    onChange={(e) => setDataFim(e.target.value)}
                  />
                </div>
              ) : null}
            </div>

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
                {saving ? "Salvando..." : editing ? "Salvar alterações" : "Adicionar entrada"}
              </button>
            </div>
          </form>
        ) : null}

        {entradas.length === 0 ? (
          <div className={`${NEO_CARD} text-center text-sm text-[#fff8e7]/70`}>
            Nenhuma entrada registrada em {mes}.
          </div>
        ) : (
          <>
            <div className="space-y-3 md:hidden">
              {entradas.map((item) => (
                <div key={`${item.id}-${item.data_entrada}`} className={NEO_CARD}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-extrabold text-[#fff8e7]">{item.nome_entrada}</p>
                      <p className="text-xs text-[#fff8e7]/65">
                        {formatDateBR(item.data_entrada)} • {item.pessoa_apelido}
                      </p>
                    </div>
                    <p className="font-black text-[#80ed99]">
                      {formatMoney(item.valor, "BRL")}
                    </p>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap gap-1.5">
                      <span className="rounded border border-[#fff8e7]/30 px-2 py-0.5">
                        {item.origem_salario_id
                          ? "Holerite"
                          : FONTE_RENDA_LABELS[item.fonte_renda]}
                      </span>
                      {item.recorrencia !== "unica" ? (
                        <span className="inline-flex items-center gap-1 rounded border border-[#80ed99]/50 px-2 py-0.5 text-[#80ed99]">
                          <Repeat className="size-3" />
                          {RECORRENCIA_LABELS[item.recorrencia]}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex gap-1.5">
                      {!item.origem_salario_id && item.eh_projecao ? (
                        <button
                          type="button"
                          className={NEO_BTN_GHOST}
                          onClick={() => handleEndHere(item)}
                        >
                          Encerrar
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className={NEO_BTN_GHOST}
                        onClick={() => openEdit(item)}
                      >
                        <Pencil className="size-3.5" />
                      </button>
                      {!item.origem_salario_id ? (
                        <button
                          type="button"
                          className={NEO_BTN_DANGER}
                          onClick={() => handleDelete(item)}
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className={`${NEO_CARD} hidden overflow-x-auto p-0 md:block`}>
              <table className="w-full text-left text-sm">
                <thead className="border-b-2 border-[#fff8e7]/20 text-xs uppercase text-[#fff8e7]/70">
                  <tr>
                    <th className="px-4 py-3">Data</th>
                    <th className="px-4 py-3">Descrição</th>
                    <th className="px-4 py-3">Fonte</th>
                    <th className="px-4 py-3">Recorrência</th>
                    <th className="px-4 py-3">Pessoa</th>
                    <th className="px-4 py-3 text-right">Valor</th>
                    <th className="px-4 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#fff8e7]/10">
                  {entradas.map((item) => (
                    <tr key={`${item.id}-${item.data_entrada}`} className="hover:bg-[#fff8e7]/5">
                      <td className="px-4 py-3 text-[#fff8e7]/80">
                        {formatDateBR(item.data_entrada)}
                      </td>
                      <td className="px-4 py-3 font-bold text-[#fff8e7]">
                        {item.nome_entrada}
                      </td>
                      <td className="px-4 py-3 text-[#fff8e7]/80">
                        {item.origem_salario_id ? (
                          <span className="rounded border border-[#fff433]/50 px-1.5 py-0.5 text-[11px] font-bold text-[#fff433]">
                            Holerite
                          </span>
                        ) : (
                          FONTE_RENDA_LABELS[item.fonte_renda]
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#fff8e7]/80">
                        {item.recorrencia !== "unica" ? (
                          <span className="inline-flex items-center gap-1 rounded border border-[#80ed99]/50 px-1.5 py-0.5 text-[11px] font-bold text-[#80ed99]">
                            <Repeat className="size-3" />
                            {RECORRENCIA_LABELS[item.recorrencia]}
                          </span>
                        ) : (
                          RECORRENCIA_LABELS[item.recorrencia]
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#fff8e7]/80">
                        {item.pessoa_apelido}
                      </td>
                      <td className="px-4 py-3 text-right font-black text-[#80ed99]">
                        {formatMoney(item.valor, "BRL")}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1.5">
                          {!item.origem_salario_id && item.eh_projecao ? (
                            <button
                              type="button"
                              className={NEO_BTN_GHOST}
                              onClick={() => handleEndHere(item)}
                            >
                              Encerrar
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className={NEO_BTN_GHOST}
                            onClick={() => openEdit(item)}
                          >
                            <Pencil className="size-3.5" />
                          </button>
                          {!item.origem_salario_id ? (
                            <button
                              type="button"
                              className={NEO_BTN_DANGER}
                              onClick={() => handleDelete(item)}
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          ) : null}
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
    </div>
  );
}
