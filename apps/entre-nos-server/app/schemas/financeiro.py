from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from uuid import UUID

from pydantic import BaseModel, Field, model_validator


class Moeda(str, Enum):
    BRL = "BRL"
    USD = "USD"
    EUR = "EUR"


class Recorrencia(str, Enum):
    semanal = "semanal"
    mensal = "mensal"
    anual = "anual"
    unica = "unica"


class FonteRenda(str, Enum):
    salario = "salario"
    pix_devolucao = "pix_devolucao"
    receita_extraordinaria = "receita_extraordinaria"


class Banco(str, Enum):
    itau = "itau"
    inter = "inter"
    caixa = "caixa"
    mercado_pago = "mercado_pago"


class Bandeira(str, Enum):
    visa = "visa"
    mastercard = "mastercard"
    elo = "elo"


class OrigemDespesa(str, Enum):
    manual = "manual"
    fatura = "fatura"


class StatusAporte(str, Enum):
    planejado = "planejado"
    guardado = "guardado"
    nao_guardado = "nao_guardado"


class TipoRegraDia(str, Enum):
    dia_fixo = "dia_fixo"
    ultimo_dia = "ultimo_dia"
    dia_util = "dia_util"


class TipoAdiantamento(str, Enum):
    percentual_bruto = "percentual_bruto"
    valor_fixo = "valor_fixo"


class PessoaOut(BaseModel):
    id: UUID
    nome_pessoa: str
    apelido: str


class CategoriaCreate(BaseModel):
    nome_categoria: str = Field(min_length=1, max_length=80)


class CategoriaUpdate(BaseModel):
    nome_categoria: str = Field(min_length=1, max_length=80)


class CategoriaOut(BaseModel):
    id: int
    nome_categoria: str


class CartaoCreate(BaseModel):
    nome_cartao: str = Field(min_length=1, max_length=80)
    banco: Banco
    bandeira: Bandeira | None = None
    fk_id_pessoa: UUID | None = None


class CartaoUpdate(BaseModel):
    nome_cartao: str | None = Field(default=None, min_length=1, max_length=80)
    banco: Banco | None = None
    bandeira: Bandeira | None = None
    fk_id_pessoa: UUID | None = None


class CartaoOut(BaseModel):
    id: int
    nome_cartao: str
    banco: Banco
    bandeira: Bandeira | None = None
    fk_id_pessoa: UUID | None = None
    pessoa_apelido: str | None = None


class DespesaCreate(BaseModel):
    nome_despesa: str = Field(min_length=1, max_length=160)
    data_despesa: date
    valor_original: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    moeda: Moeda = Moeda.BRL
    taxa_cambio_manual: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=6)
    recorrencia: Recorrencia = Recorrencia.unica
    data_fim: date | None = None
    total_parcelas: int = Field(default=1, ge=1, le=60)
    valor_e_total: bool = False
    fk_id_categoria: int | None = None
    fk_id_cartao: int | None = None
    fk_id_pessoa: UUID | None = None

    @model_validator(mode="after")
    def validate_recorrencia_e_parcelas(self):
        if self.total_parcelas > 1 and self.recorrencia != Recorrencia.unica:
            raise ValueError("Despesa recorrente não pode ser parcelada ao mesmo tempo.")
        if self.data_fim is not None and self.data_fim < self.data_despesa:
            raise ValueError("data_fim não pode ser anterior a data_despesa.")
        return self


class DespesaUpdate(BaseModel):
    nome_despesa: str | None = Field(default=None, min_length=1, max_length=160)
    data_despesa: date | None = None
    valor_original: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    moeda: Moeda | None = None
    taxa_cambio_manual: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=6)
    recorrencia: Recorrencia | None = None
    data_fim: date | None = None
    fk_id_categoria: int | None = None
    fk_id_cartao: int | None = None
    fk_id_pessoa: UUID | None = None


class DespesaOut(BaseModel):
    id: int
    nome_despesa: str
    data_despesa: date
    data_inicio: date | None = None
    data_fim: date | None = None
    recorrencia: Recorrencia = Recorrencia.unica
    eh_projecao: bool = False
    valor_original: Decimal
    moeda: Moeda
    valor_brl: Decimal
    taxa_cambio: Decimal | None = None
    n_parcela: int
    total_parcelas: int = 1
    origem: OrigemDespesa
    fk_id_importacao: int | None = None
    fk_id_compra_parcelada: int | None = None
    fk_id_categoria: int | None = None
    categoria_nome: str | None = None
    fk_id_cartao: int | None = None
    cartao_nome: str | None = None
    fk_id_pessoa: UUID
    pessoa_apelido: str
    created_at: datetime
    updated_at: datetime


class EntradaCreate(BaseModel):
    nome_entrada: str = Field(min_length=1, max_length=160)
    data_entrada: date
    valor: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    recorrencia: Recorrencia = Recorrencia.unica
    data_fim: date | None = None
    fonte_renda: FonteRenda
    fk_id_pessoa: UUID | None = None

    @model_validator(mode="after")
    def validate_datas(self):
        if self.data_fim is not None and self.data_fim < self.data_entrada:
            raise ValueError("data_fim não pode ser anterior a data_entrada.")
        return self


class EntradaUpdate(BaseModel):
    nome_entrada: str | None = Field(default=None, min_length=1, max_length=160)
    data_entrada: date | None = None
    valor: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    recorrencia: Recorrencia | None = None
    data_fim: date | None = None
    fonte_renda: FonteRenda | None = None
    fk_id_pessoa: UUID | None = None


class EntradaOut(BaseModel):
    id: int
    nome_entrada: str
    data_entrada: date
    data_inicio: date | None = None
    data_fim: date | None = None
    eh_projecao: bool = False
    origem_salario_id: int | None = None
    valor: Decimal
    recorrencia: Recorrencia
    fonte_renda: FonteRenda
    fk_id_pessoa: UUID
    pessoa_apelido: str
    created_at: datetime
    updated_at: datetime


class DescontoSalarioItem(BaseModel):
    nome: str = Field(min_length=1, max_length=60)
    valor: Decimal = Field(ge=0, max_digits=10, decimal_places=2)


class SalarioSimulacaoIn(BaseModel):
    salario_bruto: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    dependentes: int = Field(default=0, ge=0, le=20)
    inss_manual: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=2)
    irrf_manual: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=2)
    outros_descontos: list[DescontoSalarioItem] = Field(default_factory=list)
    pago_em_duas_vezes: bool = True
    tipo_adiantamento: TipoAdiantamento = TipoAdiantamento.percentual_bruto
    valor_adiantamento: Decimal = Field(default=Decimal("40.00"), ge=0, max_digits=10, decimal_places=2)


class SalarioCalculoOut(BaseModel):
    salario_bruto: Decimal
    inss_calculado: Decimal
    irrf_calculado: Decimal
    inss_efetivo: Decimal
    irrf_efetivo: Decimal
    total_outros_descontos: Decimal
    total_descontos: Decimal
    salario_liquido: Decimal
    valor_adiantamento_brl: Decimal
    valor_fechamento_brl: Decimal


class SalarioCreate(SalarioSimulacaoIn):
    nome: str = Field(min_length=1, max_length=120)
    regra_dia_1: TipoRegraDia = TipoRegraDia.dia_fixo
    dia_1: int = Field(default=15, ge=1, le=31)
    regra_dia_2: TipoRegraDia = TipoRegraDia.dia_util
    dia_2: int = Field(default=5, ge=1, le=31)
    data_inicio: date
    data_fim: date | None = None
    fk_id_pessoa: UUID | None = None

    @model_validator(mode="after")
    def validate_datas(self):
        if self.data_fim is not None and self.data_fim < self.data_inicio:
            raise ValueError("data_fim não pode ser anterior a data_inicio.")
        if (
            self.pago_em_duas_vezes
            and self.tipo_adiantamento == TipoAdiantamento.percentual_bruto
            and self.valor_adiantamento > Decimal("100.00")
        ):
            raise ValueError("Percentual de adiantamento não pode ultrapassar 100%.")
        return self


class SalarioUpdate(BaseModel):
    nome: str | None = Field(default=None, min_length=1, max_length=120)
    salario_bruto: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    dependentes: int | None = Field(default=None, ge=0, le=20)
    inss_manual: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=2)
    irrf_manual: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=2)
    outros_descontos: list[DescontoSalarioItem] | None = None
    pago_em_duas_vezes: bool | None = None
    tipo_adiantamento: TipoAdiantamento | None = None
    valor_adiantamento: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=2)
    regra_dia_1: TipoRegraDia | None = None
    dia_1: int | None = Field(default=None, ge=1, le=31)
    regra_dia_2: TipoRegraDia | None = None
    dia_2: int | None = Field(default=None, ge=1, le=31)
    data_inicio: date | None = None
    data_fim: date | None = None
    fk_id_pessoa: UUID | None = None


class SalarioOut(BaseModel):
    id: int
    nome: str
    salario_bruto: Decimal
    dependentes: int
    inss_manual: Decimal | None = None
    irrf_manual: Decimal | None = None
    outros_descontos: list[DescontoSalarioItem]
    pago_em_duas_vezes: bool
    tipo_adiantamento: TipoAdiantamento
    valor_adiantamento: Decimal
    regra_dia_1: TipoRegraDia
    dia_1: int
    regra_dia_2: TipoRegraDia
    dia_2: int
    data_inicio: date
    data_fim: date | None = None
    fk_id_pessoa: UUID
    pessoa_apelido: str
    calculo: SalarioCalculoOut
    created_at: datetime
    updated_at: datetime


class ReservaCreate(BaseModel):
    nome: str = Field(min_length=1, max_length=120)
    banco: Banco
    meta: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    compartilhada: bool = False
    fk_id_pessoa: UUID | None = None


class ReservaUpdate(BaseModel):
    nome: str | None = Field(default=None, min_length=1, max_length=120)
    banco: Banco | None = None
    meta: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    compartilhada: bool | None = None
    fk_id_pessoa: UUID | None = None


class ReservaOut(BaseModel):
    id: int
    nome: str
    banco: Banco
    meta: Decimal | None = None
    compartilhada: bool = False
    fk_id_pessoa: UUID
    pessoa_apelido: str
    total_guardado: Decimal
    total_planejado: Decimal
    created_at: datetime


class AporteCreate(BaseModel):
    fk_id_reserva: int
    valor: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    data_prevista: date
    recorrencia: Recorrencia = Recorrencia.unica
    status: StatusAporte = StatusAporte.planejado
    data_realizacao: date | None = None
    fk_id_pessoa: UUID | None = None


class AporteUpdate(BaseModel):
    fk_id_reserva: int | None = None
    valor: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    data_prevista: date | None = None
    recorrencia: Recorrencia | None = None
    status: StatusAporte | None = None
    data_realizacao: date | None = None
    fk_id_pessoa: UUID | None = None


class AporteOut(BaseModel):
    id: int
    fk_id_reserva: int
    reserva_nome: str
    valor: Decimal
    data_prevista: date
    recorrencia: Recorrencia
    status: StatusAporte
    data_realizacao: date | None = None
    fk_id_pessoa: UUID
    pessoa_apelido: str
    created_at: datetime
    updated_at: datetime


class BreakdownItem(BaseModel):
    label: str
    total_brl: Decimal


class ResumoMensalOut(BaseModel):
    periodo: str
    total_despesas_brl: Decimal
    total_entradas_brl: Decimal
    total_salario_bruto_brl: Decimal = Decimal("0.00")
    total_descontos_folha_brl: Decimal = Decimal("0.00")
    saldo_brl: Decimal
    total_guardado_brl: Decimal
    total_planejado_brl: Decimal
    por_categoria: list[BreakdownItem]
    por_pessoa: list[BreakdownItem]
    por_cartao: list[BreakdownItem]


class CotacaoOut(BaseModel):
    moeda: Moeda
    taxa_brl: Decimal
    fonte: str
    atualizado_em: datetime | None = None
