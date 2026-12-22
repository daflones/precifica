-- ============================================================================
-- 0008 — Preço sugerido termina em ,90 (arredonda PARA CIMA, nunca abaixo
-- do necessário para a meta) + custo_final (DV+DF) na lista de produtos.
-- Aditiva. p_meta/p_min/p_eq continuam exatos em centavos.
-- ============================================================================

-- Arredonda para cima ao próximo valor terminado em ,90 (32,44→32,90; 33,95→34,90)
create or replace function precifica.arred_preco_90(p numeric)
returns numeric language sql immutable as $$
  select case when p is null then null else ceil(p - 0.9) + 0.9 end
$$;

-- p_sugerido passa a terminar em ,90; demais colunas inalteradas (mesma ordem)
create or replace view precifica.vw_produto_motor_calc with (security_invoker = true) as
select m.produto_id, m.canal_id, m.restaurante_id, m.nome, m.rendimento_porcoes, m.preco_base,
       m.ativo, m.categoria_id, m.canal_nome, m.c_direto, m.qtd_itens, m.itens_sem_custo,
       m.u_unidade, m.k_unidade, m.v, m.t, m.f_unitaria, m.rateio_fonte,
       m.m, m.mmin, m.g, m.preco_praticado, m.preco_canal_definido,
       m.b, m.taxa_pct_total, m.p_meta, m.p_min, m.p_eq, m.p_cmv, m.config_invalida, m.meta_inviavel,
       case when m.meta_inviavel or m.config_invalida then null
            when m.p_meta is not null or m.p_cmv is not null
            then precifica.arred_preco_90(greatest(coalesce(m.p_meta, 0), coalesce(m.p_cmv, 0)))
       end as p_sugerido,
       m.b + coalesce(m.preco_praticado, 0) * m.taxa_pct_total as custo_total_no_preco,
       coalesce(m.preco_praticado, 0) - m.c_direto - m.u_unidade - m.k_unidade
         - coalesce(m.preco_praticado, 0) * m.taxa_pct_total as mc,
       coalesce(m.preco_praticado, 0) - m.b
         - coalesce(m.preco_praticado, 0) * m.taxa_pct_total as lucro_estimado,
       coalesce(m.qtd_ref, m.q_ref_implicita) as q_ref,
       case when m.preco_praticado is not null
                 and m.preco_praticado - m.c_direto - m.u_unidade - m.k_unidade
                     - m.preco_praticado * m.taxa_pct_total > 0
            then ceil(m.f_unitaria * coalesce(m.qtd_ref, m.q_ref_implicita)
                 / (m.preco_praticado - m.c_direto - m.u_unidade - m.k_unidade
                    - m.preco_praticado * m.taxa_pct_total))
       end as pe_unidades_mes,
       m.outros_custos_unit, m.outros_custos_qtd, m.outros_custos_dup,
       m.qtd_ref as q_ref_cenario, m.q_ref_implicita
from precifica.vw_produto_motor m;

-- lista: custo final (c/ DV+DF) ao lado do custo/porção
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
       m.custo_total_no_preco as custo_final
from precifica.produtos p
left join precifica.vw_produto_motor_calc m on m.produto_id = p.id and m.canal_id is null
left join precifica.vw_restaurante_indices x on x.restaurante_id = p.restaurante_id;
