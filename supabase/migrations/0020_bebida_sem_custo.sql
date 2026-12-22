-- ============================================================================
-- 0020 — Bebidas nunca têm ficha técnica: status 'sem_custo' quando
--        tipo='bebida' e custo_manual vazio (antes caía em 'sem_ficha').
--        Bebida com custo_manual > 0 segue o fluxo normal (sem_preco/ok/abaixo).
--        vw_dashboard_kpis conta 'sem_custo' junto dos incompletos. Aditiva.
-- ============================================================================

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
         -- sem base de custo: bebida → sem_custo; prato/drink → sem_ficha
         when coalesce(m.qtd_itens, 0) = 0 and coalesce(m.c_direto, 0) <= 0
              then case when p.tipo = 'bebida' then 'sem_custo' else 'sem_ficha' end
         -- prato/drink com custo_manual mas sem ficha continua 'sem_ficha'
         when coalesce(m.qtd_itens, 0) = 0 and p.tipo <> 'bebida' then 'sem_ficha'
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
       p.tipo,
       p.custo_manual
from precifica.produtos p
left join precifica.vw_produto_motor_calc m on m.produto_id = p.id and m.canal_id is null
left join precifica.vw_restaurante_indices x on x.restaurante_id = p.restaurante_id;

create or replace view precifica.vw_dashboard_kpis with (security_invoker = true) as
select r.id as restaurante_id,
       count(p.produto_id) as qtd_produtos,
       count(*) filter (where p.status in ('abaixo_meta','abaixo_minimo')) as produtos_abaixo_meta,
       count(*) filter (where p.status in ('sem_ficha','sem_preco','sem_custo','dados_incompletos','inviavel')) as produtos_incompletos,
       avg(p.cmv_pct) filter (where p.status in ('ok','abaixo_meta')) as cmv_medio_pct,
       avg(p.margem_contribuicao_pct) filter (where p.status in ('ok','abaixo_meta')) as margem_media_pct,
       (select cr.lucro_estimado from precifica.vw_cenarios_resumo cr
         where cr.restaurante_id = r.id and cr.principal limit 1) as lucro_estimado_principal,
       (select cr.ponto_equilibrio from precifica.vw_cenarios_resumo cr
         where cr.restaurante_id = r.id and cr.principal limit 1) as ponto_equilibrio_principal
from precifica.restaurantes r
left join precifica.vw_produtos_precificacao p on p.restaurante_id = r.id and p.ativo
group by r.id;
