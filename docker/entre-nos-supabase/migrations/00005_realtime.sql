-- +goose Up
-- Adiciona as tabelas do módulo financeiro na publicação do Supabase Realtime
alter publication supabase_realtime add table
    financeiro.categoria,
    financeiro.cartao,
    financeiro.compra_parcelada,
    financeiro.despesa,
    financeiro.entrada,
    financeiro.reserva,
    financeiro.aporte;

-- +goose Down
alter publication supabase_realtime drop table
    financeiro.aporte,
    financeiro.reserva,
    financeiro.entrada,
    financeiro.despesa,
    financeiro.compra_parcelada,
    financeiro.cartao,
    financeiro.categoria;
