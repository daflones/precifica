-- 0014_reescala_unidade_uso.sql
-- Ao trocar insumos.unidade_uso (g->kg etc.), reescala as quantidades gravadas
-- em ficha_itens e pre_preparo_itens (que sao guardadas em unidade_uso).
-- Sem isso, "110 g" de uma ficha passava a ser lido como "110 kg".
--
-- Conversao direta (mesma familia): converter_quantidade.
-- Mudanca de familia (g->un): usa a embalagem como ponte — "1 un = 175 g"
-- significa que 175 g na ficha vira 1 un.

create or replace function precifica.reescala_qtd_insumo()
returns trigger language plpgsql as $$
declare
  v_fator numeric;
begin
  if new.unidade_uso is distinct from old.unidade_uso then
    -- embalagem nao regravada junto -> reescala o conteudo p/ nova unidade
    if new.qtd_por_embalagem is not distinct from old.qtd_por_embalagem then
      new.qtd_por_embalagem := coalesce(
        precifica.converter_quantidade(old.qtd_por_embalagem, old.unidade_uso, new.unidade_uso),
        new.qtd_por_embalagem);
    end if;

    -- ponte: 1 unidade_compra = old.qtd_por_embalagem old.unidade_uso
    -- se unidade_compra converte p/ a nova unidade_uso, 1 old_uso = fator new_uso
    v_fator := null;
    if old.unidade_compra in ('kg','g','l','ml','un') and old.qtd_por_embalagem > 0 then
      v_fator := precifica.converter_quantidade(1, old.unidade_compra, new.unidade_uso)
                 / old.qtd_por_embalagem;
    end if;

    update precifica.ficha_itens fi
       set quantidade = coalesce(
             precifica.converter_quantidade(fi.quantidade, old.unidade_uso, new.unidade_uso),
             fi.quantidade * v_fator,
             fi.quantidade)
     where fi.insumo_id = new.id;
    update precifica.pre_preparo_itens pi
       set quantidade = coalesce(
             precifica.converter_quantidade(pi.quantidade, old.unidade_uso, new.unidade_uso),
             pi.quantidade * v_fator,
             pi.quantidade)
     where pi.insumo_id = new.id;
  end if;
  return new;
end $$;

drop trigger if exists trg_reescala_qtd_insumo on precifica.insumos;
create trigger trg_reescala_qtd_insumo
  before update of unidade_uso on precifica.insumos
  for each row execute function precifica.reescala_qtd_insumo();
