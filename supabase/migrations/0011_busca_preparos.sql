-- 0011: busca de pré-preparos similar a buscar_insumos_similares.
-- A extração/revisão compara o melhor insumo com o melhor pré-preparo por score
-- e vence o mais próximo (ex.: "Molho gorgonzola" deve vincular ao pré-preparo
-- "Molho gorgonzola", não ao insumo "Gorgonzola").
create or replace function precifica.buscar_preparos_similares(p_restaurante uuid, p_texto text, p_limite int default 5)
returns table (pre_preparo_id uuid, nome text, score real) language sql stable as $$
  with t as (
    select p.id, p.nome,
           extensions.similarity(precifica.norm_nome(p.nome), precifica.norm_nome(p_texto)) as sim,
           regexp_split_to_array(precifica.norm_nome(p.nome), '\s+') as nome_toks,
           regexp_split_to_array(precifica.norm_nome(p_texto), '\s+') as q_toks
    from precifica.pre_preparos p
    where p.restaurante_id = p_restaurante and p.ativo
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
