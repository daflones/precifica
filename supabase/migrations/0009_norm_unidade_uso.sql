-- 0009_norm_unidade_uso.sql
-- Sanitiza unidade_uso/unidade_compra vindos de dados_novo_insumo (a IA as vezes
-- devolve a string "null", "kg", "folhas" etc., que violam o check ('g','ml','un')
-- ou poluem unidade_compra). Tambem garante qtd_por_embalagem >= 1 e
-- fator_correcao >= 1 ao criar insumos na confirmacao de importacao.

create or replace function precifica.norm_unidade_uso(v text)
returns text language sql immutable as $$
  select case lower(coalesce(v,''))
    when 'g' then 'g' when 'kg' then 'g'
    when 'ml' then 'ml' when 'l' then 'ml'
    when 'un' then 'un' else null end
$$;

create or replace function precifica.confirmar_importacao_ficha(p_importacao_id uuid)
returns jsonb language plpgsql as $$
declare
  v_imp precifica.importacoes%rowtype;
  v_item record;
  v_nome text;
  v_cat_id uuid;
  v_dono_id uuid;
  v_insumo_id uuid;
  v_un text;
  v_qtd numeric;
  v_ordem int := 0;
  v_criados int := 0;
  v_outros int := 0;
  v_oc_id uuid;
  v_canal uuid;
begin
  select * into v_imp from precifica.importacoes where id = p_importacao_id for update;
  if not found then
    raise exception 'Importação não encontrada';
  end if;
  if v_imp.tipo not in ('ficha_produto','ficha_preparo') then
    raise exception 'Esta importação não é uma ficha técnica';
  end if;
  if v_imp.status <> 'em_revisao' then
    raise exception 'A importação não está em revisão (status: %)', v_imp.status;
  end if;

  -- validação: outro custo exige custo (insumo vinculado OU valor_unitario > 0)
  if exists (
    select 1 from precifica.importacao_itens
    where importacao_id = p_importacao_id and acao <> 'ignorar' and tipo_item = 'outro_custo'
      and insumo_id is null and coalesce(valor_unitario, 0) <= 0
  ) then
    raise exception 'Outro custo sem custo definido (vincule insumo ou informe valor) — confirmação bloqueada';
  end if;
  -- validação de tenant dos canais escolhidos
  if exists (
    select 1 from precifica.importacao_itens it, unnest(coalesce(it.outros_canais, '{}')) c
    where it.importacao_id = p_importacao_id
      and not exists (select 1 from precifica.canais_venda cv
                      where cv.id = c and cv.restaurante_id = v_imp.restaurante_id)
  ) then
    raise exception 'Canal de outro custo não pertence ao restaurante';
  end if;

  v_nome := coalesce(nullif(trim(v_imp.cabecalho->>'nome'), ''), 'Sem nome');

  if v_imp.tipo = 'ficha_produto' then
    v_cat_id := nullif(v_imp.cabecalho->>'categoria_id', '')::uuid;
    if v_cat_id is null and nullif(trim(v_imp.cabecalho->>'categoria'), '') is not null then
      select id into v_cat_id from precifica.categorias
       where restaurante_id = v_imp.restaurante_id and tipo = 'produto'
         and lower(nome) = lower(trim(v_imp.cabecalho->>'categoria'));
      if v_cat_id is null then
        insert into precifica.categorias (restaurante_id, tipo, nome)
        values (v_imp.restaurante_id, 'produto', trim(v_imp.cabecalho->>'categoria'))
        returning id into v_cat_id;
      end if;
    end if;
    insert into precifica.produtos (restaurante_id, categoria_id, nome, rendimento_porcoes)
    values (v_imp.restaurante_id, v_cat_id, v_nome,
            coalesce(nullif(v_imp.cabecalho->>'rendimento', '')::numeric, 1))
    returning id into v_dono_id;
  else
    if exists (select 1 from precifica.importacao_itens
               where importacao_id = p_importacao_id and acao <> 'ignorar' and tipo_item = 'outro_custo') then
      raise exception 'Outros custos aplicam-se apenas a produtos (ficha_produto)';
    end if;
    insert into precifica.pre_preparos (restaurante_id, nome, unidade_rendimento, rendimento_qtd)
    values (v_imp.restaurante_id, v_nome,
            coalesce(precifica.norm_unidade_uso(v_imp.cabecalho->>'unidade_rendimento'), 'g'),
            coalesce(nullif(v_imp.cabecalho->>'rendimento', '')::numeric, 1))
    returning id into v_dono_id;
  end if;

  for v_item in
    select * from precifica.importacao_itens
     where importacao_id = p_importacao_id and acao <> 'ignorar'
     order by ordem
  loop
    v_insumo_id := v_item.insumo_id;

    if v_item.acao = 'criar' and v_item.pre_preparo_id is null then
      if v_insumo_id is null then
        select i.id into v_insumo_id
          from precifica.insumos i
         where i.restaurante_id = v_imp.restaurante_id
           and precifica.norm_nome(i.nome) = precifica.norm_nome(
                 coalesce(v_item.dados_novo_insumo->>'nome', v_item.descricao_original))
         order by i.ativo desc, i.criado_em
         limit 1;
      end if;
      if v_insumo_id is not null then
        update precifica.insumos set ativo = true where id = v_insumo_id;
        update precifica.importacao_itens
           set insumo_id = v_insumo_id, acao = 'vincular', dados_novo_insumo = null
         where id = v_item.id;
      else
        insert into precifica.insumos
          (restaurante_id, nome, categoria_id, unidade_compra, unidade_uso, qtd_por_embalagem, preco_compra, fator_correcao)
        values
          (v_imp.restaurante_id,
           coalesce(v_item.dados_novo_insumo->>'nome', v_item.descricao_original),
           nullif(v_item.dados_novo_insumo->>'categoria_id', '')::uuid,
           coalesce(precifica.norm_unidade_uso(v_item.dados_novo_insumo->>'unidade_uso'),
                    case lower(coalesce(v_item.unidade, '')) when 'kg' then 'g' when 'g' then 'g'
                         when 'l' then 'ml' when 'ml' then 'ml' else 'un' end),
           coalesce(precifica.norm_unidade_uso(v_item.dados_novo_insumo->>'unidade_uso'),
                    case lower(coalesce(v_item.unidade, '')) when 'kg' then 'g' when 'g' then 'g'
                         when 'l' then 'ml' when 'ml' then 'ml' else 'un' end),
           1, 0,
           greatest(coalesce(nullif(v_item.dados_novo_insumo->>'fator_correcao', '')::numeric, 1), 1))
        returning id into v_insumo_id;
        update precifica.importacao_itens set insumo_id = v_insumo_id where id = v_item.id;
        v_criados := v_criados + 1;
      end if;
    end if;

    if v_insumo_id is null and v_item.pre_preparo_id is null
       and v_item.tipo_item <> 'outro_custo' then
      continue;
    end if;

    -- OUTRO CUSTO → produto_outros_custos (não entra na ficha)
    if v_item.tipo_item = 'outro_custo' then
      insert into precifica.produto_outros_custos
        (restaurante_id, produto_id, nome, categoria, insumo_id, quantidade, valor_unitario)
      values (
        v_imp.restaurante_id, v_dono_id,
        coalesce(v_item.dados_novo_insumo->>'nome', v_item.descricao_original),
        case
          when v_item.descricao_original ~* 'talher|descart' then 'descartavel'
          when v_item.descricao_original ~* 'brinde' then 'brinde'
          when v_item.descricao_original ~* 'embalag|sacola|caixa|pote' then 'embalagem'
          else 'outro' end,
        v_insumo_id,
        case when v_insumo_id is not null then coalesce(v_item.quantidade, 1) else null end,
        case when v_insumo_id is null then v_item.valor_unitario else null end)
      returning id into v_oc_id;
      foreach v_canal in array coalesce(v_item.outros_canais, '{}') loop
        insert into precifica.produto_outros_custos_canais (outro_custo_id, canal_id)
        values (v_oc_id, v_canal);
      end loop;
      v_outros := v_outros + 1;
      continue;
    end if;

    if v_insumo_id is not null then
      select unidade_uso into v_un from precifica.insumos where id = v_insumo_id;
    else
      select unidade_rendimento into v_un from precifica.pre_preparos where id = v_item.pre_preparo_id;
    end if;
    v_qtd := coalesce(precifica.converter_quantidade(v_item.quantidade, v_item.unidade, v_un),
                      v_item.quantidade, 0);
    v_ordem := v_ordem + 1;

    if v_imp.tipo = 'ficha_produto' then
      insert into precifica.ficha_itens (restaurante_id, produto_id, insumo_id, pre_preparo_id, quantidade, ordem)
      values (v_imp.restaurante_id, v_dono_id, v_insumo_id, v_item.pre_preparo_id, v_qtd, v_ordem);
    else
      insert into precifica.pre_preparo_itens (restaurante_id, pre_preparo_id, insumo_id, sub_pre_preparo_id, quantidade, ordem)
      values (v_imp.restaurante_id, v_dono_id, v_insumo_id, v_item.pre_preparo_id, v_qtd, v_ordem);
    end if;
  end loop;

  update precifica.importacoes
     set status = 'confirmada', confirmado_em = now(), resultado_id = v_dono_id
   where id = p_importacao_id;

  return jsonb_build_object('id', v_dono_id, 'tipo', v_imp.tipo, 'itens', v_ordem,
                            'insumos_criados', v_criados, 'outros_custos', v_outros);
end $$;

create or replace function precifica.confirmar_importacao_nota(p_importacao_id uuid)
returns jsonb language plpgsql as $$
declare
  v_imp precifica.importacoes%rowtype;
  v_item record;
  v_insumo_id uuid;
  v_forn_id uuid;
  v_criados int := 0;
  v_atualizados int := 0;
begin
  select * into v_imp from precifica.importacoes where id = p_importacao_id for update;
  if not found then
    raise exception 'Importação não encontrada';
  end if;
  if v_imp.tipo <> 'nota_fiscal' then
    raise exception 'Esta importação não é uma nota fiscal';
  end if;
  if v_imp.status <> 'em_revisao' then
    raise exception 'A importação não está em revisão (status: %)', v_imp.status;
  end if;

  v_forn_id := v_imp.fornecedor_id;
  if v_forn_id is null and coalesce(v_imp.fornecedor_nome, '') <> '' then
    if v_imp.fornecedor_cnpj is not null then
      select id into v_forn_id from precifica.fornecedores
       where restaurante_id = v_imp.restaurante_id and cnpj = v_imp.fornecedor_cnpj;
    end if;
    if v_forn_id is null then
      insert into precifica.fornecedores (restaurante_id, nome, cnpj)
      values (v_imp.restaurante_id, v_imp.fornecedor_nome, v_imp.fornecedor_cnpj)
      returning id into v_forn_id;
    end if;
  end if;

  perform set_config('app.origem_preco', 'nota', true);
  perform set_config('app.importacao_id', p_importacao_id::text, true);

  for v_item in
    select * from precifica.importacao_itens
     where importacao_id = p_importacao_id and acao <> 'ignorar'
     order by ordem
  loop
    v_insumo_id := v_item.insumo_id;

    if v_item.acao = 'criar' then
      if v_insumo_id is null then
        select i.id into v_insumo_id
          from precifica.insumos i
         where i.restaurante_id = v_imp.restaurante_id
           and precifica.norm_nome(i.nome) = precifica.norm_nome(
                 coalesce(v_item.dados_novo_insumo->>'nome', v_item.descricao_original))
         order by i.ativo desc, i.criado_em
         limit 1;
      end if;
      if v_insumo_id is not null then
        update precifica.insumos
           set ativo = true,
               fornecedor_id = coalesce(v_forn_id, fornecedor_id),
               preco_compra = case when coalesce(v_item.valor_unitario, 0) > 0
                                   then v_item.valor_unitario else preco_compra end,
               qtd_por_embalagem = coalesce(v_item.qtd_por_embalagem, qtd_por_embalagem),
               unidade_compra = coalesce(v_item.unidade, unidade_compra),
               unidade_uso = coalesce(precifica.norm_unidade_uso(v_item.dados_novo_insumo->>'unidade_uso'), unidade_uso)
         where id = v_insumo_id;
        update precifica.importacao_itens
           set insumo_id = v_insumo_id, acao = 'vincular', dados_novo_insumo = null
         where id = v_item.id;
        v_atualizados := v_atualizados + 1;
      else
        insert into precifica.insumos
          (restaurante_id, nome, categoria_id, fornecedor_id, unidade_compra, unidade_uso,
           qtd_por_embalagem, preco_compra, fator_correcao)
        values
          (v_imp.restaurante_id,
           coalesce(v_item.dados_novo_insumo->>'nome', v_item.descricao_original),
           nullif(v_item.dados_novo_insumo->>'categoria_id', '')::uuid,
           v_forn_id,
           coalesce(nullif(v_item.dados_novo_insumo->>'unidade_compra','null'), nullif(v_item.unidade,'null'), 'un'),
           coalesce(precifica.norm_unidade_uso(v_item.dados_novo_insumo->>'unidade_uso'), 'un'),
           greatest(coalesce(v_item.qtd_por_embalagem, nullif(v_item.dados_novo_insumo->>'qtd_por_embalagem', '')::numeric, 1), 1),
           coalesce(v_item.valor_unitario, 0),
           greatest(coalesce(nullif(v_item.dados_novo_insumo->>'fator_correcao', '')::numeric, 1), 1))
        returning id into v_insumo_id;
        update precifica.importacao_itens set insumo_id = v_insumo_id where id = v_item.id;
        v_criados := v_criados + 1;
      end if;
    elsif v_insumo_id is not null then
      -- regra principal: a ultima nota importada sempre vence
      -- (preco so atualiza se a nota trouxe valor > 0; demais campos sempre)
      update precifica.insumos
         set ativo = true,
             preco_compra = case when coalesce(v_item.valor_unitario, 0) > 0
                                 then v_item.valor_unitario else preco_compra end,
             qtd_por_embalagem = coalesce(v_item.qtd_por_embalagem, qtd_por_embalagem),
             unidade_compra = coalesce(v_item.unidade, unidade_compra),
             unidade_uso = coalesce(precifica.norm_unidade_uso(v_item.dados_novo_insumo->>'unidade_uso'), unidade_uso),
             fornecedor_id = coalesce(v_forn_id, fornecedor_id)
       where id = v_insumo_id;
      v_atualizados := v_atualizados + 1;
    end if;

    if v_forn_id is not null and v_item.codigo_fornecedor is not null and v_insumo_id is not null then
      insert into precifica.fornecedor_de_para
        (restaurante_id, fornecedor_id, codigo_fornecedor, descricao_fornecedor, insumo_id, qtd_por_embalagem)
      values
        (v_imp.restaurante_id, v_forn_id, v_item.codigo_fornecedor, v_item.descricao_original,
         v_insumo_id, v_item.qtd_por_embalagem)
      on conflict (restaurante_id, fornecedor_id, codigo_fornecedor)
      do update set insumo_id = excluded.insumo_id,
                    descricao_fornecedor = excluded.descricao_fornecedor,
                    qtd_por_embalagem = coalesce(excluded.qtd_por_embalagem, precifica.fornecedor_de_para.qtd_por_embalagem);
    end if;
  end loop;

  update precifica.importacoes
     set status = 'confirmada', confirmado_em = now(), fornecedor_id = v_forn_id
   where id = p_importacao_id;

  return jsonb_build_object('insumos_criados', v_criados, 'insumos_atualizados', v_atualizados);
end $$;

