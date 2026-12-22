-- 0012: views de uso — onde cada insumo e cada pré-preparo é consumido.
-- Apoio à decisão de compra (mais/menos usados) e rastreabilidade de vínculos.
-- Conta apenas vínculos em produtos/pré-preparos ativos.
create or replace view precifica.vw_insumo_uso with (security_invoker = true) as
select i.id as insumo_id, i.restaurante_id,
       coalesce(fp.qtd, 0) as n_produtos,
       coalesce(pp.qtd, 0) as n_preparos,
       coalesce(fp.qtd, 0) + coalesce(pp.qtd, 0) + coalesce(oc.qtd, 0) as total_usos,
       fp.produtos, pp.preparos,
       coalesce(oc.qtd, 0) as n_outros, oc.outros
from precifica.insumos i
left join (
  select fi.insumo_id, count(distinct fi.produto_id) as qtd,
         string_agg(distinct pr.nome, ', ' order by pr.nome) as produtos
  from precifica.ficha_itens fi
  join precifica.produtos pr on pr.id = fi.produto_id and pr.ativo
  group by fi.insumo_id
) fp on fp.insumo_id = i.id
left join (
  select pi.insumo_id, count(distinct pi.pre_preparo_id) as qtd,
         string_agg(distinct p2.nome, ', ' order by p2.nome) as preparos
  from precifica.pre_preparo_itens pi
  join precifica.pre_preparos p2 on p2.id = pi.pre_preparo_id and p2.ativo
  group by pi.insumo_id
) pp on pp.insumo_id = i.id
left join (
  select o.insumo_id, count(distinct o.produto_id) as qtd,
         string_agg(distinct pr.nome, ', ' order by pr.nome) as outros
  from precifica.produto_outros_custos o
  join precifica.produtos pr on pr.id = o.produto_id and pr.ativo
  where o.ativo and o.insumo_id is not null
  group by o.insumo_id
) oc on oc.insumo_id = i.id;

create or replace view precifica.vw_preparo_uso with (security_invoker = true) as
select p.id as pre_preparo_id, p.restaurante_id,
       coalesce(fp.qtd, 0) as n_produtos,
       coalesce(pp.qtd, 0) as n_preparos_pais,
       coalesce(fp.qtd, 0) + coalesce(pp.qtd, 0) as total_usos,
       fp.produtos, pp.preparos_pais
from precifica.pre_preparos p
left join (
  select fi.pre_preparo_id, count(distinct fi.produto_id) as qtd,
         string_agg(distinct pr.nome, ', ' order by pr.nome) as produtos
  from precifica.ficha_itens fi
  join precifica.produtos pr on pr.id = fi.produto_id and pr.ativo
  group by fi.pre_preparo_id
) fp on fp.pre_preparo_id = p.id
left join (
  select pi.sub_pre_preparo_id, count(distinct pi.pre_preparo_id) as qtd,
         string_agg(distinct p2.nome, ', ' order by p2.nome) as preparos_pais
  from precifica.pre_preparo_itens pi
  join precifica.pre_preparos p2 on p2.id = pi.pre_preparo_id and p2.ativo
  group by pi.sub_pre_preparo_id
) pp on pp.sub_pre_preparo_id = p.id;
