import calendar
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP

from app.schemas.financeiro import (
    DescontoSalarioItem,
    SalarioCalculoOut,
    TipoAdiantamento,
    TipoRegraDia,
)

# Tabela INSS CLT 2026 (progressiva por faixa, teto R$ 8.475,55)
_INSS_FAIXAS_2026: tuple[tuple[Decimal, Decimal], ...] = (
    (Decimal("1621.00"), Decimal("0.075")),
    (Decimal("2902.84"), Decimal("0.09")),
    (Decimal("4354.27"), Decimal("0.12")),
    (Decimal("8475.55"), Decimal("0.14")),
)

# Tabela IRRF CLT 2026 (Lei nº 15.270/2025)
_IRRF_DEDUCAO_SIMPLIFICADA = Decimal("607.20")
_IRRF_DEDUCAO_DEPENDENTE = Decimal("189.59")
_IRRF_ISENCAO_BRUTO = Decimal("5000.00")
_IRRF_REDUTOR_LIMITE = Decimal("7350.00")
_IRRF_REDUTOR_BASE = Decimal("978.62")
_IRRF_REDUTOR_FATOR = Decimal("0.133145")

_IRRF_FAIXAS_2026: tuple[tuple[Decimal | None, Decimal, Decimal], ...] = (
    (Decimal("2428.80"), Decimal("0.00"), Decimal("0.00")),
    (Decimal("2826.65"), Decimal("0.075"), Decimal("182.16")),
    (Decimal("3751.05"), Decimal("0.15"), Decimal("394.16")),
    (Decimal("4664.68"), Decimal("0.225"), Decimal("675.49")),
    (None, Decimal("0.275"), Decimal("908.73")),
)


def _money(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def calcular_inss_clt_2026(salario_bruto: Decimal) -> Decimal:
    if salario_bruto <= 0:
        return Decimal("0.00")

    total = Decimal("0.00")
    anterior = Decimal("0.00")
    for limite, aliquota in _INSS_FAIXAS_2026:
        if salario_bruto <= anterior:
            break
        parcela = min(salario_bruto, limite) - anterior
        if parcela > 0:
            total += parcela * aliquota
        anterior = limite

    return _money(total)


def calcular_irrf_clt_2026(
    salario_bruto: Decimal,
    inss: Decimal,
    dependentes: int = 0,
) -> Decimal:
    if salario_bruto <= _IRRF_ISENCAO_BRUTO:
        return Decimal("0.00")

    deducao_legal = inss + (_IRRF_DEDUCAO_DEPENDENTE * dependentes)
    deducao_efetiva = max(deducao_legal, _IRRF_DEDUCAO_SIMPLIFICADA)
    base = max(Decimal("0.00"), salario_bruto - deducao_efetiva)

    imposto = Decimal("0.00")
    for limite, aliquota, parcela_deduzir in _IRRF_FAIXAS_2026:
        if limite is None or base <= limite:
            imposto = max(Decimal("0.00"), (base * aliquota) - parcela_deduzir)
            break

    if salario_bruto <= _IRRF_REDUTOR_LIMITE:
        redutor = max(
            Decimal("0.00"),
            _IRRF_REDUTOR_BASE - (_IRRF_REDUTOR_FATOR * salario_bruto),
        )
        imposto = max(Decimal("0.00"), imposto - redutor)

    return _money(imposto)


def calcular_holerite(
    *,
    salario_bruto: Decimal,
    dependentes: int,
    inss_manual: Decimal | None,
    irrf_manual: Decimal | None,
    outros_descontos: list[DescontoSalarioItem],
    pago_em_duas_vezes: bool,
    tipo_adiantamento: TipoAdiantamento,
    valor_adiantamento: Decimal,
) -> SalarioCalculoOut:
    bruto = _money(salario_bruto)
    inss_calc = calcular_inss_clt_2026(bruto)
    inss_efetivo = _money(inss_manual) if inss_manual is not None else inss_calc

    irrf_calc = calcular_irrf_clt_2026(bruto, inss_efetivo, dependentes)
    irrf_efetivo = _money(irrf_manual) if irrf_manual is not None else irrf_calc

    total_outros = _money(sum((item.valor for item in outros_descontos), Decimal("0.00")))
    total_descontos = _money(inss_efetivo + irrf_efetivo + total_outros)
    liquido = max(Decimal("0.00"), _money(bruto - total_descontos))

    if pago_em_duas_vezes:
        if tipo_adiantamento == TipoAdiantamento.percentual_bruto:
            adiantamento_bruto = _money((bruto * valor_adiantamento) / Decimal("100"))
        else:
            adiantamento_bruto = _money(valor_adiantamento)
        parcela_1 = min(adiantamento_bruto, liquido)
        parcela_2 = _money(liquido - parcela_1)
    else:
        parcela_1 = Decimal("0.00")
        parcela_2 = liquido

    return SalarioCalculoOut(
        salario_bruto=bruto,
        inss_calculado=inss_calc,
        irrf_calculado=irrf_calc,
        inss_efetivo=inss_efetivo,
        irrf_efetivo=irrf_efetivo,
        total_outros_descontos=total_outros,
        total_descontos=total_descontos,
        salario_liquido=liquido,
        valor_adiantamento_brl=parcela_1,
        valor_fechamento_brl=parcela_2,
    )


def _antecipar_fim_de_semana(dt: date) -> date:
    """Antecipa pagamentos de sábado ou domingo para sexta-feira (sem cruzar para o mês anterior)."""
    if dt.weekday() == 5:
        antecipado = dt - timedelta(days=1)
        return antecipado if antecipado.month == dt.month else dt + timedelta(days=2)
    if dt.weekday() == 6:
        antecipado = dt - timedelta(days=2)
        return antecipado if antecipado.month == dt.month else dt + timedelta(days=1)
    return dt


def resolver_data_pagamento(
    year: int,
    month: int,
    regra: TipoRegraDia,
    dia: int,
) -> date:
    ultimo_dia = calendar.monthrange(year, month)[1]
    if regra == TipoRegraDia.ultimo_dia:
        return _antecipar_fim_de_semana(date(year, month, ultimo_dia))

    if regra == TipoRegraDia.dia_util:
        # CLT considera sábado como dia útil (segunda a sábado)
        dias_uteis = [
            date(year, month, d)
            for d in range(1, ultimo_dia + 1)
            if date(year, month, d).weekday() < 6
        ]
        idx = min(max(1, dia), len(dias_uteis)) - 1
        return _antecipar_fim_de_semana(dias_uteis[idx])

    return _antecipar_fim_de_semana(date(year, month, min(max(1, dia), ultimo_dia)))
