-- Bucket privado para arquivos de importação (nota fiscal, fichas)
-- Caminho dos objetos: {restaurante_id}/{arquivo}

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'importacoes',
  'importacoes',
  false,
  20971520, -- 20 MB
  array['application/xml', 'text/xml', 'image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/plain']
)
on conflict (id) do nothing;

-- Leitura/escrita apenas para usuários autenticados, restrita ao prefixo do próprio restaurante.
-- A Edge Function usa service_role e ignora RLS.

create policy "importacoes_select_proprio_restaurante"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'importacoes'
    and (storage.foldername(name))[1] in (
      select restaurante_id::text from precifica.membros where user_id = auth.uid()
    )
  );

create policy "importacoes_insert_proprio_restaurante"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'importacoes'
    and (storage.foldername(name))[1] in (
      select restaurante_id::text from precifica.membros where user_id = auth.uid()
    )
  );

create policy "importacoes_delete_proprio_restaurante"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'importacoes'
    and (storage.foldername(name))[1] in (
      select restaurante_id::text from precifica.membros where user_id = auth.uid()
    )
  );
