export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  precifica: {
    Tables: {
      atividade: {
        Row: {
          criado_em: string
          criado_por: string | null
          detalhes: Json | null
          id: string
          restaurante_id: string
          tipo: string
          titulo: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          criado_por?: string | null
          detalhes?: Json | null
          id?: string
          restaurante_id: string
          tipo: string
          titulo: string
        }
        Update: {
          criado_em?: string
          criado_por?: string | null
          detalhes?: Json | null
          id?: string
          restaurante_id?: string
          tipo?: string
          titulo?: string
        }
        Relationships: [
          {
            foreignKeyName: "atividade_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atividade_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "atividade_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      canais_venda: {
        Row: {
          ativo: boolean
          comissao_pct: number
          criado_em: string
          id: string
          nome: string
          restaurante_id: string
          taxa_pagamento_pct: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          comissao_pct?: number
          criado_em?: string
          id?: string
          nome: string
          restaurante_id: string
          taxa_pagamento_pct?: number
        }
        Update: {
          ativo?: boolean
          comissao_pct?: number
          criado_em?: string
          id?: string
          nome?: string
          restaurante_id?: string
          taxa_pagamento_pct?: number
        }
        Relationships: [
          {
            foreignKeyName: "canais_venda_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "canais_venda_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "canais_venda_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      categorias: {
        Row: {
          criado_em: string
          id: string
          nome: string
          ordem: number
          restaurante_id: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          id?: string
          nome: string
          ordem?: number
          restaurante_id: string
          tipo: string
        }
        Update: {
          criado_em?: string
          id?: string
          nome?: string
          ordem?: number
          restaurante_id?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "categorias_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "categorias_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "categorias_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      cenario_itens: {
        Row: {
          canal_id: string | null
          cenario_id: string
          criado_em: string
          id: string
          preco_simulado: number | null
          produto_id: string
          quantidade: number
          restaurante_id: string
        }
        ComputedFields: never
        Insert: {
          canal_id?: string | null
          cenario_id: string
          criado_em?: string
          id?: string
          preco_simulado?: number | null
          produto_id: string
          quantidade?: number
          restaurante_id: string
        }
        Update: {
          canal_id?: string | null
          cenario_id?: string
          criado_em?: string
          id?: string
          preco_simulado?: number | null
          produto_id?: string
          quantidade?: number
          restaurante_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cenario_itens_canal_id_fkey"
            columns: ["canal_id"]
            isOneToOne: false
            referencedRelation: "canais_venda"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cenario_itens_cenario_id_fkey"
            columns: ["cenario_id"]
            isOneToOne: false
            referencedRelation: "cenarios_projecao"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cenario_itens_cenario_id_fkey"
            columns: ["cenario_id"]
            isOneToOne: false
            referencedRelation: "vw_cenarios_resumo"
            referencedColumns: ["cenario_id"]
          },
          {
            foreignKeyName: "cenario_itens_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cenario_itens_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "vw_produtos_precificacao"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "cenario_itens_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cenario_itens_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "cenario_itens_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      cenarios_projecao: {
        Row: {
          atualizado_em: string
          canal_padrao_id: string | null
          criado_em: string
          id: string
          nome: string
          observacao: string | null
          principal: boolean
          restaurante_id: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          canal_padrao_id?: string | null
          criado_em?: string
          id?: string
          nome: string
          observacao?: string | null
          principal?: boolean
          restaurante_id: string
        }
        Update: {
          atualizado_em?: string
          canal_padrao_id?: string | null
          criado_em?: string
          id?: string
          nome?: string
          observacao?: string | null
          principal?: boolean
          restaurante_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cenarios_projecao_canal_padrao_id_fkey"
            columns: ["canal_padrao_id"]
            isOneToOne: false
            referencedRelation: "canais_venda"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cenarios_projecao_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cenarios_projecao_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "cenarios_projecao_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      conversa_ia: {
        Row: {
          atualizado_em: string
          criado_em: string
          id: string
          importacao_id: string | null
          restaurante_id: string
          status: string
          titulo: string | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          criado_em?: string
          id?: string
          importacao_id?: string | null
          restaurante_id: string
          status?: string
          titulo?: string | null
        }
        Update: {
          atualizado_em?: string
          criado_em?: string
          id?: string
          importacao_id?: string | null
          restaurante_id?: string
          status?: string
          titulo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conversa_ia_importacao_id_fkey"
            columns: ["importacao_id"]
            isOneToOne: false
            referencedRelation: "importacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversa_ia_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
        ]
      }
      despesas: {
        Row: {
          ativo: boolean
          atualizado_em: string
          canal_id: string | null
          categoria_id: string | null
          criado_em: string
          forma: string
          id: string
          nome: string
          percentual: number | null
          produto_id: string | null
          restaurante_id: string
          tipo: string
          valor: number | null
          valor_pedido: number | null
          valor_unidade: number | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          canal_id?: string | null
          categoria_id?: string | null
          criado_em?: string
          forma?: string
          id?: string
          nome: string
          percentual?: number | null
          produto_id?: string | null
          restaurante_id: string
          tipo: string
          valor?: number | null
          valor_pedido?: number | null
          valor_unidade?: number | null
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          canal_id?: string | null
          categoria_id?: string | null
          criado_em?: string
          forma?: string
          id?: string
          nome?: string
          percentual?: number | null
          produto_id?: string | null
          restaurante_id?: string
          tipo?: string
          valor?: number | null
          valor_pedido?: number | null
          valor_unidade?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "despesas_canal_id_fkey"
            columns: ["canal_id"]
            isOneToOne: false
            referencedRelation: "canais_venda"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "despesas_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "despesas_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "despesas_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "despesas_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      ficha_itens: {
        Row: {
          canal_id: string | null
          id: string
          insumo_id: string | null
          ordem: number
          pre_preparo_id: string | null
          produto_id: string
          quantidade: number
          restaurante_id: string
        }
        ComputedFields: never
        Insert: {
          canal_id?: string | null
          id?: string
          insumo_id?: string | null
          ordem?: number
          pre_preparo_id?: string | null
          produto_id: string
          quantidade?: number
          restaurante_id: string
        }
        Update: {
          canal_id?: string | null
          id?: string
          insumo_id?: string | null
          ordem?: number
          pre_preparo_id?: string | null
          produto_id?: string
          quantidade?: number
          restaurante_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ficha_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ficha_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_insumos_desatualizados"
            referencedColumns: ["insumo_id"]
          },
          {
            foreignKeyName: "ficha_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_insumos_variacao"
            referencedColumns: ["insumo_id"]
          },
          {
            foreignKeyName: "ficha_itens_pre_preparo_id_fkey"
            columns: ["pre_preparo_id"]
            isOneToOne: false
            referencedRelation: "pre_preparos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ficha_itens_pre_preparo_id_fkey"
            columns: ["pre_preparo_id"]
            isOneToOne: false
            referencedRelation: "vw_pre_preparos_custo"
            referencedColumns: ["pre_preparo_id"]
          },
          {
            foreignKeyName: "ficha_itens_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ficha_itens_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "vw_produtos_precificacao"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "ficha_itens_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ficha_itens_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "ficha_itens_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      fornecedor_de_para: {
        Row: {
          codigo_fornecedor: string
          criado_em: string
          descricao_fornecedor: string | null
          fornecedor_id: string
          id: string
          insumo_id: string
          qtd_por_embalagem: number | null
          restaurante_id: string
        }
        ComputedFields: never
        Insert: {
          codigo_fornecedor: string
          criado_em?: string
          descricao_fornecedor?: string | null
          fornecedor_id: string
          id?: string
          insumo_id: string
          qtd_por_embalagem?: number | null
          restaurante_id: string
        }
        Update: {
          codigo_fornecedor?: string
          criado_em?: string
          descricao_fornecedor?: string | null
          fornecedor_id?: string
          id?: string
          insumo_id?: string
          qtd_por_embalagem?: number | null
          restaurante_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fornecedor_de_para_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fornecedor_de_para_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fornecedor_de_para_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_insumos_desatualizados"
            referencedColumns: ["insumo_id"]
          },
          {
            foreignKeyName: "fornecedor_de_para_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_insumos_variacao"
            referencedColumns: ["insumo_id"]
          },
          {
            foreignKeyName: "fornecedor_de_para_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fornecedor_de_para_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "fornecedor_de_para_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      fornecedores: {
        Row: {
          atualizado_em: string
          cnpj: string | null
          contato: string | null
          criado_em: string
          id: string
          nome: string
          restaurante_id: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          cnpj?: string | null
          contato?: string | null
          criado_em?: string
          id?: string
          nome: string
          restaurante_id: string
        }
        Update: {
          atualizado_em?: string
          cnpj?: string | null
          contato?: string | null
          criado_em?: string
          id?: string
          nome?: string
          restaurante_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fornecedores_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fornecedores_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "fornecedores_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      importacao_itens: {
        Row: {
          acao: string
          codigo_fornecedor: string | null
          confianca: number | null
          criado_em: string
          dados_novo_insumo: Json | null
          descricao_original: string
          id: string
          importacao_id: string
          insumo_id: string | null
          ordem: number
          pre_preparo_id: string | null
          qtd_por_embalagem: number | null
          quantidade: number | null
          restaurante_id: string
          status_linha: string
          tipo_item: string
          outros_canais: string[] | null
          unidade: string | null
          valor_total: number | null
          valor_unitario: number | null
        }
        ComputedFields: never
        Insert: {
          acao?: string
          codigo_fornecedor?: string | null
          confianca?: number | null
          criado_em?: string
          dados_novo_insumo?: Json | null
          descricao_original: string
          id?: string
          importacao_id: string
          insumo_id?: string | null
          ordem?: number
          pre_preparo_id?: string | null
          qtd_por_embalagem?: number | null
          quantidade?: number | null
          restaurante_id: string
          status_linha?: string
          tipo_item?: string
          outros_canais?: string[] | null
          unidade?: string | null
          valor_total?: number | null
          valor_unitario?: number | null
        }
        Update: {
          acao?: string
          codigo_fornecedor?: string | null
          confianca?: number | null
          criado_em?: string
          dados_novo_insumo?: Json | null
          descricao_original?: string
          id?: string
          importacao_id?: string
          insumo_id?: string | null
          ordem?: number
          pre_preparo_id?: string | null
          qtd_por_embalagem?: number | null
          quantidade?: number | null
          restaurante_id?: string
          status_linha?: string
          tipo_item?: string
          outros_canais?: string[] | null
          unidade?: string | null
          valor_total?: number | null
          valor_unitario?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "importacao_itens_importacao_id_fkey"
            columns: ["importacao_id"]
            isOneToOne: false
            referencedRelation: "importacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "importacao_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "importacao_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_insumos_desatualizados"
            referencedColumns: ["insumo_id"]
          },
          {
            foreignKeyName: "importacao_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_insumos_variacao"
            referencedColumns: ["insumo_id"]
          },
          {
            foreignKeyName: "importacao_itens_pre_preparo_id_fkey"
            columns: ["pre_preparo_id"]
            isOneToOne: false
            referencedRelation: "pre_preparos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "importacao_itens_pre_preparo_id_fkey"
            columns: ["pre_preparo_id"]
            isOneToOne: false
            referencedRelation: "vw_pre_preparos_custo"
            referencedColumns: ["pre_preparo_id"]
          },
          {
            foreignKeyName: "importacao_itens_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "importacao_itens_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "importacao_itens_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      importacoes: {
        Row: {
          arquivo_hash: string | null
          arquivo_path: string | null
          cabecalho: Json | null
          chave_acesso: string | null
          confirmado_em: string | null
          criado_em: string
          criado_por: string | null
          dados_extraidos: Json | null
          data_emissao: string | null
          erro_msg: string | null
          formato: string
          fornecedor_cnpj: string | null
          fornecedor_id: string | null
          fornecedor_nome: string | null
          id: string
          numero_nota: string | null
          restaurante_id: string
          resultado_id: string | null
          status: string
          texto_original: string | null
          tipo: string
          tipo_produto: string | null
          valor_total: number | null
        }
        ComputedFields: never
        Insert: {
          arquivo_hash?: string | null
          arquivo_path?: string | null
          cabecalho?: Json | null
          chave_acesso?: string | null
          confirmado_em?: string | null
          criado_em?: string
          criado_por?: string | null
          dados_extraidos?: Json | null
          data_emissao?: string | null
          erro_msg?: string | null
          formato: string
          fornecedor_cnpj?: string | null
          fornecedor_id?: string | null
          fornecedor_nome?: string | null
          id?: string
          numero_nota?: string | null
          restaurante_id: string
          resultado_id?: string | null
          status?: string
          texto_original?: string | null
          tipo: string
          tipo_produto?: string | null
          valor_total?: number | null
        }
        Update: {
          arquivo_hash?: string | null
          arquivo_path?: string | null
          cabecalho?: Json | null
          chave_acesso?: string | null
          confirmado_em?: string | null
          criado_em?: string
          criado_por?: string | null
          dados_extraidos?: Json | null
          data_emissao?: string | null
          erro_msg?: string | null
          formato?: string
          fornecedor_cnpj?: string | null
          fornecedor_id?: string | null
          fornecedor_nome?: string | null
          id?: string
          numero_nota?: string | null
          restaurante_id?: string
          resultado_id?: string | null
          status?: string
          texto_original?: string | null
          tipo?: string
          tipo_produto?: string | null
          valor_total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "importacoes_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "importacoes_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "importacoes_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "importacoes_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      insights_cache: {
        Row: {
          gerado_em: string
          insights: NonNullable<Json>
          restaurante_id: string
        }
        ComputedFields: never
        Insert: {
          gerado_em?: string
          insights: NonNullable<Json>
          restaurante_id: string
        }
        Update: {
          gerado_em?: string
          insights?: NonNullable<Json>
          restaurante_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "insights_cache_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: true
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insights_cache_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: true
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "insights_cache_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: true
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      insumo_precos_historico: {
        Row: {
          criado_em: string
          custo_unitario: number
          data: string
          fator_correcao: number
          fornecedor_id: string | null
          id: string
          importacao_id: string | null
          insumo_id: string
          origem: string
          preco_compra: number
          qtd_por_embalagem: number
          restaurante_id: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          custo_unitario: number
          data?: string
          fator_correcao: number
          fornecedor_id?: string | null
          id?: string
          importacao_id?: string | null
          insumo_id: string
          origem?: string
          preco_compra: number
          qtd_por_embalagem: number
          restaurante_id: string
        }
        Update: {
          criado_em?: string
          custo_unitario?: number
          data?: string
          fator_correcao?: number
          fornecedor_id?: string | null
          id?: string
          importacao_id?: string | null
          insumo_id?: string
          origem?: string
          preco_compra?: number
          qtd_por_embalagem?: number
          restaurante_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "insumo_precos_historico_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insumo_precos_historico_importacao_id_fkey"
            columns: ["importacao_id"]
            isOneToOne: false
            referencedRelation: "importacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insumo_precos_historico_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insumo_precos_historico_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_insumos_desatualizados"
            referencedColumns: ["insumo_id"]
          },
          {
            foreignKeyName: "insumo_precos_historico_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_insumos_variacao"
            referencedColumns: ["insumo_id"]
          },
          {
            foreignKeyName: "insumo_precos_historico_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insumo_precos_historico_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "insumo_precos_historico_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      insumos: {
        Row: {
          ativo: boolean
          atualizado_em: string
          categoria_id: string | null
          criado_em: string
          custo_unitario: number | null
          fator_correcao: number
          fornecedor_id: string | null
          id: string
          nome: string
          preco_atualizado_em: string
          preco_compra: number
          qtd_por_embalagem: number
          restaurante_id: string
          sem_custo: boolean
          unidade_compra: string
          unidade_uso: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          categoria_id?: string | null
          criado_em?: string
          custo_unitario?: never
          fator_correcao?: number
          fornecedor_id?: string | null
          id?: string
          nome: string
          preco_atualizado_em?: string
          preco_compra?: number
          qtd_por_embalagem?: number
          restaurante_id: string
          sem_custo?: boolean
          unidade_compra?: string
          unidade_uso?: string
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          categoria_id?: string | null
          criado_em?: string
          custo_unitario?: never
          fator_correcao?: number
          fornecedor_id?: string | null
          id?: string
          nome?: string
          preco_atualizado_em?: string
          preco_compra?: number
          qtd_por_embalagem?: number
          restaurante_id?: string
          sem_custo?: boolean
          unidade_compra?: string
          unidade_uso?: string
        }
        Relationships: [
          {
            foreignKeyName: "insumos_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insumos_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insumos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insumos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "insumos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      membros: {
        Row: {
          criado_em: string
          id: string
          papel: string
          restaurante_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          id?: string
          papel?: string
          restaurante_id: string
          user_id: string
        }
        Update: {
          criado_em?: string
          id?: string
          papel?: string
          restaurante_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "membros_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "membros_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "membros_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      mensagem_ia: {
        Row: {
          conteudo: string
          conversa_id: string
          criado_em: string
          extracao_parcial: Json | null
          id: string
          papel: string
          restaurante_id: string
        }
        ComputedFields: never
        Insert: {
          conteudo: string
          conversa_id: string
          criado_em?: string
          extracao_parcial?: Json | null
          id?: string
          papel: string
          restaurante_id: string
        }
        Update: {
          conteudo?: string
          conversa_id?: string
          criado_em?: string
          extracao_parcial?: Json | null
          id?: string
          papel?: string
          restaurante_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mensagem_ia_conversa_id_fkey"
            columns: ["conversa_id"]
            isOneToOne: false
            referencedRelation: "conversa_ia"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mensagem_ia_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
        ]
      }
      metas_historico: {
        Row: {
          alterado_em: string
          campo: string
          id: string
          origem: string
          restaurante_id: string
          valor_anterior: number | null
          valor_novo: number | null
        }
        ComputedFields: never
        Insert: {
          alterado_em?: string
          campo: string
          id?: string
          origem?: string
          restaurante_id: string
          valor_anterior?: number | null
          valor_novo?: number | null
        }
        Update: {
          alterado_em?: string
          campo?: string
          id?: string
          origem?: string
          restaurante_id?: string
          valor_anterior?: number | null
          valor_novo?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "metas_historico_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
        ]
      }
      pre_preparo_itens: {
        Row: {
          id: string
          insumo_id: string | null
          ordem: number
          pre_preparo_id: string
          quantidade: number
          restaurante_id: string
          sub_pre_preparo_id: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          insumo_id?: string | null
          ordem?: number
          pre_preparo_id: string
          quantidade?: number
          restaurante_id: string
          sub_pre_preparo_id?: string | null
        }
        Update: {
          id?: string
          insumo_id?: string | null
          ordem?: number
          pre_preparo_id?: string
          quantidade?: number
          restaurante_id?: string
          sub_pre_preparo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pre_preparo_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pre_preparo_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_insumos_desatualizados"
            referencedColumns: ["insumo_id"]
          },
          {
            foreignKeyName: "pre_preparo_itens_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "vw_insumos_variacao"
            referencedColumns: ["insumo_id"]
          },
          {
            foreignKeyName: "pre_preparo_itens_pre_preparo_id_fkey"
            columns: ["pre_preparo_id"]
            isOneToOne: false
            referencedRelation: "pre_preparos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pre_preparo_itens_pre_preparo_id_fkey"
            columns: ["pre_preparo_id"]
            isOneToOne: false
            referencedRelation: "vw_pre_preparos_custo"
            referencedColumns: ["pre_preparo_id"]
          },
          {
            foreignKeyName: "pre_preparo_itens_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pre_preparo_itens_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "pre_preparo_itens_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "pre_preparo_itens_sub_pre_preparo_id_fkey"
            columns: ["sub_pre_preparo_id"]
            isOneToOne: false
            referencedRelation: "pre_preparos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pre_preparo_itens_sub_pre_preparo_id_fkey"
            columns: ["sub_pre_preparo_id"]
            isOneToOne: false
            referencedRelation: "vw_pre_preparos_custo"
            referencedColumns: ["pre_preparo_id"]
          },
        ]
      }
      pre_preparos: {
        Row: {
          ativo: boolean
          atualizado_em: string
          criado_em: string
          descricao: string | null
          id: string
          nome: string
          rendimento_qtd: number
          restaurante_id: string
          unidade_rendimento: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          criado_em?: string
          descricao?: string | null
          id?: string
          nome: string
          rendimento_qtd?: number
          restaurante_id: string
          unidade_rendimento?: string
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          criado_em?: string
          descricao?: string | null
          id?: string
          nome?: string
          rendimento_qtd?: number
          restaurante_id?: string
          unidade_rendimento?: string
        }
        Relationships: [
          {
            foreignKeyName: "pre_preparos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pre_preparos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "pre_preparos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      produto_canal_precos: {
        Row: {
          atualizado_em: string
          canal_id: string
          criado_em: string
          id: string
          preco: number | null
          produto_id: string
          restaurante_id: string
          vende: boolean
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          canal_id: string
          criado_em?: string
          id?: string
          preco?: number | null
          produto_id: string
          restaurante_id: string
          vende?: boolean
        }
        Update: {
          atualizado_em?: string
          canal_id?: string
          criado_em?: string
          id?: string
          preco?: number | null
          produto_id?: string
          restaurante_id?: string
          vende?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "produto_canal_precos_canal_id_fkey"
            columns: ["canal_id"]
            isOneToOne: false
            referencedRelation: "canais_venda"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produto_canal_precos_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produto_canal_precos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
        ]
      }
      produto_outros_custos: {
        Row: {
          atualizado_em: string
          categoria: string
          criado_em: string
          id: string
          insumo_id: string | null
          nome: string
          ativo: boolean
          produto_id: string
          quantidade: number | null
          restaurante_id: string
          valor_unitario: number | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          categoria?: string
          criado_em?: string
          id?: string
          insumo_id?: string | null
          nome: string
          ativo?: boolean
          produto_id: string
          quantidade?: number | null
          restaurante_id: string
          valor_unitario?: number | null
        }
        Update: {
          atualizado_em?: string
          categoria?: string
          criado_em?: string
          id?: string
          insumo_id?: string | null
          nome?: string
          ativo?: boolean
          produto_id?: string
          quantidade?: number | null
          restaurante_id?: string
          valor_unitario?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "produto_outros_custos_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produto_outros_custos_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produto_outros_custos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
        ]
      }
      produto_outros_custos_canais: {
        Row: {
          canal_id: string
          outro_custo_id: string
        }
        ComputedFields: never
        Insert: {
          canal_id: string
          outro_custo_id: string
        }
        Update: {
          canal_id?: string
          outro_custo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "produto_outros_custos_canais_canal_id_fkey"
            columns: ["canal_id"]
            isOneToOne: false
            referencedRelation: "canais_venda"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produto_outros_custos_canais_outro_custo_id_fkey"
            columns: ["outro_custo_id"]
            isOneToOne: false
            referencedRelation: "produto_outros_custos"
            referencedColumns: ["id"]
          },
        ]
      }
      produtos: {
        Row: {
          ativo: boolean
          atualizado_em: string
          categoria_id: string | null
          criado_em: string
          custo_manual: number | null
          descricao: string | null
          id: string
          meta_lucro_pct: number | null
          nome: string
          preco_praticado: number | null
          rendimento_porcoes: number
          restaurante_id: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          categoria_id?: string | null
          criado_em?: string
          custo_manual?: number | null
          descricao?: string | null
          id?: string
          meta_lucro_pct?: number | null
          nome: string
          preco_praticado?: number | null
          rendimento_porcoes?: number
          restaurante_id: string
          tipo?: string
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          categoria_id?: string | null
          criado_em?: string
          custo_manual?: number | null
          descricao?: string | null
          id?: string
          meta_lucro_pct?: number | null
          nome?: string
          preco_praticado?: number | null
          rendimento_porcoes?: number
          restaurante_id?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "produtos_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produtos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produtos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "produtos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      restaurantes: {
        Row: {
          atualizado_em: string
          cmv_meta_pct: number | null
          cnpj: string | null
          criado_em: string
          dias_alerta_insumo_desatualizado: number
          faturamento_medio_mensal: number
          id: string
          itens_por_pedido: number
          margem_min_pct: number
          meta_lucro_pct: number
          nome: string
          outros_custos_no_cmv: boolean
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          cmv_meta_pct?: number | null
          cnpj?: string | null
          criado_em?: string
          dias_alerta_insumo_desatualizado?: number
          faturamento_medio_mensal?: number
          id?: string
          itens_por_pedido?: number
          margem_min_pct?: number
          meta_lucro_pct?: number
          nome: string
        }
        Update: {
          atualizado_em?: string
          cmv_meta_pct?: number | null
          cnpj?: string | null
          criado_em?: string
          dias_alerta_insumo_desatualizado?: number
          faturamento_medio_mensal?: number
          id?: string
          itens_por_pedido?: number
          margem_min_pct?: number
          meta_lucro_pct?: number
          nome?: string
        }
        Relationships: []
      }
    }
    Views: {
      vw_cenario_itens_calc: {
        Row: {
          canal_id: string | null
          cenario_id: string | null
          cenario_item_id: string | null
          cmv: number | null
          despesas_variaveis: number | null
          margem_contribuicao: number | null
          preco: number | null
          produto_id: string | null
          produto_nome: string | null
          quantidade: number | null
          receita: number | null
          restaurante_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "cenario_itens_canal_id_fkey"
            columns: ["canal_id"]
            isOneToOne: false
            referencedRelation: "canais_venda"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cenario_itens_cenario_id_fkey"
            columns: ["cenario_id"]
            isOneToOne: false
            referencedRelation: "cenarios_projecao"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cenario_itens_cenario_id_fkey"
            columns: ["cenario_id"]
            isOneToOne: false
            referencedRelation: "vw_cenarios_resumo"
            referencedColumns: ["cenario_id"]
          },
          {
            foreignKeyName: "cenario_itens_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cenario_itens_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "vw_produtos_precificacao"
            referencedColumns: ["produto_id"]
          },
          {
            foreignKeyName: "cenario_itens_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cenario_itens_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "cenario_itens_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      vw_cenarios_resumo: {
        Row: {
          cenario_id: string | null
          cmv: number | null
          despesas_fixas: number | null
          despesas_variaveis: number | null
          lucro_estimado: number | null
          margem_contribuicao: number | null
          margem_liquida_pct: number | null
          nome: string | null
          ponto_equilibrio: number | null
          principal: boolean | null
          receita: number | null
          restaurante_id: string | null
          mc_ponderada: number | null
          margem_seguranca_pct: number | null
          receita_meta_lucro: number | null
          receita_meta_min: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "cenarios_projecao_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cenarios_projecao_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "cenarios_projecao_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      vw_dashboard_kpis: {
        Row: {
          cmv_medio_pct: number | null
          lucro_estimado_principal: number | null
          margem_media_pct: number | null
          ponto_equilibrio_principal: number | null
          produtos_abaixo_meta: number | null
          produtos_incompletos: number | null
          qtd_produtos: number | null
          restaurante_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_insumos_desatualizados: {
        Row: {
          dias_sem_atualizar: number | null
          insumo_id: string | null
          nome: string | null
          preco_atualizado_em: string | null
          restaurante_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "insumos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insumos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "insumos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      vw_insumos_variacao: {
        Row: {
          custo_anterior: number | null
          custo_unitario: number | null
          insumo_id: string | null
          nome: string | null
          preco_atualizado_em: string | null
          restaurante_id: string | null
          variacao_pct: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "insumos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insumos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "insumos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      vw_insumo_uso: {
        Row: {
          insumo_id: string | null
          n_outros: number | null
          n_preparos: number | null
          n_produtos: number | null
          outros: string | null
          preparos: string | null
          produtos: string | null
          restaurante_id: string | null
          total_usos: number | null
        }
        Relationships: []
      }
      vw_pre_preparos_custo: {
        Row: {
          custo_total: number | null
          custo_unitario: number | null
          nome: string | null
          pre_preparo_id: string | null
          rendimento_qtd: number | null
          restaurante_id: string | null
          unidade_rendimento: string | null
        }
        ComputedFields: never
        Insert: {
          custo_total?: never
          custo_unitario?: never
          nome?: string | null
          pre_preparo_id?: string | null
          rendimento_qtd?: number | null
          restaurante_id?: string | null
          unidade_rendimento?: string | null
        }
        Update: {
          custo_total?: never
          custo_unitario?: never
          nome?: string | null
          pre_preparo_id?: string | null
          rendimento_qtd?: number | null
          restaurante_id?: string | null
          unidade_rendimento?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pre_preparos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pre_preparos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "pre_preparos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      vw_preparo_uso: {
        Row: {
          n_preparos_pais: number | null
          n_produtos: number | null
          pre_preparo_id: string | null
          preparos_pais: string | null
          produtos: string | null
          restaurante_id: string | null
          total_usos: number | null
        }
        Relationships: []
      }
      vw_produtos_precificacao: {
        Row: {
          ativo: boolean | null
          categoria_id: string | null
          cmv_pct: number | null
          custo_base: number | null
          custo_final: number | null
          custo_manual: number | null
          custo_porcao: number | null
          custo_total: number | null
          desconto_max_seguro_pct: number | null
          desconto_min_pct: number | null
          df_pct: number | null
          dv_pct: number | null
          f_unitaria: number | null
          itens_sem_custo: number | null
          k_unidade: number | null
          lucro_liquido_pct: number | null
          lucro_liquido_unit: number | null
          lucro_pct: number | null
          margem_contribuicao: number | null
          margem_contribuicao_pct: number | null
          markup: number | null
          nome: string | null
          p_cmv: number | null
          preco_equilibrio: number | null
          preco_meta: number | null
          preco_minimo: number | null
          preco_praticado: number | null
          preco_sugerido: number | null
          produto_id: string | null
          qtd_itens: number | null
          rateio_fonte: string | null
          rendimento_porcoes: number | null
          restaurante_id: string | null
          soma_pct: number | null
          status: string | null
          tipo: string | null
          u_unidade: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "produtos_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produtos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "restaurantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produtos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_dashboard_kpis"
            referencedColumns: ["restaurante_id"]
          },
          {
            foreignKeyName: "produtos_restaurante_id_fkey"
            columns: ["restaurante_id"]
            isOneToOne: false
            referencedRelation: "vw_restaurante_indices"
            referencedColumns: ["restaurante_id"]
          },
        ]
      }
      vw_restaurante_indices: {
        Row: {
          df_pct: number | null
          dv_pct: number | null
          faturamento_medio_mensal: number | null
          markup_base: number | null
          meta_lucro_pct: number | null
          restaurante_id: string | null
          total_despesas_fixas: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_produto_motor: {
        Row: {
          ativo: boolean | null
          b: number | null
          c_direto: number | null
          canal_id: string | null
          canal_nome: string | null
          categoria_id: string | null
          config_invalida: boolean | null
          f_unitaria: number | null
          fixa_pct: number | null
          g: number | null
          itens_sem_custo: number | null
          k_unidade: number | null
          m: number | null
          meta_inviavel: boolean | null
          mmin: number | null
          nome: string | null
          p_cmv: number | null
          p_eq: number | null
          p_meta: number | null
          p_min: number | null
          preco_base: number | null
          preco_canal_definido: number | null
          preco_praticado: number | null
          produto_id: string | null
          qtd_itens: number | null
          rateio_fonte: string | null
          rendimento_porcoes: number | null
          restaurante_id: string | null
          t: number | null
          taxa_pct_total: number | null
          u_unidade: number | null
          v: number | null
          vende: boolean | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_produto_motor_calc: {
        Row: {
          ativo: boolean | null
          b: number | null
          c_direto: number | null
          canal_id: string | null
          canal_nome: string | null
          categoria_id: string | null
          config_invalida: boolean | null
          custo_total_no_preco: number | null
          f_unitaria: number | null
          fixa_pct: number | null
          g: number | null
          itens_sem_custo: number | null
          k_unidade: number | null
          lucro_estimado: number | null
          m: number | null
          mc: number | null
          meta_inviavel: boolean | null
          mmin: number | null
          nome: string | null
          p_cmv: number | null
          p_eq: number | null
          p_meta: number | null
          p_min: number | null
          p_sugerido: number | null
          preco_base: number | null
          preco_canal_definido: number | null
          preco_praticado: number | null
          produto_id: string | null
          qtd_itens: number | null
          rateio_fonte: string | null
          rendimento_porcoes: number | null
          restaurante_id: string | null
          t: number | null
          taxa_pct_total: number | null
          u_unidade: number | null
          v: number | null
          outros_custos_unit: number | null
          outros_custos_qtd: number | null
          outros_custos_dup: boolean | null
          pe_unidades_mes: number | null
          q_ref: number | null
          q_ref_cenario: number | null
          q_ref_implicita: number | null
          vende: boolean | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_rateio_fixas: {
        Row: {
          canal_id: string | null
          f_unitaria: number | null
          fonte: string | null
          participacao: number | null
          produto_id: string | null
          qtd_ref: number | null
          receita_ref: number | null
          restaurante_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      buscar_insumos_similares: {
        Args: { p_limite?: number; p_restaurante: string; p_texto: string }
        Returns: {
          insumo_id: string
          nome: string
          score: number
        }[]
      }
      buscar_preparos_similares: {
        Args: { p_limite?: number; p_restaurante: string; p_texto: string }
        Returns: {
          pre_preparo_id: string
          nome: string
          score: number
        }[]
      }
      confirmar_importacao_ficha: {
        Args: { p_importacao_id: string }
        Returns: Json
      }
      confirmar_importacao_nota: {
        Args: { p_importacao_id: string }
        Returns: Json
      }
      converter_quantidade: {
        Args: { p_de: string; p_para: string; p_qtd: number }
        Returns: number
      }
      criar_restaurante: { Args: { p_nome: string }; Returns: string }
      custo_total_pre_preparo: { Args: { p_id: string }; Returns: number }
      custo_unitario_pre_preparo: { Args: { p_id: string }; Returns: number }
      meus_restaurantes: { Args: Record<PropertyKey, never>; Returns: string[] }
      preco_sugerido_canal: {
        Args: { p_canal: string; p_produto: string }
        Returns: number
      }
      produtos_afetados_por_insumo: {
        Args: { p_insumo: string }
        Returns: number
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  precifica: {
    Enums: {},
  },
} as const
