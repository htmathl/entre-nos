"use client";

import { useEffect, useState } from "react";
import { Briefcase, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  type Pessoa,
  type Salario,
  type SalarioCalculo,
  type TipoAdiantamento,
  type TipoRegraDia,
  REGRA_DIA_LABELS,
  TIPO_ADIANTAMENTO_LABELS,
  endOfPreviousMonthISO,
  financeiroApi,
  formatDateBR,
  formatMoney,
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

interface DescontoRow {
  nome: string;
  valor: string;
}

interface SalariosSectionProps {
  mes: string;
  salarios: Salario[];
  pessoas: Pessoa[];
  currentUserId: string;
  onChanged: () => Promise<void>;
  onError: (msg: string) => void;
  formOpen: boolean;
  onFormOpenChange: (open: boolean) => void;
  editing: Salario | null;
  onEdit: (s: Salario | null) => void;
}

function formatRegraDia(regra: TipoRegraDia, dia: number): string {
  if (regra === "ultimo_dia") return "último dia do mês";
  if (regra === "dia_util") return `${dia}º dia útil`;
  return `dia ${dia}`;
}

export function SalariosSection({
  mes,
  salarios,
  pessoas,
  currentUserId,
  onChanged,
  onError,
  formOpen,
  onFormOpenChange,
  editing,
  onEdit,
}: SalariosSectionProps) {

  const [nome, setNome] = useState(editing?.nome ?? "Salário CLT");
  const [bruto, setBruto] = useState(editing?.salario_bruto ?? "");
  const [dependentes, setDependentes] = useState(String(editing?.dependentes ?? 0));
  const [inssManual, setInssManual] = useState(editing?.inss_manual ?? "");
  const [irrfManual, setIrrfManual] = useState(editing?.irrf_manual ?? "");
  const [outros, setOutros] = useState<DescontoRow[]>(
    editing?.outros_descontos.map((d) => ({ nome: d.nome, valor: String(d.valor) })) ?? []
  );
  const [pagoEmDuasVezes, setPagoEmDuasVezes] = useState(editing?.pago_em_duas_vezes ?? true);
  const [tipoAdiantamento, setTipoAdiantamento] = useState<TipoAdiantamento>(
    editing?.tipo_adiantamento ?? "percentual_bruto"
  );
  const [valorAdiantamento, setValorAdiantamento] = useState(
    editing?.valor_adiantamento ?? "40"
  );
  const [regraDia1, setRegraDia1] = useState<TipoRegraDia>(
    editing?.regra_dia_1 ?? "dia_fixo"
  );
  const [dia1, setDia1] = useState(String(editing?.dia_1 ?? 15));
  const [regraDia2, setRegraDia2] = useState<TipoRegraDia>(
    editing?.regra_dia_2 ?? "dia_util"
  );
  const [dia2, setDia2] = useState(String(editing?.dia_2 ?? 5));
  const [dataInicio, setDataInicio] = useState(editing?.data_inicio ?? `${mes}-01`);
  const [dataFim, setDataFim] = useState(editing?.data_fim ?? "");
  const [pessoaId, setPessoaId] = useState(editing?.fk_id_pessoa ?? currentUserId);
  const [saving, setSaving] = useState(false);

  const [preview, setPreview] = useState<SalarioCalculo | null>(editing?.calculo ?? null);

  const openCreate = () => {
    onEdit(null);
    setNome("Salário CLT");
    setBruto("");
    setDependentes("0");
    setInssManual("");
    setIrrfManual("");
    setOutros([]);
    setPagoEmDuasVezes(true);
    setTipoAdiantamento("percentual_bruto");
    setValorAdiantamento("40");
    setRegraDia1("dia_fixo");
    setDia1("15");
    setRegraDia2("dia_util");
    setDia2("5");
    setDataInicio(`${mes}-01`);
    setDataFim("");
    setPessoaId(currentUserId);
    setPreview(null);
    onFormOpenChange(true);
  };

  useEffect(() => {
    if (!formOpen) return;
    const brutoNum = Number(bruto.replace(",", "."));
    if (Number.isNaN(brutoNum) || brutoNum <= 0) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      const inssNum = inssManual.trim()
        ? Number(inssManual.replace(",", "."))
        : null;
      const irrfNum = irrfManual.trim()
        ? Number(irrfManual.replace(",", "."))
        : null;
      const adiantNum = Number(valorAdiantamento.replace(",", ".")) || 0;
      const outrosValid = outros
        .map((item) => ({
          nome: item.nome.trim() || "Desconto",
          valor: Number(item.valor.replace(",", ".")),
        }))
        .filter((item) => !Number.isNaN(item.valor) && item.valor >= 0);

      financeiroApi
        .simularSalario({
          salario_bruto: brutoNum,
          dependentes: Math.max(0, Number(dependentes) || 0),
          inss_manual: inssNum !== null && !Number.isNaN(inssNum) ? inssNum : null,
          irrf_manual: irrfNum !== null && !Number.isNaN(irrfNum) ? irrfNum : null,
          outros_descontos: outrosValid,
          pago_em_duas_vezes: pagoEmDuasVezes,
          tipo_adiantamento: tipoAdiantamento,
          valor_adiantamento: adiantNum,
        })
        .then((calc) => {
          if (!cancelled) setPreview(calc);
        })
        .catch(() => {
          // Preview é informativo; erros serão mostrados ao salvar.
        });
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    formOpen,
    bruto,
    dependentes,
    inssManual,
    irrfManual,
    outros,
    pagoEmDuasVezes,
    tipoAdiantamento,
    valorAdiantamento,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const brutoNum = Number(bruto.replace(",", "."));
    if (!nome.trim() || Number.isNaN(brutoNum) || brutoNum <= 0) {
      onError("Informe o nome e o salário bruto maior que zero.");
      return;
    }

    const inssNum = inssManual.trim()
      ? Number(inssManual.replace(",", "."))
      : null;
    const irrfNum = irrfManual.trim()
      ? Number(irrfManual.replace(",", "."))
      : null;
    if (
      (inssNum !== null && (Number.isNaN(inssNum) || inssNum < 0)) ||
      (irrfNum !== null && (Number.isNaN(irrfNum) || irrfNum < 0))
    ) {
      onError("Valor manual de INSS ou IRRF inválido.");
      return;
    }

    const adiantNum = Number(valorAdiantamento.replace(",", "."));
    if (pagoEmDuasVezes && (Number.isNaN(adiantNum) || adiantNum < 0)) {
      onError("Valor de adiantamento inválido.");
      return;
    }

    const outrosParsed = outros
      .filter((o) => o.nome.trim() || o.valor.trim())
      .map((o) => ({
        nome: o.nome.trim() || "Desconto",
        valor: Number(o.valor.replace(",", ".")),
      }));
    if (outrosParsed.some((o) => Number.isNaN(o.valor) || o.valor < 0)) {
      onError("Confira os valores de outros descontos.");
      return;
    }

    const payload = {
      nome: nome.trim(),
      salario_bruto: brutoNum,
      dependentes: Math.max(0, Number(dependentes) || 0),
      inss_manual: inssNum,
      irrf_manual: irrfNum,
      outros_descontos: outrosParsed,
      pago_em_duas_vezes: pagoEmDuasVezes,
      tipo_adiantamento: tipoAdiantamento,
      valor_adiantamento: pagoEmDuasVezes ? adiantNum : 0,
      regra_dia_1: regraDia1,
      dia_1: Math.max(1, Math.min(31, Number(dia1) || 15)),
      regra_dia_2: regraDia2,
      dia_2: Math.max(1, Math.min(31, Number(dia2) || 5)),
      data_inicio: dataInicio,
      data_fim: dataFim.trim() ? dataFim.trim() : null,
      fk_id_pessoa: pessoaId || currentUserId,
    };

    setSaving(true);
    try {
      if (editing) {
        await financeiroApi.updateSalario(editing.id, payload);
      } else {
        await financeiroApi.createSalario(payload);
      }
      onFormOpenChange(false);
      onEdit(null);
      await onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao salvar salário.");
    } finally {
      setSaving(false);
    }
  };

  const handleEndHere = async (s: Salario) => {
    const prevEnd = endOfPreviousMonthISO(mes);
    if (
      !window.confirm(
        `Encerrar o holerite "${s.nome}" a partir de ${mes}? Os meses anteriores continuam no histórico.`
      )
    ) {
      return;
    }
    try {
      await financeiroApi.updateSalario(s.id, { data_fim: prevEnd });
      await onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao encerrar salário.");
    }
  };

  const handleDelete = async (s: Salario) => {
    if (
      !window.confirm(
        `Excluir o salário "${s.nome}" de TODOS os meses?\n(Se recebeu aumento ou mudou de emprego, prefira usar "Encerrar aqui" e criar um novo.)`
      )
    ) {
      return;
    }
    try {
      await financeiroApi.deleteSalario(s.id);
      await onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao excluir salário.");
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Briefcase className="size-4 text-[#fff433]" />
          <h2 className="text-sm font-black uppercase tracking-wide text-[#fff8e7]">
            Salários / Holerites ({salarios.length})
          </h2>
        </div>

        <button
          type="button"
          className={NEO_BTN_GHOST}
          onClick={formOpen ? () => onFormOpenChange(false) : openCreate}
        >
          {formOpen ? <X className="size-3.5" /> : <Plus className="size-3.5" />}
          {formOpen ? "Fechar holerite" : "Configurar salário"}
        </button>
      </div>

      {formOpen ? (
        <form onSubmit={handleSubmit} className={NEO_CARD_ACCENT}>
          <h3 className="mb-3 text-base font-black text-[#fff433]">
            {editing ? "Editar salário / holerite" : "Novo salário / holerite"}
          </h3>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className={NEO_LABEL} htmlFor="sal-nome">
                Descrição
              </label>
              <input
                id="sal-nome"
                className={NEO_INPUT}
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex.: Salário CLT"
                required
              />
            </div>

            <div>
              <label className={NEO_LABEL} htmlFor="sal-bruto">
                Salário Bruto (BRL)
              </label>
              <input
                id="sal-bruto"
                inputMode="decimal"
                className={NEO_INPUT}
                value={bruto}
                onChange={(e) => setBruto(e.target.value)}
                placeholder="6500.00"
                required
              />
            </div>

            <div>
              <label className={NEO_LABEL} htmlFor="sal-deps">
                Dependentes IR
              </label>
              <input
                id="sal-deps"
                type="number"
                min={0}
                max={20}
                className={NEO_INPUT}
                value={dependentes}
                onChange={(e) => setDependentes(e.target.value)}
              />
            </div>

            <div>
              <label className={NEO_LABEL} htmlFor="sal-pessoa">
                Pessoa
              </label>
              <select
                id="sal-pessoa"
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

            <div>
              <label className={NEO_LABEL} htmlFor="sal-inss">
                INSS (vazio = CLT 2026)
              </label>
              <input
                id="sal-inss"
                inputMode="decimal"
                className={NEO_INPUT}
                placeholder={
                  preview ? `Auto: ${formatMoney(preview.inss_calculado)}` : "Automático"
                }
                value={inssManual}
                onChange={(e) => setInssManual(e.target.value)}
              />
            </div>

            <div>
              <label className={NEO_LABEL} htmlFor="sal-irrf">
                IRRF (vazio = CLT 2026)
              </label>
              <input
                id="sal-irrf"
                inputMode="decimal"
                className={NEO_INPUT}
                placeholder={
                  preview ? `Auto: ${formatMoney(preview.irrf_calculado)}` : "Automático"
                }
                value={irrfManual}
                onChange={(e) => setIrrfManual(e.target.value)}
              />
            </div>

            <div>
              <label className={NEO_LABEL} htmlFor="sal-ini">
                Vigência início
              </label>
              <input
                id="sal-ini"
                type="date"
                className={NEO_INPUT}
                value={dataInicio}
                onChange={(e) => setDataInicio(e.target.value)}
                required
              />
            </div>

            <div>
              <label className={NEO_LABEL} htmlFor="sal-fim">
                Vigência fim (opcional)
              </label>
              <input
                id="sal-fim"
                type="date"
                className={NEO_INPUT}
                value={dataFim}
                onChange={(e) => setDataFim(e.target.value)}
              />
            </div>
          </div>

          {/* Outros descontos */}
          <div className="mt-4 rounded-lg border border-[#fff8e7]/20 bg-[#1f1f1f] p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-[#fff8e7]/80">
                Outros descontos (VR, VT, Plano de Saúde, etc.)
              </span>
              <button
                type="button"
                className={NEO_BTN_GHOST}
                onClick={() => setOutros((prev) => [...prev, { nome: "", valor: "" }])}
              >
                <Plus className="size-3.5" />
                Desconto
              </button>
            </div>

            {outros.length === 0 ? (
              <p className="text-xs text-[#fff8e7]/50">
                Nenhum desconto extra adicionado.
              </p>
            ) : (
              <div className="space-y-2">
                {outros.map((row, idx) => (
                  <div key={idx} className="flex flex-col gap-2 sm:flex-row">
                    <input
                      className={NEO_INPUT}
                      placeholder="Nome (ex.: Vale Refeição)"
                      value={row.nome}
                      onChange={(e) =>
                        setOutros((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, nome: e.target.value } : item
                          )
                        )
                      }
                    />
                    <input
                      className={`${NEO_INPUT} sm:w-40`}
                      inputMode="decimal"
                      placeholder="Valor R$"
                      value={row.valor}
                      onChange={(e) =>
                        setOutros((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, valor: e.target.value } : item
                          )
                        )
                      }
                    />
                    <button
                      type="button"
                      className={NEO_BTN_DANGER}
                      onClick={() =>
                        setOutros((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Forma de recebimento */}
          <div className="mt-4 rounded-lg border border-[#fff8e7]/20 bg-[#1f1f1f] p-3 space-y-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-bold text-[#fff8e7]">
              <input
                type="checkbox"
                checked={pagoEmDuasVezes}
                onChange={(e) => setPagoEmDuasVezes(e.target.checked)}
              />
              Recebo em 2 vezes no mês (Adiantamento + Fechamento)
            </label>

            {pagoEmDuasVezes ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className={NEO_LABEL} htmlFor="sal-tipo-ad">
                    Tipo do adiantamento
                  </label>
                  <select
                    id="sal-tipo-ad"
                    className={NEO_SELECT}
                    value={tipoAdiantamento}
                    onChange={(e) =>
                      setTipoAdiantamento(e.target.value as TipoAdiantamento)
                    }
                  >
                    {Object.entries(TIPO_ADIANTAMENTO_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={NEO_LABEL} htmlFor="sal-val-ad">
                    {tipoAdiantamento === "percentual_bruto"
                      ? "Percentual (%)"
                      : "Valor fixo (R$)"}
                  </label>
                  <input
                    id="sal-val-ad"
                    inputMode="decimal"
                    className={NEO_INPUT}
                    value={valorAdiantamento}
                    onChange={(e) => setValorAdiantamento(e.target.value)}
                  />
                </div>

                <div>
                  <label className={NEO_LABEL} htmlFor="sal-r1">
                    Data do adiantamento
                  </label>
                  <select
                    id="sal-r1"
                    className={NEO_SELECT}
                    value={regraDia1}
                    onChange={(e) => setRegraDia1(e.target.value as TipoRegraDia)}
                  >
                    {Object.entries(REGRA_DIA_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                {regraDia1 !== "ultimo_dia" ? (
                  <div>
                    <label className={NEO_LABEL} htmlFor="sal-d1">
                      {regraDia1 === "dia_util" ? "Qual dia útil?" : "Dia do mês"}
                    </label>
                    <input
                      id="sal-d1"
                      type="number"
                      min={1}
                      max={31}
                      className={NEO_INPUT}
                      value={dia1}
                      onChange={(e) => setDia1(e.target.value)}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className={NEO_LABEL} htmlFor="sal-r2">
                  {pagoEmDuasVezes ? "Data do fechamento" : "Data do pagamento"}
                </label>
                <select
                  id="sal-r2"
                  className={NEO_SELECT}
                  value={regraDia2}
                  onChange={(e) => setRegraDia2(e.target.value as TipoRegraDia)}
                >
                  {Object.entries(REGRA_DIA_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              {regraDia2 !== "ultimo_dia" ? (
                <div>
                  <label className={NEO_LABEL} htmlFor="sal-d2">
                    {regraDia2 === "dia_util" ? "Qual dia útil?" : "Dia do mês"}
                  </label>
                  <input
                    id="sal-d2"
                    type="number"
                    min={1}
                    max={31}
                    className={NEO_INPUT}
                    value={dia2}
                    onChange={(e) => setDia2(e.target.value)}
                  />
                </div>
              ) : null}
            </div>
            <p className="text-[11px] text-[#fff8e7]/55">
              &ldquo;Dia útil&rdquo; inclui sábado (regra CLT); se o pagamento cair no sábado ou domingo, é antecipado para sexta-feira (não desconta feriados).
            </p>
          </div>

          {/* Preview ao vivo do holerite */}
          {preview ? (
            <div className="mt-4 rounded-lg border-2 border-[#80ed99]/60 bg-[#1f1f1f] p-3 text-xs">
              <p className="mb-2 font-black uppercase text-[#80ed99]">
                Prévia do holerite (CLT 2026)
              </p>
              <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
                <div>
                  <span className="block text-[#fff8e7]/60">Bruto</span>
                  <strong>{formatMoney(preview.salario_bruto)}</strong>
                </div>
                <div>
                  <span className="block text-[#fff8e7]/60">INSS</span>
                  <strong className="text-[#ff6b6b]">
                    -{formatMoney(preview.inss_efetivo)}
                  </strong>
                </div>
                <div>
                  <span className="block text-[#fff8e7]/60">IRRF</span>
                  <strong className="text-[#ff6b6b]">
                    -{formatMoney(preview.irrf_efetivo)}
                  </strong>
                </div>
                <div>
                  <span className="block text-[#fff8e7]/60">Outros</span>
                  <strong className="text-[#ff6b6b]">
                    -{formatMoney(preview.total_outros_descontos)}
                  </strong>
                </div>
                <div>
                  <span className="block text-[#fff8e7]/60">Líquido mensal</span>
                  <strong className="text-[#80ed99]">
                    {formatMoney(preview.salario_liquido)}
                  </strong>
                </div>
                <div>
                  <span className="block text-[#fff8e7]/60">
                    {pagoEmDuasVezes ? "Adiant. / Fecham." : "Parcela única"}
                  </span>
                  <strong>
                    {pagoEmDuasVezes
                      ? `${formatMoney(preview.valor_adiantamento_brl)} + ${formatMoney(preview.valor_fechamento_brl)}`
                      : formatMoney(preview.salario_liquido)}
                  </strong>
                </div>
              </div>
            </div>
          ) : null}

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              className={NEO_BTN_GHOST}
              onClick={() => {
                onFormOpenChange(false);
                onEdit(null);
              }}
            >
              Cancelar
            </button>
            <button type="submit" className={NEO_BTN_PRIMARY} disabled={saving}>
              {saving ? "Salvando..." : editing ? "Salvar salário" : "Cadastrar salário"}
            </button>
          </div>
        </form>
      ) : null}

      {salarios.length > 0 ? (
        <div className="grid gap-3 md:grid-cols-2">
          {salarios.map((s) => (
            <div key={s.id} className={NEO_CARD}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-black text-[#fff8e7]">
                    {s.nome} •{" "}
                    <span className="text-[#fff433]">{s.pessoa_apelido}</span>
                  </p>
                  <p className="text-xs text-[#fff8e7]/65">
                    Desde {formatDateBR(s.data_inicio)}
                    {s.data_fim ? ` até ${formatDateBR(s.data_fim)}` : ""}
                  </p>
                </div>

                <div className="flex gap-1.5">
                  {!s.data_fim ? (
                    <button
                      type="button"
                      className={NEO_BTN_GHOST}
                      onClick={() => handleEndHere(s)}
                      title={`Encerrar a partir de ${mes}`}
                    >
                      Encerrar
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={NEO_BTN_GHOST}
                    onClick={() => {
                      onEdit(s);
                      onFormOpenChange(true);
                    }}
                  >
                    <Pencil className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    className={NEO_BTN_DANGER}
                    onClick={() => handleDelete(s)}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-[#fff8e7]/15 bg-[#1f1f1f] p-2.5 text-xs">
                <div>
                  <span className="block text-[#fff8e7]/60">Bruto</span>
                  <strong className="text-[#fff8e7]">
                    {formatMoney(s.calculo.salario_bruto)}
                  </strong>
                </div>
                <div>
                  <span className="block text-[#fff8e7]/60">Descontos</span>
                  <strong className="text-[#ff6b6b]">
                    -{formatMoney(s.calculo.total_descontos)}
                  </strong>
                </div>
                <div>
                  <span className="block text-[#fff8e7]/60">Líquido</span>
                  <strong className="text-[#80ed99]">
                    {formatMoney(s.calculo.salario_liquido)}
                  </strong>
                </div>
              </div>

              <div className="mt-2 space-y-1 text-xs text-[#fff8e7]/75">
                <p>
                  INSS: {formatMoney(s.calculo.inss_efetivo)} • IRRF:{" "}
                  {formatMoney(s.calculo.irrf_efetivo)}
                  {Number(s.calculo.total_outros_descontos) > 0
                    ? ` • Outros: ${formatMoney(s.calculo.total_outros_descontos)}`
                    : ""}
                </p>
                {s.pago_em_duas_vezes ? (
                  <p>
                    Recebimentos: <strong>{formatMoney(s.calculo.valor_adiantamento_brl)}</strong>{" "}
                    ({formatRegraDia(s.regra_dia_1, s.dia_1)}) +{" "}
                    <strong>{formatMoney(s.calculo.valor_fechamento_brl)}</strong>{" "}
                    ({formatRegraDia(s.regra_dia_2, s.dia_2)})
                  </p>
                ) : (
                  <p>
                    Recebimento único:{" "}
                    <strong>{formatMoney(s.calculo.salario_liquido)}</strong> (
                    {formatRegraDia(s.regra_dia_2, s.dia_2)})
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
