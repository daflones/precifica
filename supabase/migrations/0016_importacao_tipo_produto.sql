-- Permite que a importação de ficha crie o produto já como 'drink'/'bebida'
-- (botão "Importar ficha" na aba Drinks). Aplicado pós-confirmação pelo app.
alter table precifica.importacoes
  add column tipo_produto text check (tipo_produto is null or tipo_produto in ('prato','bebida','drink'));
