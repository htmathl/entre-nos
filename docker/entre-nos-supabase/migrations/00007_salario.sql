-- +goose Up
create type financeiro.tipo_regra_dia as enum ('dia_fixo', 'ultimo_dia', 'dia_util');
create type financeiro.tipo_adiantamento as enum ('percentual_bruto', 'valor_fixo');

create table financeiro.salario (
    id                 serial primary key,
    nome               text not null,
    salario_bruto      decimal(10,2) not null,
    dependentes        int not null default 0,
    inss_manual        decimal(10,2),
    irrf_manual        decimal(10,2),
    outros_descontos   jsonb not null default '[]'::jsonb,
    pago_em_duas_vezes boolean not null default true,
    tipo_adiantamento  financeiro.tipo_adiantamento not null default 'percentual_bruto',
    valor_adiantamento decimal(10,2) not null default 40.00,
    regra_dia_1        financeiro.tipo_regra_dia not null default 'dia_fixo',
    dia_1              int not null default 15,
    regra_dia_2        financeiro.tipo_regra_dia not null default 'dia_util',
    dia_2              int not null default 5,
    data_inicio        date not null,
    data_fim           date,
    fk_id_pessoa       uuid not null references nucleo.pessoa(id),
    created_at         timestamptz not null default now(),
    updated_at         timestamptz not null default now()
);

alter table financeiro.salario enable row level security;

create policy "membro da casa" on financeiro.salario
    for all using (auth.uid() in (select id from nucleo.pessoa));

grant select, insert, update, delete on financeiro.salario to authenticated;
grant usage, select on sequence financeiro.salario_id_seq to authenticated;

alter publication supabase_realtime add table financeiro.salario;

-- +goose Down
alter publication supabase_realtime drop table financeiro.salario;

revoke all on financeiro.salario from authenticated;
revoke all on sequence financeiro.salario_id_seq from authenticated;
drop policy "membro da casa" on financeiro.salario;
alter table financeiro.salario disable row level security;

drop table financeiro.salario;
drop type financeiro.tipo_adiantamento;
drop type financeiro.tipo_regra_dia;
