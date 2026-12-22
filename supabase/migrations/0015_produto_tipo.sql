-- Tipo do produto: 'prato' e 'drink' usam ficha técnica; 'bebida' é venda direta (ficha opcional).
-- Produtos existentes viram 'prato' pelo default.
alter table precifica.produtos
  add column tipo text not null default 'prato',
  add constraint produtos_tipo_check check (tipo in ('prato','bebida','drink'));

-- Mesma definição da view + p.tipo no final
create or replace view precifica.vw_produtos_precificacao with (security_invoker = true) as
select p.id as produto_id, p.restaurante_id, p.categoria_id, p.nome, p.rendimento_porcoes,
       p.preco_praticado, p.ativo,
       coalesce(m.qtd_itens, 0) as qtd_itens,
       coalesce(m.c_direto, 0) * nullif(p.rendimento_porcoes, 0) as custo_total,
       m.c_direto as custo_porcao,
       m.v * 100 as dv_pct,
       coalesce(x.df_pct, 0) as df_pct,
       m.m * 100 as lucro_pct,
       (m.v + m.t + m.m) * 100 as soma_pct,
       m.p_sugerido as preco_sugerido,
       case when m.c_direto > 0 then m.p_sugerido / m.c_direto end as markup,
       case when coalesce(p.preco_praticado, 0) > 0 and m.c_direto > 0
            then m.c_direto / p.preco_praticado * 100 end as cmv_pct,
       m.mc as margem_contribuicao,
       m.lucro_estimado as lucro_liquido_unit,
       case when coalesce(p.preco_praticado, 0) > 0 then m.mc / p.preco_praticado * 100 end as margem_contribuicao_pct,
       case when coalesce(p.preco_praticado, 0) > 0 then m.lucro_estimado / p.preco_praticado * 100 end as lucro_liquido_pct,
       case when coalesce(p.preco_praticado, 0) > 0 and m.p_sugerido is not null
            then greatest(0, (1 - m.p_sugerido / p.preco_praticado) * 100) end as desconto_max_seguro_pct,
       case
         when coalesce(m.qtd_itens, 0) = 0 then 'sem_ficha'
         when m.itens_sem_custo > 0 then 'dados_incompletos'
         when coalesce(p.preco_praticado, 0) <= 0 then 'sem_preco'
         when m.meta_inviavel or m.config_invalida then 'inviavel'
         when m.p_min is not null and p.preco_praticado < m.p_min then 'abaixo_minimo'
         when m.p_meta is not null and p.preco_praticado < m.p_meta then 'abaixo_meta'
         else 'ok'
       end as status,
       m.p_meta as preco_meta, m.p_min as preco_minimo, m.p_eq as preco_equilibrio, m.p_cmv,
       m.b as custo_base, m.f_unitaria, m.u_unidade, m.k_unidade,
       m.rateio_fonte, m.itens_sem_custo,
       case when coalesce(p.preco_praticado, 0) > 0 and m.p_min is not null
            then greatest(0, (1 - m.p_min / p.preco_praticado) * 100) end as desconto_min_pct,
       m.custo_total_no_preco as custo_final,
       p.tipo
from precifica.produtos p
left join precifica.vw_produto_motor_calc m on m.produto_id = p.id and m.canal_id is null
left join precifica.vw_restaurante_indices x on x.restaurante_id = p.restaurante_id;
