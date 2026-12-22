-- 0013_unidade_uso_kg_l.sql
-- Permite kg e l como unidade_uso de insumos (antes so 'g','ml','un').
-- converter_quantidade ja sabe converter kg<->g e l<->ml.

alter table precifica.insumos drop constraint if exists insumos_unidade_uso_check;
alter table precifica.insumos
  add constraint insumos_unidade_uso_check check (unidade_uso in ('kg','g','l','ml','un'));
