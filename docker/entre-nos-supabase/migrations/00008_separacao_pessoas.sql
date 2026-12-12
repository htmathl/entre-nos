-- +goose Up
alter table financeiro.cartao
    add column fk_id_pessoa uuid references nucleo.pessoa(id);

alter table financeiro.reserva
    add column compartilhada boolean not null default false;

-- +goose Down
alter table financeiro.reserva
    drop column compartilhada;

alter table financeiro.cartao
    drop column fk_id_pessoa;
