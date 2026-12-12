"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  type Banco,
  type Bandeira,
  type Cartao,
  type Categoria,
  type Pessoa,
  BANCO_LABELS,
  BANDEIRA_LABELS,
  financeiroApi,
} from "@/lib/api/financeiro";
import {
  NEO_BTN_DANGER,
  NEO_BTN_PRIMARY,
  NEO_CARD,
  NEO_CARD_ACCENT,
  NEO_INPUT,
  NEO_LABEL,
  NEO_SELECT,
} from "./financeiro-styles";

interface CadastrosTabProps {
  categorias: Categoria[];
  cartoes: Cartao[];
  pessoas: Pessoa[];
  defaultPessoaId: string;
  onChanged: () => Promise<void>;
  onError: (msg: string) => void;
}

export function CadastrosTab({
  categorias,
  cartoes,
  pessoas,
  defaultPessoaId,
  onChanged,
  onError,
}: CadastrosTabProps) {
  const [catNome, setCatNome] = useState("");
  const [catSaving, setCatSaving] = useState(false);

  const [cartaoNome, setCartaoNome] = useState("");
  const [cartaoBanco, setCartaoBanco] = useState<Banco>("itau");
  const [cartaoBandeira, setCartaoBandeira] = useState<string>("mastercard");
  const [cartaoPessoa, setCartaoPessoa] = useState<string | null>(null);
  const [cartaoSaving, setCartaoSaving] = useState(false);

  const effectiveCartaoPessoa = cartaoPessoa !== null ? cartaoPessoa : defaultPessoaId;

  const handleAddCat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catNome.trim()) return;
    setCatSaving(true);
    try {
      await financeiroApi.createCategoria(catNome.trim());
      setCatNome("");
      await onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao criar categoria.");
    } finally {
      setCatSaving(false);
    }
  };

  const handleDeleteCat = async (c: Categoria) => {
    if (!window.confirm(`Excluir categoria "${c.nome_categoria}"?`)) return;
    try {
      await financeiroApi.deleteCategoria(c.id);
      await onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao excluir categoria.");
    }
  };

  const handleAddCartao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cartaoNome.trim()) return;
    setCartaoSaving(true);
    try {
      await financeiroApi.createCartao({
        nome_cartao: cartaoNome.trim(),
        banco: cartaoBanco,
        bandeira: cartaoBandeira ? (cartaoBandeira as Bandeira) : null,
        fk_id_pessoa: effectiveCartaoPessoa || null,
      });
      setCartaoNome("");
      await onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao criar cartão.");
    } finally {
      setCartaoSaving(false);
    }
  };

  const handleDeleteCartao = async (c: Cartao) => {
    if (!window.confirm(`Excluir cartão "${c.nome_cartao}"?`)) return;
    try {
      await financeiroApi.deleteCartao(c.id);
      await onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao excluir cartão.");
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Categorias */}
      <div className="space-y-4">
        <form onSubmit={handleAddCat} className={NEO_CARD_ACCENT}>
          <h3 className="mb-3 text-sm font-black uppercase text-[#fff433]">
            Nova categoria
          </h3>
          <div className="flex gap-2">
            <input
              className={NEO_INPUT}
              placeholder="Ex.: Mercado, Moradia, Lazer..."
              value={catNome}
              onChange={(e) => setCatNome(e.target.value)}
              required
            />
            <button type="submit" className={NEO_BTN_PRIMARY} disabled={catSaving}>
              <Plus className="size-4" />
              Criar
            </button>
          </div>
        </form>

        <div className={NEO_CARD}>
          <h4 className="mb-3 text-xs font-bold uppercase text-[#fff8e7]/70">
            Categorias cadastradas ({categorias.length})
          </h4>
          {categorias.length === 0 ? (
            <p className="text-sm text-[#fff8e7]/65">Nenhuma categoria ainda.</p>
          ) : (
            <div className="space-y-2">
              {categorias.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded border border-[#fff8e7]/20 bg-[#1f1f1f] px-3 py-2 text-sm"
                >
                  <span className="font-bold">{c.nome_categoria}</span>
                  <button
                    type="button"
                    className={NEO_BTN_DANGER}
                    onClick={() => handleDeleteCat(c)}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Cartões */}
      <div className="space-y-4">
        <form onSubmit={handleAddCartao} className={NEO_CARD_ACCENT}>
          <h3 className="mb-3 text-sm font-black uppercase text-[#fff433]">
            Novo cartão
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-3">
              <label className={NEO_LABEL} htmlFor="card-nome">
                Apelido do cartão
              </label>
              <input
                id="card-nome"
                className={NEO_INPUT}
                placeholder="Ex.: Itaú Black, Inter Gold..."
                value={cartaoNome}
                onChange={(e) => setCartaoNome(e.target.value)}
                required
              />
            </div>
            <div>
              <label className={NEO_LABEL} htmlFor="card-banco">
                Banco
              </label>
              <select
                id="card-banco"
                className={NEO_SELECT}
                value={cartaoBanco}
                onChange={(e) => setCartaoBanco(e.target.value as Banco)}
              >
                {Object.entries(BANCO_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={NEO_LABEL} htmlFor="card-bandeira">
                Bandeira
              </label>
              <select
                id="card-bandeira"
                className={NEO_SELECT}
                value={cartaoBandeira}
                onChange={(e) => setCartaoBandeira(e.target.value)}
              >
                <option value="">Opcional</option>
                {Object.entries(BANDEIRA_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={NEO_LABEL} htmlFor="card-pessoa">
                Dono
              </label>
              <select
                id="card-pessoa"
                className={NEO_SELECT}
                value={effectiveCartaoPessoa}
                onChange={(e) => setCartaoPessoa(e.target.value)}
              >
                {pessoas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.apelido}
                  </option>
                ))}
                <option value="">Compartilhado (Casal)</option>
              </select>
            </div>
            <div className="sm:col-span-3 flex justify-end">
              <button
                type="submit"
                className={NEO_BTN_PRIMARY}
                disabled={cartaoSaving}
              >
                <Plus className="size-4" />
                Criar
              </button>
            </div>
          </div>
        </form>

        <div className={NEO_CARD}>
          <h4 className="mb-3 text-xs font-bold uppercase text-[#fff8e7]/70">
            Cartões cadastrados ({cartoes.length})
          </h4>
          {cartoes.length === 0 ? (
            <p className="text-sm text-[#fff8e7]/65">Nenhum cartão ainda.</p>
          ) : (
            <div className="space-y-2">
              {cartoes.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded border border-[#fff8e7]/20 bg-[#1f1f1f] px-3 py-2 text-sm"
                >
                  <div>
                    <span className="font-bold">{c.nome_cartao}</span>
                    <span className="ml-2 text-xs text-[#fff8e7]/65">
                      {BANCO_LABELS[c.banco]}
                      {c.bandeira ? ` • ${BANDEIRA_LABELS[c.bandeira]}` : ""}
                      {" • "}
                      {c.pessoa_apelido ?? "Casal"}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={NEO_BTN_DANGER}
                    onClick={() => handleDeleteCartao(c)}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
