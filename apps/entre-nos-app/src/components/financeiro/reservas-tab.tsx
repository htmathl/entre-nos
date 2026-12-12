"use client";

import { useState } from "react";
import { Check, Plus, Trash2 } from "lucide-react";
import {
  type Aporte,
  type Banco,
  type Pessoa,
  type Recorrencia,
  type Reserva,
  type StatusAporte,
  BANCO_LABELS,
  RECORRENCIA_LABELS,
  STATUS_APORTE_LABELS,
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

interface ReservasTabProps {
  mes: string;
  reservas: Reserva[];
  aportes: Aporte[];
  pessoas: Pessoa[];
  currentUserId: string;
  onChanged: () => Promise<void>;
  onError: (msg: string) => void;
}

export function ReservasTab({
  mes,
  reservas,
  aportes,
  pessoas,
  currentUserId,
  onChanged,
  onError,
}: ReservasTabProps) {
  const [resNome, setResNome] = useState("");
  const [resBanco, setResBanco] = useState<Banco>("itau");
  const [resMeta, setResMeta] = useState("");
  const [resCompartilhada, setResCompartilhada] = useState(false);
  const [resPessoa, setResPessoa] = useState<string | null>(null);
  const [resSaving, setResSaving] = useState(false);

  const [apReservaId, setApReservaId] = useState("");
  const [apValor, setApValor] = useState("");
  const [apData, setApData] = useState(todayISO());
  const [apStatus, setApStatus] = useState<StatusAporte>("planejado");
  const [apRec, setApRec] = useState<Recorrencia>("mensal");
  const [apPessoa, setApPessoa] = useState<string | null>(null);
  const [apSaving, setApSaving] = useState(false);

  const effectiveResPessoa = resPessoa ?? currentUserId;
  const effectiveApPessoa = apPessoa ?? currentUserId;

  const handleCreateReserva = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resNome.trim()) return;

    const metaNum = resMeta.trim() ? Number(resMeta.replace(",", ".")) : null;
    if (metaNum !== null && (Number.isNaN(metaNum) || metaNum <= 0)) {
      onError("Meta inválida.");
      return;
    }

    setResSaving(true);
    try {
      await financeiroApi.createReserva({
        nome: resNome.trim(),
        banco: resBanco,
        meta: metaNum,
        compartilhada: resCompartilhada,
        fk_id_pessoa: effectiveResPessoa,
      });
      setResNome("");
      setResMeta("");
      setResCompartilhada(false);
      await onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao criar reserva.");
    } finally {
      setResSaving(false);
    }
  };

  const handleDeleteReserva = async (r: Reserva) => {
    if (!window.confirm(`Excluir reserva "${r.nome}"?`)) return;
    try {
      await financeiroApi.deleteReserva(r.id);
      await onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao excluir reserva.");
    }
  };

  const handleCreateAporte = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetReserva = Number(apReservaId || reservas[0]?.id);
    const valNum = Number(apValor.replace(",", "."));
    if (!targetReserva || Number.isNaN(valNum) || valNum <= 0) {
      onError("Selecione uma reserva e informe um valor válido.");
      return;
    }

    setApSaving(true);
    try {
      await financeiroApi.createAporte({
        fk_id_reserva: targetReserva,
        valor: valNum,
        data_prevista: apData || `${mes}-01`,
        recorrencia: apRec,
        status: apStatus,
        data_realizacao: apStatus === "guardado" ? todayISO() : null,
        fk_id_pessoa: effectiveApPessoa,
      });
      setApValor("");
      await onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao criar aporte.");
    } finally {
      setApSaving(false);
    }
  };

  const toggleGuardado = async (a: Aporte) => {
    const nextStatus: StatusAporte =
      a.status === "guardado" ? "planejado" : "guardado";
    try {
      await financeiroApi.updateAporte(a.id, {
        status: nextStatus,
        data_realizacao: nextStatus === "guardado" ? todayISO() : null,
      });
      await onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao atualizar aporte.");
    }
  };

  const handleDeleteAporte = async (a: Aporte) => {
    if (!window.confirm("Excluir este aporte?")) return;
    try {
      await financeiroApi.deleteAporte(a.id);
      await onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao excluir aporte.");
    }
  };

  return (
    <div className="space-y-6">
      {/* Grid de reservas */}
      <div className="grid gap-4 sm:grid-cols-2">
        {reservas.map((r) => {
          const guardado = Number(r.total_guardado);
          const meta = r.meta ? Number(r.meta) : null;
          const pct = meta && meta > 0 ? Math.min(100, Math.round((guardado / meta) * 100)) : null;

          return (
            <div key={r.id} className={NEO_CARD}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-black text-[#fff8e7]">{r.nome}</h3>
                    {r.compartilhada ? (
                      <span className="rounded border border-[#fff433]/60 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-[#fff433]">
                        Casal
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-[#fff8e7]/65">
                    {BANCO_LABELS[r.banco]} • {r.compartilhada ? `criada por ${r.pessoa_apelido}` : r.pessoa_apelido}
                  </p>
                </div>
                <button
                  type="button"
                  className={NEO_BTN_DANGER}
                  onClick={() => handleDeleteReserva(r)}
                  aria-label={`Excluir ${r.nome}`}
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>

              <div className="mt-3 flex items-baseline justify-between">
                <span className="text-lg font-black text-[#80ed99]">
                  {formatMoney(r.total_guardado, "BRL")}
                </span>
                {meta ? (
                  <span className="text-xs text-[#fff8e7]/70">
                    meta {formatMoney(meta, "BRL")} ({pct}%)
                  </span>
                ) : null}
              </div>

              {pct !== null ? (
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded border border-[#fff8e7]/40 bg-[#1f1f1f]">
                  <div
                    className="h-full bg-[#9b59d0]"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              ) : null}

              {Number(r.total_planejado) > 0 ? (
                <p className="mt-2 text-xs text-[#fff433]">
                  Planejado: {formatMoney(r.total_planejado, "BRL")}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Formulários lado a lado */}
      <div className="grid gap-4 lg:grid-cols-2">
        <form onSubmit={handleCreateReserva} className={NEO_CARD_ACCENT}>
          <h3 className="mb-3 text-sm font-black uppercase text-[#fff433]">
            Nova reserva
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-3">
              <label className={NEO_LABEL} htmlFor="res-nome">
                Nome
              </label>
              <input
                id="res-nome"
                className={NEO_INPUT}
                placeholder="Ex.: Reserva de emergência, Viagem..."
                value={resNome}
                onChange={(e) => setResNome(e.target.value)}
                required
              />
            </div>
            <div>
              <label className={NEO_LABEL} htmlFor="res-banco">
                Banco
              </label>
              <select
                id="res-banco"
                className={NEO_SELECT}
                value={resBanco}
                onChange={(e) => setResBanco(e.target.value as Banco)}
              >
                {Object.entries(BANCO_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={NEO_LABEL} htmlFor="res-meta">
                Meta (opcional)
              </label>
              <input
                id="res-meta"
                inputMode="decimal"
                className={NEO_INPUT}
                placeholder="Ex.: 10000.00"
                value={resMeta}
                onChange={(e) => setResMeta(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={NEO_LABEL} htmlFor="res-pessoa">
                Responsável
              </label>
              <select
                id="res-pessoa"
                className={NEO_SELECT}
                value={effectiveResPessoa}
                onChange={(e) => setResPessoa(e.target.value)}
              >
                {pessoas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.apelido}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-[#fff8e7]/85">
                <input
                  type="checkbox"
                  checked={resCompartilhada}
                  onChange={(e) => setResCompartilhada(e.target.checked)}
                />
                Reserva compartilhada (do casal — aparece para ambos)
              </label>
            </div>
          </div>
          <div className="mt-4 flex justify-end">
            <button type="submit" className={NEO_BTN_PRIMARY} disabled={resSaving}>
              <Plus className="size-4" />
              {resSaving ? "Salvando..." : "Criar reserva"}
            </button>
          </div>
        </form>

        <form onSubmit={handleCreateAporte} className={NEO_CARD_ACCENT}>
          <h3 className="mb-3 text-sm font-black uppercase text-[#fff433]">
            Novo aporte
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={NEO_LABEL} htmlFor="ap-reserva">
                Reserva
              </label>
              <select
                id="ap-reserva"
                className={NEO_SELECT}
                value={apReservaId || (reservas[0]?.id ? String(reservas[0].id) : "")}
                onChange={(e) => setApReservaId(e.target.value)}
                disabled={reservas.length === 0}
              >
                {reservas.length === 0 ? (
                  <option value="">Crie uma reserva primeiro</option>
                ) : null}
                {reservas.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nome}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={NEO_LABEL} htmlFor="ap-valor">
                Valor (BRL)
              </label>
              <input
                id="ap-valor"
                inputMode="decimal"
                className={NEO_INPUT}
                placeholder="800.00"
                value={apValor}
                onChange={(e) => setApValor(e.target.value)}
                required
              />
            </div>

            <div>
              <label className={NEO_LABEL} htmlFor="ap-data">
                Data prevista
              </label>
              <input
                id="ap-data"
                type="date"
                className={NEO_INPUT}
                value={apData}
                onChange={(e) => setApData(e.target.value)}
                required
              />
            </div>

            <div>
              <label className={NEO_LABEL} htmlFor="ap-status">
                Status
              </label>
              <select
                id="ap-status"
                className={NEO_SELECT}
                value={apStatus}
                onChange={(e) => setApStatus(e.target.value as StatusAporte)}
              >
                {Object.entries(STATUS_APORTE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={NEO_LABEL} htmlFor="ap-rec">
                Recorrência
              </label>
              <select
                id="ap-rec"
                className={NEO_SELECT}
                value={apRec}
                onChange={(e) => setApRec(e.target.value as Recorrencia)}
              >
                {Object.entries(RECORRENCIA_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={NEO_LABEL} htmlFor="ap-pessoa">
                Pessoa
              </label>
              <select
                id="ap-pessoa"
                className={NEO_SELECT}
                value={effectiveApPessoa}
                onChange={(e) => setApPessoa(e.target.value)}
              >
                {pessoas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.apelido}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              className={NEO_BTN_PRIMARY}
              disabled={apSaving || reservas.length === 0}
            >
              <Plus className="size-4" />
              {apSaving ? "Salvando..." : "Registrar aporte"}
            </button>
          </div>
        </form>
      </div>

      {/* Lista de aportes do mês */}
      <div className={NEO_CARD}>
        <h3 className="mb-3 text-sm font-black uppercase text-[#fff8e7]">
          Aportes em {mes}
        </h3>
        {aportes.length === 0 ? (
          <p className="text-sm text-[#fff8e7]/65">
            Nenhum aporte neste mês.
          </p>
        ) : (
          <div className="space-y-2.5">
            {aportes.map((a) => (
              <div
                key={a.id}
                className="flex flex-col gap-2 rounded-lg border border-[#fff8e7]/20 bg-[#1f1f1f] p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="font-bold text-[#fff8e7]">
                    {a.reserva_nome} — {formatMoney(a.valor, "BRL")}
                  </p>
                  <p className="text-xs text-[#fff8e7]/65">
                    Previsto: {formatDateBR(a.data_prevista)} •{" "}
                    {STATUS_APORTE_LABELS[a.status]}
                    {a.data_realizacao
                      ? ` (em ${formatDateBR(a.data_realizacao)})`
                      : ""}{" "}
                    • {a.pessoa_apelido}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className={NEO_BTN_GHOST}
                    onClick={() => toggleGuardado(a)}
                  >
                    <Check className="size-3.5" />
                    {a.status === "guardado"
                      ? "Voltar p/ planejado"
                      : "Marcar guardado"}
                  </button>
                  <button
                    type="button"
                    className={NEO_BTN_DANGER}
                    onClick={() => handleDeleteAporte(a)}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
