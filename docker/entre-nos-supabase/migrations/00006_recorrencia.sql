-- +goose Up
alter table financeiro.despesa
    add column recorrencia financeiro.recorrencia not null default 'unica',
    add column data_fim date;

alter table financeiro.entrada
    add column data_fim date;

-- +goose Down
alter table financeiro.entrada
    drop column data_fim;

alter table financeiro.despesa
    drop column data_fim,
    drop column recorrencia;
