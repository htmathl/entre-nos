import asyncio
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
import json
import urllib.error
import urllib.request

from fastapi import HTTPException, status

from app.schemas.financeiro import CotacaoOut, Moeda

AWESOMEAPI_URL = "https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL"
CACHE_TTL = timedelta(hours=6)


@dataclass
class _CachedRate:
    taxa: Decimal
    fetched_at: datetime


_rate_cache: dict[Moeda, _CachedRate] = {}
_cache_lock = asyncio.Lock()


def _fetch_awesomeapi_sync() -> dict[Moeda, Decimal]:
    req = urllib.request.Request(
        AWESOMEAPI_URL,
        headers={"User-Agent": "entre-nos-server/0.1"},
        method="GET",
    )
    with urllib.request.urlopen(req, timeout=5) as resp:
        data = json.loads(resp.read().decode("utf-8"))

    parsed: dict[Moeda, Decimal] = {}
    key_map = {
        Moeda.USD: "USDBRL",
        Moeda.EUR: "EURBRL",
    }
    for moeda, json_key in key_map.items():
        entry = data.get(json_key)
        if entry and entry.get("bid"):
            parsed[moeda] = Decimal(str(entry["bid"])).quantize(
                Decimal("0.000001"), rounding=ROUND_HALF_UP
            )
    return parsed


async def obter_cotacao(moeda: Moeda) -> CotacaoOut:
    """Obtém a taxa de conversão para BRL via AwesomeAPI com cache em memória e fallback."""
    if moeda == Moeda.BRL:
        return CotacaoOut(
            moeda=Moeda.BRL,
            taxa_brl=Decimal("1.000000"),
            fonte="paridade",
            atualizado_em=datetime.now(timezone.utc),
        )

    now = datetime.now(timezone.utc)
    cached = _rate_cache.get(moeda)
    if cached and (now - cached.fetched_at) < CACHE_TTL:
        return CotacaoOut(
            moeda=moeda,
            taxa_brl=cached.taxa,
            fonte="cache",
            atualizado_em=cached.fetched_at,
        )

    async with _cache_lock:
        cached = _rate_cache.get(moeda)
        now = datetime.now(timezone.utc)
        if cached and (now - cached.fetched_at) < CACHE_TTL:
            return CotacaoOut(
                moeda=moeda,
                taxa_brl=cached.taxa,
                fonte="cache",
                atualizado_em=cached.fetched_at,
            )

        try:
            rates = await asyncio.to_thread(_fetch_awesomeapi_sync)
            for m, taxa in rates.items():
                _rate_cache[m] = _CachedRate(taxa=taxa, fetched_at=now)
            if moeda in _rate_cache:
                return CotacaoOut(
                    moeda=moeda,
                    taxa_brl=_rate_cache[moeda].taxa,
                    fonte="awesomeapi",
                    atualizado_em=now,
                )
        except (urllib.error.URLError, TimeoutError, ValueError, KeyError):
            if cached:
                return CotacaoOut(
                    moeda=moeda,
                    taxa_brl=cached.taxa,
                    fonte="cache_fallback",
                    atualizado_em=cached.fetched_at,
                )

    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail=f"Não foi possível obter a cotação de {moeda.value}→BRL na AwesomeAPI. Informe taxa_cambio_manual ou tente novamente.",
    )


async def converter_para_brl(
    valor_original: Decimal,
    moeda: Moeda,
    taxa_manual: Decimal | None = None,
) -> tuple[Decimal, Decimal | None]:
    """Converte valor_original para BRL, retornando (valor_brl, taxa_cambio)."""
    if moeda == Moeda.BRL:
        return valor_original.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP), None

    if taxa_manual is not None:
        taxa = taxa_manual.quantize(Decimal("0.000001"), rounding=ROUND_HALF_UP)
    else:
        cotacao = await obter_cotacao(moeda)
        taxa = cotacao.taxa_brl

    valor_brl = (valor_original * taxa).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return valor_brl, taxa
