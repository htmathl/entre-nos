import calendar
from collections import defaultdict
from datetime import date, datetime, timedelta
from decimal import Decimal, ROUND_DOWN, ROUND_HALF_UP
import json
from uuid import UUID
from zoneinfo import ZoneInfo

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status

from app.core.security import CurrentUser, get_current_user, get_db
from app.schemas.financeiro import (
    AporteCreate,
    AporteOut,
    AporteUpdate,
    BreakdownItem,
    CartaoCreate,
    CartaoOut,
    CartaoUpdate,
    CategoriaCreate,
    CategoriaOut,
    CategoriaUpdate,
    CotacaoOut,
    DescontoSalarioItem,
    DespesaCreate,
    DespesaOut,
    DespesaUpdate,
    EntradaCreate,
    EntradaOut,
    EntradaUpdate,
    FonteRenda,
    Moeda,
    PessoaOut,
    Recorrencia,
    ReservaCreate,
    ReservaOut,
    ReservaUpdate,
    ResumoMensalOut,
    SalarioCalculoOut,
    SalarioCreate,
    SalarioOut,
    SalarioSimulacaoIn,
    SalarioUpdate,
    StatusAporte,
    TipoAdiantamento,
    TipoRegraDia,
)
from app.services.cambio import converter_para_brl, obter_cotacao
from app.services.folha import calcular_holerite, resolver_data_pagamento

router = APIRouter(prefix="/financeiro", tags=["financeiro"])

SP_TZ = ZoneInfo("America/Sao_Paulo")


def _month_bounds(mes: str | None) -> tuple[str, date, date]:
    if mes:
        year, month = map(int, mes.split("-"))
    else:
        hoje = datetime.now(SP_TZ).date()
        year, month = hoje.year, hoje.month

    start = date(year, month, 1)
    end = date(year + 1, 1, 1) if month == 12 else date(year, month + 1, 1)
    return f"{year:04d}-{month:02d}", start, end


def _add_months(base_date: date, offset: int) -> date:
    total_months = (base_date.year * 12 + (base_date.month - 1)) + offset
    year = total_months // 12
    month = (total_months % 12) + 1
    max_day = calendar.monthrange(year, month)[1]
    return date(year, month, min(base_date.day, max_day))


def _split_installments(total: Decimal, count: int) -> list[Decimal]:
    if count == 1:
        return [total.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)]
    base = (total / count).quantize(Decimal("0.01"), rounding=ROUND_DOWN)
    remainder = total.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP) - (base * count)
    return [base + remainder if i == 0 else base for i in range(count)]


def _expand_occurrences_for_month(
    start_date: date,
    recorrencia: str,
    data_fim: date | None,
    month_start: date,
    month_end: date,
) -> list[date]:
    upper = min(month_end, data_fim + timedelta(days=1)) if data_fim else month_end
    if start_date >= upper:
        return []

    if recorrencia == Recorrencia.unica.value:
        return [start_date] if month_start <= start_date < upper else []

    if recorrencia == Recorrencia.mensal.value:
        if (start_date.year, start_date.month) > (month_start.year, month_start.month):
            return []
        max_day = calendar.monthrange(month_start.year, month_start.month)[1]
        candidate = date(month_start.year, month_start.month, min(start_date.day, max_day))
        if month_start <= candidate < upper and candidate >= start_date:
            return [candidate]
        return []

    if recorrencia == Recorrencia.anual.value:
        if month_start.month != start_date.month or month_start.year < start_date.year:
            return []
        max_day = calendar.monthrange(month_start.year, month_start.month)[1]
        candidate = date(month_start.year, month_start.month, min(start_date.day, max_day))
        if month_start <= candidate < upper and candidate >= start_date:
            return [candidate]
        return []

    if recorrencia == Recorrencia.semanal.value:
        if start_date >= month_start:
            cur = start_date
        else:
            days_diff = (month_start - start_date).days
            steps = (days_diff + 6) // 7
            cur = start_date + timedelta(days=steps * 7)
        occurrences: list[date] = []
        while cur < upper:
            occurrences.append(cur)
            cur += timedelta(days=7)
        return occurrences

    return []


def _expand_rows_for_month(
    rows: list[asyncpg.Record],
    date_field: str,
    month_start: date,
    month_end: date,
) -> list[dict]:
    expanded: list[dict] = []
    for row in rows:
        item = dict(row)
        start_date: date = item[date_field]
        recorrencia: str = item.get("recorrencia") or Recorrencia.unica.value
        data_fim: date | None = item.get("data_fim")

        for occ_date in _expand_occurrences_for_month(
            start_date, recorrencia, data_fim, month_start, month_end
        ):
            projected = dict(item)
            projected["data_inicio"] = start_date
            projected[date_field] = occ_date
            projected["eh_projecao"] = occ_date != start_date
            expanded.append(projected)

    expanded.sort(key=lambda r: (r[date_field], r["id"]), reverse=True)
    return expanded


def _month_filter_sql(alias: str, date_col: str, p_start: int, p_end: int) -> str:
    return (
        f"(({alias}.{date_col} >= ${p_start} AND {alias}.{date_col} < ${p_end}) "
        f"OR ({alias}.recorrencia <> 'unica'::financeiro.recorrencia "
        f"AND {alias}.{date_col} < ${p_end} "
        f"AND ({alias}.data_fim IS NULL OR {alias}.data_fim >= ${p_start})))"
    )


def _fk_error(exc: asyncpg.ForeignKeyViolationError, delete_msg: str | None = None) -> HTTPException:
    if delete_msg:
        return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=delete_msg)
    return HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=f"Referência inválida: {exc.constraint_name or 'chave estrangeira não encontrada'}.",
    )


_DESPESA_SELECT = """
    SELECT
        d.id,
        d.nome_despesa,
        d.data_despesa,
        d.data_despesa AS data_inicio,
        d.data_fim,
        d.recorrencia::text AS recorrencia,
        false AS eh_projecao,
        d.valor_original,
        d.moeda::text AS moeda,
        d.valor_brl,
        d.taxa_cambio,
        d.n_parcela,
        COALESCE(cp.total_parcelas, 1) AS total_parcelas,
        d.origem::text AS origem,
        d.fk_id_importacao,
        d.fk_id_compra_parcelada,
        d.fk_id_categoria,
        cat.nome_categoria AS categoria_nome,
        d.fk_id_cartao,
        car.nome_cartao AS cartao_nome,
        d.fk_id_pessoa,
        p.apelido AS pessoa_apelido,
        d.created_at,
        d.updated_at
    FROM financeiro.despesa d
    JOIN nucleo.pessoa p ON p.id = d.fk_id_pessoa
    LEFT JOIN financeiro.categoria cat ON cat.id = d.fk_id_categoria
    LEFT JOIN financeiro.cartao car ON car.id = d.fk_id_cartao
    LEFT JOIN financeiro.compra_parcelada cp ON cp.id = d.fk_id_compra_parcelada
"""

_ENTRADA_SELECT = """
    SELECT
        e.id,
        e.nome_entrada,
        e.data_entrada,
        e.data_entrada AS data_inicio,
        e.data_fim,
        false AS eh_projecao,
        e.valor,
        e.recorrencia::text AS recorrencia,
        e.fonte_renda::text AS fonte_renda,
        e.fk_id_pessoa,
        p.apelido AS pessoa_apelido,
        e.created_at,
        e.updated_at
    FROM financeiro.entrada e
    JOIN nucleo.pessoa p ON p.id = e.fk_id_pessoa
"""

_CARTAO_SELECT = """
    SELECT
        c.id,
        c.nome_cartao,
        c.banco::text AS banco,
        c.bandeira::text AS bandeira,
        c.fk_id_pessoa,
        p.apelido AS pessoa_apelido
    FROM financeiro.cartao c
    LEFT JOIN nucleo.pessoa p ON p.id = c.fk_id_pessoa
"""

_RESERVA_SELECT = """
    SELECT
        r.id,
        r.nome,
        r.banco::text AS banco,
        r.meta,
        r.compartilhada,
        r.fk_id_pessoa,
        p.apelido AS pessoa_apelido,
        COALESCE(SUM(CASE WHEN a.status = 'guardado' THEN a.valor ELSE 0 END), 0)::decimal(10,2) AS total_guardado,
        COALESCE(SUM(CASE WHEN a.status = 'planejado' THEN a.valor ELSE 0 END), 0)::decimal(10,2) AS total_planejado,
        r.created_at
    FROM financeiro.reserva r
    JOIN nucleo.pessoa p ON p.id = r.fk_id_pessoa
    LEFT JOIN financeiro.aporte a ON a.fk_id_reserva = r.id
"""

_APORTE_SELECT = """
    SELECT
        a.id,
        a.fk_id_reserva,
        r.nome AS reserva_nome,
        a.valor,
        a.data_prevista,
        a.recorrencia::text AS recorrencia,
        a.status::text AS status,
        a.data_realizacao,
        a.fk_id_pessoa,
        p.apelido AS pessoa_apelido,
        a.created_at,
        a.updated_at
    FROM financeiro.aporte a
    JOIN financeiro.reserva r ON r.id = a.fk_id_reserva
    JOIN nucleo.pessoa p ON p.id = a.fk_id_pessoa
"""


# ── Pessoas & Câmbio ─────────────────────────────────────────────────────────


@router.get("/pessoas", response_model=list[PessoaOut])
async def listar_pessoas(conn: asyncpg.Connection = Depends(get_db)):
    rows = await conn.fetch(
        "SELECT id, nome_pessoa, apelido FROM nucleo.pessoa ORDER BY apelido;"
    )
    return [dict(r) for r in rows]


@router.get("/cambio", response_model=list[CotacaoOut])
async def listar_cotacoes(_: CurrentUser = Depends(get_current_user)):
    usd = await obter_cotacao(Moeda.USD)
    eur = await obter_cotacao(Moeda.EUR)
    return [usd, eur]


# ── Categorias ───────────────────────────────────────────────────────────────


@router.get("/categorias", response_model=list[CategoriaOut])
async def listar_categorias(conn: asyncpg.Connection = Depends(get_db)):
    rows = await conn.fetch(
        "SELECT id, nome_categoria FROM financeiro.categoria ORDER BY nome_categoria;"
    )
    return [dict(r) for r in rows]


@router.post("/categorias", response_model=CategoriaOut, status_code=status.HTTP_201_CREATED)
async def criar_categoria(
    payload: CategoriaCreate,
    conn: asyncpg.Connection = Depends(get_db),
):
    row = await conn.fetchrow(
        "INSERT INTO financeiro.categoria (nome_categoria) VALUES ($1) RETURNING id, nome_categoria;",
        payload.nome_categoria.strip(),
    )
    return dict(row)


@router.patch("/categorias/{categoria_id}", response_model=CategoriaOut)
async def atualizar_categoria(
    categoria_id: int,
    payload: CategoriaUpdate,
    conn: asyncpg.Connection = Depends(get_db),
):
    row = await conn.fetchrow(
        "UPDATE financeiro.categoria SET nome_categoria = $1 WHERE id = $2 RETURNING id, nome_categoria;",
        payload.nome_categoria.strip(),
        categoria_id,
    )
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Categoria não encontrada.")
    return dict(row)


@router.delete("/categorias/{categoria_id}", status_code=status.HTTP_204_NO_CONTENT)
async def deletar_categoria(
    categoria_id: int,
    conn: asyncpg.Connection = Depends(get_db),
):
    try:
        deleted = await conn.fetchval(
            "DELETE FROM financeiro.categoria WHERE id = $1 RETURNING id;",
            categoria_id,
        )
    except asyncpg.ForeignKeyViolationError as exc:
        raise _fk_error(exc, "Categoria em uso por despesas existentes.") from exc
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Categoria não encontrada.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ── Cartões ──────────────────────────────────────────────────────────────────


@router.get("/cartoes", response_model=list[CartaoOut])
async def listar_cartoes(
    pessoa_id: UUID | None = None,
    conn: asyncpg.Connection = Depends(get_db),
):
    if pessoa_id is not None:
        rows = await conn.fetch(
            f"{_CARTAO_SELECT} WHERE (c.fk_id_pessoa = $1 OR c.fk_id_pessoa IS NULL) ORDER BY c.nome_cartao;",
            pessoa_id,
        )
    else:
        rows = await conn.fetch(f"{_CARTAO_SELECT} ORDER BY c.nome_cartao;")
    return [dict(r) for r in rows]


@router.post("/cartoes", response_model=CartaoOut, status_code=status.HTTP_201_CREATED)
async def criar_cartao(
    payload: CartaoCreate,
    conn: asyncpg.Connection = Depends(get_db),
):
    try:
        new_id = await conn.fetchval(
            """
            INSERT INTO financeiro.cartao (nome_cartao, banco, bandeira, fk_id_pessoa)
            VALUES ($1, $2::financeiro.banco, $3::financeiro.bandeira, $4)
            RETURNING id;
            """,
            payload.nome_cartao.strip(),
            payload.banco.value,
            payload.bandeira.value if payload.bandeira else None,
            payload.fk_id_pessoa,
        )
    except asyncpg.ForeignKeyViolationError as exc:
        raise _fk_error(exc) from exc

    row = await conn.fetchrow(f"{_CARTAO_SELECT} WHERE c.id = $1;", new_id)
    return dict(row)


@router.patch("/cartoes/{cartao_id}", response_model=CartaoOut)
async def atualizar_cartao(
    cartao_id: int,
    payload: CartaoUpdate,
    conn: asyncpg.Connection = Depends(get_db),
):
    current = await conn.fetchrow(
        "SELECT id, nome_cartao, banco::text AS banco, bandeira::text AS bandeira, fk_id_pessoa FROM financeiro.cartao WHERE id = $1;",
        cartao_id,
    )
    if not current:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cartão não encontrado.")

    fields = payload.model_fields_set
    nome = payload.nome_cartao.strip() if "nome_cartao" in fields and payload.nome_cartao is not None else current["nome_cartao"]
    banco = payload.banco.value if "banco" in fields and payload.banco is not None else current["banco"]
    bandeira = (
        payload.bandeira.value if payload.bandeira else None
    ) if "bandeira" in fields else current["bandeira"]
    pessoa_id = payload.fk_id_pessoa if "fk_id_pessoa" in fields else current["fk_id_pessoa"]

    try:
        await conn.execute(
            """
            UPDATE financeiro.cartao
            SET nome_cartao = $1,
                banco = $2::financeiro.banco,
                bandeira = $3::financeiro.bandeira,
                fk_id_pessoa = $4
            WHERE id = $5;
            """,
            nome,
            banco,
            bandeira,
            pessoa_id,
            cartao_id,
        )
    except asyncpg.ForeignKeyViolationError as exc:
        raise _fk_error(exc) from exc

    row = await conn.fetchrow(f"{_CARTAO_SELECT} WHERE c.id = $1;", cartao_id)
    return dict(row)


@router.delete("/cartoes/{cartao_id}", status_code=status.HTTP_204_NO_CONTENT)
async def deletar_cartao(
    cartao_id: int,
    conn: asyncpg.Connection = Depends(get_db),
):
    try:
        deleted = await conn.fetchval(
            "DELETE FROM financeiro.cartao WHERE id = $1 RETURNING id;",
            cartao_id,
        )
    except asyncpg.ForeignKeyViolationError as exc:
        raise _fk_error(exc, "Cartão em uso por despesas ou importações existentes.") from exc
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cartão não encontrado.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ── Despesas ─────────────────────────────────────────────────────────────────


@router.get("/despesas", response_model=list[DespesaOut])
async def listar_despesas(
    mes: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
    categoria_id: int | None = None,
    cartao_id: int | None = None,
    pessoa_id: UUID | None = None,
    q: str | None = None,
    conn: asyncpg.Connection = Depends(get_db),
):
    conditions: list[str] = []
    params: list[object] = []

    month_bounds: tuple[date, date] | None = None
    if mes is not None:
        _, start, end = _month_bounds(mes)
        month_bounds = (start, end)
        params.extend([start, end])
        conditions.append(_month_filter_sql("d", "data_despesa", len(params) - 1, len(params)))
    if categoria_id is not None:
        params.append(categoria_id)
        conditions.append(f"d.fk_id_categoria = ${len(params)}")
    if cartao_id is not None:
        params.append(cartao_id)
        conditions.append(f"d.fk_id_cartao = ${len(params)}")
    if pessoa_id is not None:
        params.append(pessoa_id)
        conditions.append(f"d.fk_id_pessoa = ${len(params)}")
    if q and q.strip():
        params.append(f"%{q.strip()}%")
        conditions.append(f"d.nome_despesa ILIKE ${len(params)}")

    where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    rows = await conn.fetch(
        f"{_DESPESA_SELECT} {where_sql} ORDER BY d.data_despesa DESC, d.id DESC;",
        *params,
    )
    if month_bounds:
        return _expand_rows_for_month(rows, "data_despesa", month_bounds[0], month_bounds[1])
    return [dict(r) for r in rows]


@router.post("/despesas", response_model=list[DespesaOut], status_code=status.HTTP_201_CREATED)
async def criar_despesa(
    payload: DespesaCreate,
    current_user: CurrentUser = Depends(get_current_user),
    conn: asyncpg.Connection = Depends(get_db),
):
    pessoa_id = payload.fk_id_pessoa or current_user.id
    nome = payload.nome_despesa.strip()

    if payload.total_parcelas > 1 and payload.valor_e_total:
        valores_parcela = _split_installments(payload.valor_original, payload.total_parcelas)
    else:
        unitario = payload.valor_original.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        valores_parcela = [unitario for _ in range(payload.total_parcelas)]

    # Converte o primeiro valor para obter taxa congelada única da compra
    primeiro_brl, taxa_cambio = await converter_para_brl(
        valores_parcela[0], payload.moeda, payload.taxa_cambio_manual
    )
    valores_brl: list[Decimal] = [primeiro_brl]
    for valor_orig in valores_parcela[1:]:
        if payload.moeda == Moeda.BRL or taxa_cambio is None:
            valores_brl.append(valor_orig)
        else:
            valores_brl.append(
                (valor_orig * taxa_cambio).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            )

    try:
        compra_parcelada_id: int | None = None
        if payload.total_parcelas > 1:
            valor_total_brl = sum(valores_brl, Decimal("0.00"))
            compra_parcelada_id = await conn.fetchval(
                """
                INSERT INTO financeiro.compra_parcelada (
                    nome, valor_total, total_parcelas, fk_id_categoria, fk_id_pessoa
                )
                VALUES ($1, $2, $3, $4, $5)
                RETURNING id;
                """,
                nome,
                valor_total_brl,
                payload.total_parcelas,
                payload.fk_id_categoria,
                pessoa_id,
            )

        created_ids: list[int] = []
        for idx in range(payload.total_parcelas):
            data_parcela = _add_months(payload.data_despesa, idx)
            new_id = await conn.fetchval(
                """
                INSERT INTO financeiro.despesa (
                    nome_despesa, data_despesa, valor_original, moeda, valor_brl, taxa_cambio,
                    n_parcela, origem, fk_id_compra_parcelada, fk_id_categoria, fk_id_cartao, fk_id_pessoa,
                    recorrencia, data_fim
                )
                VALUES (
                    $1, $2, $3, $4::financeiro.moeda, $5, $6,
                    $7, 'manual'::financeiro.origem_despesa, $8, $9, $10, $11,
                    $12::financeiro.recorrencia, $13
                )
                RETURNING id;
                """,
                nome,
                data_parcela,
                valores_parcela[idx],
                payload.moeda.value,
                valores_brl[idx],
                taxa_cambio,
                idx + 1,
                compra_parcelada_id,
                payload.fk_id_categoria,
                payload.fk_id_cartao,
                pessoa_id,
                payload.recorrencia.value,
                payload.data_fim if payload.recorrencia != Recorrencia.unica else None,
            )
            created_ids.append(new_id)
    except asyncpg.ForeignKeyViolationError as exc:
        raise _fk_error(exc) from exc

    rows = await conn.fetch(
        f"{_DESPESA_SELECT} WHERE d.id = ANY($1::int[]) ORDER BY d.n_parcela ASC;",
        created_ids,
    )
    return [dict(r) for r in rows]


@router.patch("/despesas/{despesa_id}", response_model=DespesaOut)
async def atualizar_despesa(
    despesa_id: int,
    payload: DespesaUpdate,
    conn: asyncpg.Connection = Depends(get_db),
):
    current = await conn.fetchrow(
        """
        SELECT id, nome_despesa, data_despesa, valor_original, moeda::text AS moeda,
               valor_brl, taxa_cambio, fk_id_compra_parcelada, fk_id_categoria, fk_id_cartao,
               fk_id_pessoa, recorrencia::text AS recorrencia, data_fim
        FROM financeiro.despesa
        WHERE id = $1;
        """,
        despesa_id,
    )
    if not current:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Despesa não encontrada.")

    fields = payload.model_fields_set
    nome = payload.nome_despesa.strip() if "nome_despesa" in fields and payload.nome_despesa is not None else current["nome_despesa"]
    data_desp = payload.data_despesa if "data_despesa" in fields and payload.data_despesa is not None else current["data_despesa"]
    valor_orig = payload.valor_original if "valor_original" in fields and payload.valor_original is not None else current["valor_original"]
    moeda = payload.moeda if "moeda" in fields and payload.moeda is not None else Moeda(current["moeda"])
    recorrencia = payload.recorrencia.value if "recorrencia" in fields and payload.recorrencia is not None else current["recorrencia"]
    data_fim = payload.data_fim if "data_fim" in fields else current["data_fim"]
    if recorrencia == Recorrencia.unica.value:
        data_fim = None
    if current["fk_id_compra_parcelada"] is not None and recorrencia != Recorrencia.unica.value:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Compra parcelada não pode ser recorrente.")
    if data_fim is not None and data_fim < data_desp:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="data_fim não pode ser anterior a data_despesa.")

    categoria_id = payload.fk_id_categoria if "fk_id_categoria" in fields else current["fk_id_categoria"]
    cartao_id = payload.fk_id_cartao if "fk_id_cartao" in fields else current["fk_id_cartao"]
    pessoa_id = payload.fk_id_pessoa if "fk_id_pessoa" in fields and payload.fk_id_pessoa is not None else current["fk_id_pessoa"]

    if any(k in fields for k in ("valor_original", "moeda", "taxa_cambio_manual")):
        valor_brl, taxa_cambio = await converter_para_brl(
            valor_orig, moeda, payload.taxa_cambio_manual
        )
    else:
        valor_brl = current["valor_brl"]
        taxa_cambio = current["taxa_cambio"]

    try:
        await conn.execute(
            """
            UPDATE financeiro.despesa
            SET nome_despesa = $1,
                data_despesa = $2,
                valor_original = $3,
                moeda = $4::financeiro.moeda,
                valor_brl = $5,
                taxa_cambio = $6,
                fk_id_categoria = $7,
                fk_id_cartao = $8,
                fk_id_pessoa = $9,
                recorrencia = $10::financeiro.recorrencia,
                data_fim = $11,
                updated_at = now()
            WHERE id = $12;
            """,
            nome,
            data_desp,
            valor_orig,
            moeda.value,
            valor_brl,
            taxa_cambio,
            categoria_id,
            cartao_id,
            pessoa_id,
            recorrencia,
            data_fim,
            despesa_id,
        )
    except asyncpg.ForeignKeyViolationError as exc:
        raise _fk_error(exc) from exc

    row = await conn.fetchrow(f"{_DESPESA_SELECT} WHERE d.id = $1;", despesa_id)
    return dict(row)


@router.delete("/despesas/{despesa_id}", status_code=status.HTTP_204_NO_CONTENT)
async def deletar_despesa(
    despesa_id: int,
    apagar_todas_parcelas: bool = False,
    conn: asyncpg.Connection = Depends(get_db),
):
    row = await conn.fetchrow(
        "SELECT id, fk_id_compra_parcelada FROM financeiro.despesa WHERE id = $1;",
        despesa_id,
    )
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Despesa não encontrada.")

    compra_id = row["fk_id_compra_parcelada"]
    if apagar_todas_parcelas and compra_id is not None:
        await conn.execute(
            "DELETE FROM financeiro.despesa WHERE fk_id_compra_parcelada = $1;",
            compra_id,
        )
        await conn.execute(
            "DELETE FROM financeiro.compra_parcelada WHERE id = $1;",
            compra_id,
        )
    else:
        await conn.execute("DELETE FROM financeiro.despesa WHERE id = $1;", despesa_id)
        if compra_id is not None:
            restantes = await conn.fetchval(
                "SELECT count(*) FROM financeiro.despesa WHERE fk_id_compra_parcelada = $1;",
                compra_id,
            )
            if restantes == 0:
                await conn.execute(
                    "DELETE FROM financeiro.compra_parcelada WHERE id = $1;",
                    compra_id,
                )

    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ── Entradas ─────────────────────────────────────────────────────────────────


_SALARIO_SELECT = """
    SELECT
        s.id,
        s.nome,
        s.salario_bruto,
        s.dependentes,
        s.inss_manual,
        s.irrf_manual,
        s.outros_descontos,
        s.pago_em_duas_vezes,
        s.tipo_adiantamento::text AS tipo_adiantamento,
        s.valor_adiantamento,
        s.regra_dia_1::text AS regra_dia_1,
        s.dia_1,
        s.regra_dia_2::text AS regra_dia_2,
        s.dia_2,
        s.data_inicio,
        s.data_fim,
        s.fk_id_pessoa,
        p.apelido AS pessoa_apelido,
        s.created_at,
        s.updated_at
    FROM financeiro.salario s
    JOIN nucleo.pessoa p ON p.id = s.fk_id_pessoa
"""


def _parse_descontos_json(raw: object) -> list[DescontoSalarioItem]:
    if isinstance(raw, str):
        parsed = json.loads(raw)
    elif isinstance(raw, list):
        parsed = raw
    else:
        parsed = []
    return [DescontoSalarioItem(**item) for item in parsed]


def _build_salario_out(row: asyncpg.Record) -> dict:
    item = dict(row)
    outros = _parse_descontos_json(item["outros_descontos"])
    calculo = calcular_holerite(
        salario_bruto=item["salario_bruto"],
        dependentes=item["dependentes"],
        inss_manual=item["inss_manual"],
        irrf_manual=item["irrf_manual"],
        outros_descontos=outros,
        pago_em_duas_vezes=item["pago_em_duas_vezes"],
        tipo_adiantamento=TipoAdiantamento(item["tipo_adiantamento"]),
        valor_adiantamento=item["valor_adiantamento"],
    )
    item["outros_descontos"] = outros
    item["calculo"] = calculo
    return item


def _expand_salarios_for_month(
    salario_rows: list[asyncpg.Record],
    month_start: date,
    month_end: date,
) -> tuple[list[dict], Decimal, Decimal]:
    entradas: list[dict] = []
    total_bruto = Decimal("0.00")
    total_descontos = Decimal("0.00")

    for row in salario_rows:
        s = _build_salario_out(row)
        calc: SalarioCalculoOut = s["calculo"]
        total_bruto += calc.salario_bruto
        total_descontos += calc.total_descontos

        if s["pago_em_duas_vezes"]:
            dt_1 = resolver_data_pagamento(
                month_start.year,
                month_start.month,
                TipoRegraDia(s["regra_dia_1"]),
                s["dia_1"],
            )
            dt_2 = resolver_data_pagamento(
                month_start.year,
                month_start.month,
                TipoRegraDia(s["regra_dia_2"]),
                s["dia_2"],
            )
            parcelas = [
                (1, f"{s['nome']} (Adiantamento)", dt_1, calc.valor_adiantamento_brl),
                (2, f"{s['nome']} (Pagamento)", dt_2, calc.valor_fechamento_brl),
            ]
        else:
            dt_u = resolver_data_pagamento(
                month_start.year,
                month_start.month,
                TipoRegraDia(s["regra_dia_2"]),
                s["dia_2"],
            )
            parcelas = [(1, s["nome"], dt_u, calc.salario_liquido)]

        for idx, label, dt_pag, valor in parcelas:
            if valor <= 0 or not (month_start <= dt_pag < month_end):
                continue
            entradas.append(
                {
                    "id": -(s["id"] * 10 + idx),
                    "nome_entrada": label,
                    "data_entrada": dt_pag,
                    "data_inicio": s["data_inicio"],
                    "data_fim": s["data_fim"],
                    "eh_projecao": True,
                    "origem_salario_id": s["id"],
                    "valor": valor,
                    "recorrencia": Recorrencia.mensal.value,
                    "fonte_renda": FonteRenda.salario.value,
                    "fk_id_pessoa": s["fk_id_pessoa"],
                    "pessoa_apelido": s["pessoa_apelido"],
                    "created_at": s["created_at"],
                    "updated_at": s["updated_at"],
                }
            )

    return entradas, total_bruto, total_descontos


@router.get("/entradas", response_model=list[EntradaOut])
async def listar_entradas(
    mes: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
    pessoa_id: UUID | None = None,
    conn: asyncpg.Connection = Depends(get_db),
):
    conditions: list[str] = []
    params: list[object] = []

    month_bounds: tuple[date, date] | None = None
    if mes is not None:
        _, start, end = _month_bounds(mes)
        month_bounds = (start, end)
        params.extend([start, end])
        conditions.append(_month_filter_sql("e", "data_entrada", len(params) - 1, len(params)))
    if pessoa_id is not None:
        params.append(pessoa_id)
        conditions.append(f"e.fk_id_pessoa = ${len(params)}")

    where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    rows = await conn.fetch(
        f"{_ENTRADA_SELECT} {where_sql} ORDER BY e.data_entrada DESC, e.id DESC;",
        *params,
    )
    if not month_bounds:
        return [dict(r) for r in rows]

    expanded = _expand_rows_for_month(rows, "data_entrada", month_bounds[0], month_bounds[1])

    sal_conds = [
        "s.data_inicio < $2",
        "(s.data_fim IS NULL OR s.data_fim >= $1)",
    ]
    sal_params: list[object] = [month_bounds[0], month_bounds[1]]
    if pessoa_id is not None:
        sal_params.append(pessoa_id)
        sal_conds.append(f"s.fk_id_pessoa = ${len(sal_params)}")

    sal_rows = await conn.fetch(
        f"{_SALARIO_SELECT} WHERE {' AND '.join(sal_conds)};",
        *sal_params,
    )
    sal_entradas, _, _ = _expand_salarios_for_month(sal_rows, month_bounds[0], month_bounds[1])
    combined = expanded + sal_entradas
    combined.sort(key=lambda r: (r["data_entrada"], r["id"]), reverse=True)
    return combined


@router.post("/entradas", response_model=EntradaOut, status_code=status.HTTP_201_CREATED)
async def criar_entrada(
    payload: EntradaCreate,
    current_user: CurrentUser = Depends(get_current_user),
    conn: asyncpg.Connection = Depends(get_db),
):
    pessoa_id = payload.fk_id_pessoa or current_user.id
    try:
        new_id = await conn.fetchval(
            """
            INSERT INTO financeiro.entrada (
                nome_entrada, data_entrada, valor, recorrencia, data_fim, fonte_renda, fk_id_pessoa
            )
            VALUES ($1, $2, $3, $4::financeiro.recorrencia, $5, $6::financeiro.fonte_renda, $7)
            RETURNING id;
            """,
            payload.nome_entrada.strip(),
            payload.data_entrada,
            payload.valor,
            payload.recorrencia.value,
            payload.data_fim if payload.recorrencia != Recorrencia.unica else None,
            payload.fonte_renda.value,
            pessoa_id,
        )
    except asyncpg.ForeignKeyViolationError as exc:
        raise _fk_error(exc) from exc

    row = await conn.fetchrow(f"{_ENTRADA_SELECT} WHERE e.id = $1;", new_id)
    return dict(row)


@router.patch("/entradas/{entrada_id}", response_model=EntradaOut)
async def atualizar_entrada(
    entrada_id: int,
    payload: EntradaUpdate,
    conn: asyncpg.Connection = Depends(get_db),
):
    current = await conn.fetchrow(
        """
        SELECT id, nome_entrada, data_entrada, valor,
               recorrencia::text AS recorrencia, data_fim,
               fonte_renda::text AS fonte_renda, fk_id_pessoa
        FROM financeiro.entrada
        WHERE id = $1;
        """,
        entrada_id,
    )
    if not current:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Entrada não encontrada.")

    fields = payload.model_fields_set
    nome = payload.nome_entrada.strip() if "nome_entrada" in fields and payload.nome_entrada is not None else current["nome_entrada"]
    data_ent = payload.data_entrada if "data_entrada" in fields and payload.data_entrada is not None else current["data_entrada"]
    valor = payload.valor if "valor" in fields and payload.valor is not None else current["valor"]
    recorrencia = payload.recorrencia.value if "recorrencia" in fields and payload.recorrencia is not None else current["recorrencia"]
    data_fim = payload.data_fim if "data_fim" in fields else current["data_fim"]
    if recorrencia == Recorrencia.unica.value:
        data_fim = None
    if data_fim is not None and data_fim < data_ent:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="data_fim não pode ser anterior a data_entrada.")

    fonte = payload.fonte_renda.value if "fonte_renda" in fields and payload.fonte_renda is not None else current["fonte_renda"]
    pessoa_id = payload.fk_id_pessoa if "fk_id_pessoa" in fields and payload.fk_id_pessoa is not None else current["fk_id_pessoa"]

    try:
        await conn.execute(
            """
            UPDATE financeiro.entrada
            SET nome_entrada = $1,
                data_entrada = $2,
                valor = $3,
                recorrencia = $4::financeiro.recorrencia,
                data_fim = $5,
                fonte_renda = $6::financeiro.fonte_renda,
                fk_id_pessoa = $7,
                updated_at = now()
            WHERE id = $8;
            """,
            nome,
            data_ent,
            valor,
            recorrencia,
            data_fim,
            fonte,
            pessoa_id,
            entrada_id,
        )
    except asyncpg.ForeignKeyViolationError as exc:
        raise _fk_error(exc) from exc

    row = await conn.fetchrow(f"{_ENTRADA_SELECT} WHERE e.id = $1;", entrada_id)
    return dict(row)


@router.delete("/entradas/{entrada_id}", status_code=status.HTTP_204_NO_CONTENT)
async def deletar_entrada(
    entrada_id: int,
    conn: asyncpg.Connection = Depends(get_db),
):
    deleted = await conn.fetchval(
        "DELETE FROM financeiro.entrada WHERE id = $1 RETURNING id;",
        entrada_id,
    )
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Entrada não encontrada.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ── Reservas & Aportes ───────────────────────────────────────────────────────


@router.get("/reservas", response_model=list[ReservaOut])
async def listar_reservas(
    pessoa_id: UUID | None = None,
    conn: asyncpg.Connection = Depends(get_db),
):
    if pessoa_id is not None:
        rows = await conn.fetch(
            f"{_RESERVA_SELECT} WHERE (r.fk_id_pessoa = $1 OR r.compartilhada = true) GROUP BY r.id, p.apelido ORDER BY r.created_at DESC, r.id DESC;",
            pessoa_id,
        )
    else:
        rows = await conn.fetch(
            f"{_RESERVA_SELECT} GROUP BY r.id, p.apelido ORDER BY r.created_at DESC, r.id DESC;"
        )
    return [dict(r) for r in rows]


@router.post("/reservas", response_model=ReservaOut, status_code=status.HTTP_201_CREATED)
async def criar_reserva(
    payload: ReservaCreate,
    current_user: CurrentUser = Depends(get_current_user),
    conn: asyncpg.Connection = Depends(get_db),
):
    pessoa_id = payload.fk_id_pessoa or current_user.id
    try:
        new_id = await conn.fetchval(
            """
            INSERT INTO financeiro.reserva (nome, banco, meta, compartilhada, fk_id_pessoa)
            VALUES ($1, $2::financeiro.banco, $3, $4, $5)
            RETURNING id;
            """,
            payload.nome.strip(),
            payload.banco.value,
            payload.meta,
            payload.compartilhada,
            pessoa_id,
        )
    except asyncpg.ForeignKeyViolationError as exc:
        raise _fk_error(exc) from exc

    row = await conn.fetchrow(
        f"{_RESERVA_SELECT} WHERE r.id = $1 GROUP BY r.id, p.apelido;",
        new_id,
    )
    return dict(row)


@router.patch("/reservas/{reserva_id}", response_model=ReservaOut)
async def atualizar_reserva(
    reserva_id: int,
    payload: ReservaUpdate,
    conn: asyncpg.Connection = Depends(get_db),
):
    current = await conn.fetchrow(
        "SELECT id, nome, banco::text AS banco, meta, compartilhada, fk_id_pessoa FROM financeiro.reserva WHERE id = $1;",
        reserva_id,
    )
    if not current:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reserva não encontrada.")

    fields = payload.model_fields_set
    nome = payload.nome.strip() if "nome" in fields and payload.nome is not None else current["nome"]
    banco = payload.banco.value if "banco" in fields and payload.banco is not None else current["banco"]
    meta = payload.meta if "meta" in fields else current["meta"]
    compartilhada = payload.compartilhada if "compartilhada" in fields and payload.compartilhada is not None else current["compartilhada"]
    pessoa_id = payload.fk_id_pessoa if "fk_id_pessoa" in fields and payload.fk_id_pessoa is not None else current["fk_id_pessoa"]

    try:
        await conn.execute(
            """
            UPDATE financeiro.reserva
            SET nome = $1, banco = $2::financeiro.banco, meta = $3, compartilhada = $4, fk_id_pessoa = $5
            WHERE id = $6;
            """,
            nome,
            banco,
            meta,
            compartilhada,
            pessoa_id,
            reserva_id,
        )
    except asyncpg.ForeignKeyViolationError as exc:
        raise _fk_error(exc) from exc

    row = await conn.fetchrow(
        f"{_RESERVA_SELECT} WHERE r.id = $1 GROUP BY r.id, p.apelido;",
        reserva_id,
    )
    return dict(row)


@router.delete("/reservas/{reserva_id}", status_code=status.HTTP_204_NO_CONTENT)
async def deletar_reserva(
    reserva_id: int,
    conn: asyncpg.Connection = Depends(get_db),
):
    try:
        deleted = await conn.fetchval(
            "DELETE FROM financeiro.reserva WHERE id = $1 RETURNING id;",
            reserva_id,
        )
    except asyncpg.ForeignKeyViolationError as exc:
        raise _fk_error(exc, "Reserva possui aportes vinculados; remova os aportes antes.") from exc
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reserva não encontrada.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/aportes", response_model=list[AporteOut])
async def listar_aportes(
    mes: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
    reserva_id: int | None = None,
    status_aporte: StatusAporte | None = Query(default=None, alias="status"),
    pessoa_id: UUID | None = None,
    conn: asyncpg.Connection = Depends(get_db),
):
    conditions: list[str] = []
    params: list[object] = []

    if mes is not None:
        _, start, end = _month_bounds(mes)
        params.extend([start, end])
        conditions.append(
            f"COALESCE(a.data_realizacao, a.data_prevista) >= ${len(params) - 1} "
            f"AND COALESCE(a.data_realizacao, a.data_prevista) < ${len(params)}"
        )
    if reserva_id is not None:
        params.append(reserva_id)
        conditions.append(f"a.fk_id_reserva = ${len(params)}")
    if status_aporte is not None:
        params.append(status_aporte.value)
        conditions.append(f"a.status = ${len(params)}::financeiro.status_aporte")
    if pessoa_id is not None:
        params.append(pessoa_id)
        conditions.append(f"a.fk_id_pessoa = ${len(params)}")

    where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    rows = await conn.fetch(
        f"{_APORTE_SELECT} {where_sql} ORDER BY a.data_prevista DESC, a.id DESC;",
        *params,
    )
    return [dict(r) for r in rows]


@router.post("/aportes", response_model=AporteOut, status_code=status.HTTP_201_CREATED)
async def criar_aporte(
    payload: AporteCreate,
    current_user: CurrentUser = Depends(get_current_user),
    conn: asyncpg.Connection = Depends(get_db),
):
    pessoa_id = payload.fk_id_pessoa or current_user.id
    data_real = payload.data_realizacao
    if payload.status == StatusAporte.guardado and data_real is None:
        data_real = datetime.now(SP_TZ).date()

    try:
        new_id = await conn.fetchval(
            """
            INSERT INTO financeiro.aporte (
                fk_id_reserva, valor, data_prevista, recorrencia, status, data_realizacao, fk_id_pessoa
            )
            VALUES (
                $1, $2, $3, $4::financeiro.recorrencia, $5::financeiro.status_aporte, $6, $7
            )
            RETURNING id;
            """,
            payload.fk_id_reserva,
            payload.valor,
            payload.data_prevista,
            payload.recorrencia.value,
            payload.status.value,
            data_real,
            pessoa_id,
        )
    except asyncpg.ForeignKeyViolationError as exc:
        raise _fk_error(exc) from exc

    row = await conn.fetchrow(f"{_APORTE_SELECT} WHERE a.id = $1;", new_id)
    return dict(row)


@router.patch("/aportes/{aporte_id}", response_model=AporteOut)
async def atualizar_aporte(
    aporte_id: int,
    payload: AporteUpdate,
    conn: asyncpg.Connection = Depends(get_db),
):
    current = await conn.fetchrow(
        """
        SELECT id, fk_id_reserva, valor, data_prevista,
               recorrencia::text AS recorrencia, status::text AS status,
               data_realizacao, fk_id_pessoa
        FROM financeiro.aporte
        WHERE id = $1;
        """,
        aporte_id,
    )
    if not current:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Aporte não encontrado.")

    fields = payload.model_fields_set
    reserva_id = payload.fk_id_reserva if "fk_id_reserva" in fields and payload.fk_id_reserva is not None else current["fk_id_reserva"]
    valor = payload.valor if "valor" in fields and payload.valor is not None else current["valor"]
    data_prev = payload.data_prevista if "data_prevista" in fields and payload.data_prevista is not None else current["data_prevista"]
    recorrencia = payload.recorrencia.value if "recorrencia" in fields and payload.recorrencia is not None else current["recorrencia"]
    status_val = payload.status.value if "status" in fields and payload.status is not None else current["status"]
    pessoa_id = payload.fk_id_pessoa if "fk_id_pessoa" in fields and payload.fk_id_pessoa is not None else current["fk_id_pessoa"]

    if "data_realizacao" in fields:
        data_real = payload.data_realizacao
    elif status_val == StatusAporte.guardado.value and current["data_realizacao"] is None:
        data_real = datetime.now(SP_TZ).date()
    elif status_val != StatusAporte.guardado.value and "status" in fields:
        data_real = None
    else:
        data_real = current["data_realizacao"]

    try:
        await conn.execute(
            """
            UPDATE financeiro.aporte
            SET fk_id_reserva = $1,
                valor = $2,
                data_prevista = $3,
                recorrencia = $4::financeiro.recorrencia,
                status = $5::financeiro.status_aporte,
                data_realizacao = $6,
                fk_id_pessoa = $7,
                updated_at = now()
            WHERE id = $8;
            """,
            reserva_id,
            valor,
            data_prev,
            recorrencia,
            status_val,
            data_real,
            pessoa_id,
            aporte_id,
        )
    except asyncpg.ForeignKeyViolationError as exc:
        raise _fk_error(exc) from exc

    row = await conn.fetchrow(f"{_APORTE_SELECT} WHERE a.id = $1;", aporte_id)
    return dict(row)


@router.delete("/aportes/{aporte_id}", status_code=status.HTTP_204_NO_CONTENT)
async def deletar_aporte(
    aporte_id: int,
    conn: asyncpg.Connection = Depends(get_db),
):
    deleted = await conn.fetchval(
        "DELETE FROM financeiro.aporte WHERE id = $1 RETURNING id;",
        aporte_id,
    )
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Aporte não encontrado.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ── Salários / Holerite ──────────────────────────────────────────────────────


@router.post("/salarios/simular", response_model=SalarioCalculoOut)
async def simular_salario(
    payload: SalarioSimulacaoIn,
    _: CurrentUser = Depends(get_current_user),
):
    return calcular_holerite(
        salario_bruto=payload.salario_bruto,
        dependentes=payload.dependentes,
        inss_manual=payload.inss_manual,
        irrf_manual=payload.irrf_manual,
        outros_descontos=payload.outros_descontos,
        pago_em_duas_vezes=payload.pago_em_duas_vezes,
        tipo_adiantamento=payload.tipo_adiantamento,
        valor_adiantamento=payload.valor_adiantamento,
    )


@router.get("/salarios", response_model=list[SalarioOut])
async def listar_salarios(
    pessoa_id: UUID | None = None,
    conn: asyncpg.Connection = Depends(get_db),
):
    if pessoa_id is not None:
        rows = await conn.fetch(
            f"{_SALARIO_SELECT} WHERE s.fk_id_pessoa = $1 ORDER BY s.data_inicio DESC, s.id DESC;",
            pessoa_id,
        )
    else:
        rows = await conn.fetch(f"{_SALARIO_SELECT} ORDER BY s.data_inicio DESC, s.id DESC;")
    return [_build_salario_out(r) for r in rows]


@router.post("/salarios", response_model=SalarioOut, status_code=status.HTTP_201_CREATED)
async def criar_salario(
    payload: SalarioCreate,
    current_user: CurrentUser = Depends(get_current_user),
    conn: asyncpg.Connection = Depends(get_db),
):
    pessoa_id = payload.fk_id_pessoa or current_user.id
    outros_json = json.dumps(
        [{"nome": d.nome.strip(), "valor": float(d.valor)} for d in payload.outros_descontos]
    )
    try:
        new_id = await conn.fetchval(
            """
            INSERT INTO financeiro.salario (
                nome, salario_bruto, dependentes, inss_manual, irrf_manual, outros_descontos,
                pago_em_duas_vezes, tipo_adiantamento, valor_adiantamento,
                regra_dia_1, dia_1, regra_dia_2, dia_2, data_inicio, data_fim, fk_id_pessoa
            )
            VALUES (
                $1, $2, $3, $4, $5, $6::jsonb,
                $7, $8::financeiro.tipo_adiantamento, $9,
                $10::financeiro.tipo_regra_dia, $11, $12::financeiro.tipo_regra_dia, $13,
                $14, $15, $16
            )
            RETURNING id;
            """,
            payload.nome.strip(),
            payload.salario_bruto,
            payload.dependentes,
            payload.inss_manual,
            payload.irrf_manual,
            outros_json,
            payload.pago_em_duas_vezes,
            payload.tipo_adiantamento.value,
            payload.valor_adiantamento,
            payload.regra_dia_1.value,
            payload.dia_1,
            payload.regra_dia_2.value,
            payload.dia_2,
            payload.data_inicio,
            payload.data_fim,
            pessoa_id,
        )
    except asyncpg.ForeignKeyViolationError as exc:
        raise _fk_error(exc) from exc

    row = await conn.fetchrow(f"{_SALARIO_SELECT} WHERE s.id = $1;", new_id)
    return _build_salario_out(row)


@router.patch("/salarios/{salario_id}", response_model=SalarioOut)
async def atualizar_salario(
    salario_id: int,
    payload: SalarioUpdate,
    conn: asyncpg.Connection = Depends(get_db),
):
    current = await conn.fetchrow(
        """
        SELECT id, nome, salario_bruto, dependentes, inss_manual, irrf_manual, outros_descontos,
               pago_em_duas_vezes, tipo_adiantamento::text AS tipo_adiantamento, valor_adiantamento,
               regra_dia_1::text AS regra_dia_1, dia_1, regra_dia_2::text AS regra_dia_2, dia_2,
               data_inicio, data_fim, fk_id_pessoa
        FROM financeiro.salario
        WHERE id = $1;
        """,
        salario_id,
    )
    if not current:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Salário não encontrado.")

    fields = payload.model_fields_set
    nome = payload.nome.strip() if "nome" in fields and payload.nome is not None else current["nome"]
    bruto = payload.salario_bruto if "salario_bruto" in fields and payload.salario_bruto is not None else current["salario_bruto"]
    deps = payload.dependentes if "dependentes" in fields and payload.dependentes is not None else current["dependentes"]
    inss_man = payload.inss_manual if "inss_manual" in fields else current["inss_manual"]
    irrf_man = payload.irrf_manual if "irrf_manual" in fields else current["irrf_manual"]
    outros_json = (
        json.dumps([{"nome": d.nome.strip(), "valor": float(d.valor)} for d in payload.outros_descontos])
        if "outros_descontos" in fields and payload.outros_descontos is not None
        else (current["outros_descontos"] if isinstance(current["outros_descontos"], str) else json.dumps(current["outros_descontos"]))
    )
    duas_vezes = payload.pago_em_duas_vezes if "pago_em_duas_vezes" in fields and payload.pago_em_duas_vezes is not None else current["pago_em_duas_vezes"]
    tipo_adiant = payload.tipo_adiantamento.value if "tipo_adiantamento" in fields and payload.tipo_adiantamento is not None else current["tipo_adiantamento"]
    val_adiant = payload.valor_adiantamento if "valor_adiantamento" in fields and payload.valor_adiantamento is not None else current["valor_adiantamento"]
    r1 = payload.regra_dia_1.value if "regra_dia_1" in fields and payload.regra_dia_1 is not None else current["regra_dia_1"]
    d1 = payload.dia_1 if "dia_1" in fields and payload.dia_1 is not None else current["dia_1"]
    r2 = payload.regra_dia_2.value if "regra_dia_2" in fields and payload.regra_dia_2 is not None else current["regra_dia_2"]
    d2 = payload.dia_2 if "dia_2" in fields and payload.dia_2 is not None else current["dia_2"]
    dt_ini = payload.data_inicio if "data_inicio" in fields and payload.data_inicio is not None else current["data_inicio"]
    dt_fim = payload.data_fim if "data_fim" in fields else current["data_fim"]
    pessoa_id = payload.fk_id_pessoa if "fk_id_pessoa" in fields and payload.fk_id_pessoa is not None else current["fk_id_pessoa"]

    if dt_fim is not None and dt_fim < dt_ini:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="data_fim não pode ser anterior a data_inicio.")

    try:
        await conn.execute(
            """
            UPDATE financeiro.salario
            SET nome = $1,
                salario_bruto = $2,
                dependentes = $3,
                inss_manual = $4,
                irrf_manual = $5,
                outros_descontos = $6::jsonb,
                pago_em_duas_vezes = $7,
                tipo_adiantamento = $8::financeiro.tipo_adiantamento,
                valor_adiantamento = $9,
                regra_dia_1 = $10::financeiro.tipo_regra_dia,
                dia_1 = $11,
                regra_dia_2 = $12::financeiro.tipo_regra_dia,
                dia_2 = $13,
                data_inicio = $14,
                data_fim = $15,
                fk_id_pessoa = $16,
                updated_at = now()
            WHERE id = $17;
            """,
            nome, bruto, deps, inss_man, irrf_man, outros_json,
            duas_vezes, tipo_adiant, val_adiant,
            r1, d1, r2, d2, dt_ini, dt_fim, pessoa_id, salario_id,
        )
    except asyncpg.ForeignKeyViolationError as exc:
        raise _fk_error(exc) from exc

    row = await conn.fetchrow(f"{_SALARIO_SELECT} WHERE s.id = $1;", salario_id)
    return _build_salario_out(row)


@router.delete("/salarios/{salario_id}", status_code=status.HTTP_204_NO_CONTENT)
async def deletar_salario(
    salario_id: int,
    conn: asyncpg.Connection = Depends(get_db),
):
    deleted = await conn.fetchval(
        "DELETE FROM financeiro.salario WHERE id = $1 RETURNING id;",
        salario_id,
    )
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Salário não encontrado.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ── Resumo Mensal ────────────────────────────────────────────────────────────


def _to_breakdown(totals: dict[str, Decimal]) -> list[BreakdownItem]:
    return [
        BreakdownItem(label=label, total_brl=total)
        for label, total in sorted(totals.items(), key=lambda item: (-item[1], item[0]))
    ]


@router.get("/resumo", response_model=ResumoMensalOut)
async def resumo_mensal(
    mes: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
    pessoa_id: UUID | None = None,
    conn: asyncpg.Connection = Depends(get_db),
):
    periodo, start, end = _month_bounds(mes)

    desp_conds = [_month_filter_sql("d", "data_despesa", 1, 2)]
    ent_conds = [_month_filter_sql("e", "data_entrada", 1, 2)]
    sal_conds = ["s.data_inicio < $2", "(s.data_fim IS NULL OR s.data_fim >= $1)"]
    ap_conds = [
        "COALESCE(data_realizacao, data_prevista) >= $1",
        "COALESCE(data_realizacao, data_prevista) < $2",
    ]
    params: list[object] = [start, end]

    if pessoa_id is not None:
        params.append(pessoa_id)
        p_idx = len(params)
        desp_conds.append(f"d.fk_id_pessoa = ${p_idx}")
        ent_conds.append(f"e.fk_id_pessoa = ${p_idx}")
        sal_conds.append(f"s.fk_id_pessoa = ${p_idx}")
        ap_conds.append(f"fk_id_pessoa = ${p_idx}")

    despesa_rows = await conn.fetch(
        f"{_DESPESA_SELECT} WHERE {' AND '.join(desp_conds)};",
        *params,
    )
    despesas_mes = _expand_rows_for_month(despesa_rows, "data_despesa", start, end)

    entrada_rows = await conn.fetch(
        f"{_ENTRADA_SELECT} WHERE {' AND '.join(ent_conds)};",
        *params,
    )
    entradas_mes = _expand_rows_for_month(entrada_rows, "data_entrada", start, end)

    sal_rows = await conn.fetch(
        f"{_SALARIO_SELECT} WHERE {' AND '.join(sal_conds)};",
        *params,
    )
    sal_entradas, total_salario_bruto, total_descontos_folha = _expand_salarios_for_month(
        sal_rows, start, end
    )

    aporte_totals = await conn.fetchrow(
        f"""
        SELECT
            COALESCE(SUM(CASE WHEN status = 'guardado' THEN valor ELSE 0 END), 0)::decimal(10,2) AS guardado,
            COALESCE(SUM(CASE WHEN status = 'planejado' THEN valor ELSE 0 END), 0)::decimal(10,2) AS planejado
        FROM financeiro.aporte
        WHERE {' AND '.join(ap_conds)};
        """,
        *params,
    )

    total_despesas = Decimal("0.00")
    cat_totals: dict[str, Decimal] = defaultdict(lambda: Decimal("0.00"))
    pessoa_totals: dict[str, Decimal] = defaultdict(lambda: Decimal("0.00"))
    cartao_totals: dict[str, Decimal] = defaultdict(lambda: Decimal("0.00"))

    for d in despesas_mes:
        val = d["valor_brl"]
        total_despesas += val
        cat_totals[d["categoria_nome"] or "Sem categoria"] += val
        pessoa_totals[d["pessoa_apelido"]] += val
        cartao_totals[d["cartao_nome"] or "Sem cartão"] += val

    total_entradas = sum((e["valor"] for e in entradas_mes), Decimal("0.00")) + sum(
        (e["valor"] for e in sal_entradas), Decimal("0.00")
    )

    return ResumoMensalOut(
        periodo=periodo,
        total_despesas_brl=total_despesas,
        total_entradas_brl=total_entradas,
        total_salario_bruto_brl=total_salario_bruto,
        total_descontos_folha_brl=total_descontos_folha,
        saldo_brl=total_entradas - total_despesas,
        total_guardado_brl=aporte_totals["guardado"],
        total_planejado_brl=aporte_totals["planejado"],
        por_categoria=_to_breakdown(cat_totals),
        por_pessoa=_to_breakdown(pessoa_totals),
        por_cartao=_to_breakdown(cartao_totals),
    )
