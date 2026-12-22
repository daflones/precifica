-- 0010: busca de insumos com boost por tokens.
-- Motivacao: linha "Camarão" vs insumo "Camarão limpo sem casca" dava similarity ~0,20
-- (<0,6) e caía no fallback de pré-preparo por contenção. Agora, quando todos os
-- tokens da busca aparecem no nome do insumo, o score recebe piso:
--   prefixo do nome -> 0,80 (vira 'atenção', não vínculo cego)
--   subconjunto     -> 0,65
--   nome do insumo contido na busca -> 0,70
create or replace function precifica.buscar_insumos_similares(p_restaurante uuid, p_texto text, p_limite int default 5)
returns table (insumo_id uuid, nome text, score real) language sql stable as $$
  with t as (
    select i.id, i.nome,
           extensions.similarity(precifica.norm_nome(i.nome), precifica.norm_nome(p_texto)) as sim,
           regexp_split_to_array(precifica.norm_nome(i.nome), '\s+') as nome_toks,
           regexp_split_to_array(precifica.norm_nome(p_texto), '\s+') as q_toks
    from precifica.insumos i
    where i.restaurante_id = p_restaurante and i.ativo
  )
  select id, nome,
    greatest(sim,
      case
        when cardinality(q_toks) > 0 and q_toks <@ nome_toks
             and nome_toks[1:cardinality(q_toks)] = q_toks then 0.8
        when cardinality(q_toks) > 0 and q_toks <@ nome_toks then 0.65
        when cardinality(nome_toks) > 0 and nome_toks <@ q_toks then 0.7
        else 0
      end)::real as score
  from t
  order by score desc
  limit p_limite
$$;
