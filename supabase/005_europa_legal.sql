-- Executar no SQL Editor do Supabase do LeadsFlow antes de publicar a integração.
-- Não altera credenciais existentes nem atribui leads de outros clientes.
BEGIN;

ALTER TABLE public.leads_meta
  ADD COLUMN IF NOT EXISTS europa_legal_respostas jsonb;

DO $migration$
DECLARE
  item record;
  regra_anterior text;
BEGIN
  FOR item IN
    SELECT * FROM (VALUES
      ('leads_meta', 'leads_meta_unidade_chk', 'unidade'),
      ('leads_meta', 'leads_meta_faculdade_check', 'faculdade'),
      ('users_faculdades', 'users_faculdades_unidade_chk', 'unidade'),
      ('users_faculdades', 'users_faculdades_faculdade_check', 'faculdade')
    ) AS regras(tabela, restricao, coluna)
  LOOP
    SELECT pg_get_expr(conbin, conrelid) INTO regra_anterior
    FROM pg_constraint
    WHERE conrelid = format('public.%I', item.tabela)::regclass
      AND conname = item.restricao;

    IF regra_anterior IS NULL THEN
      RAISE EXCEPTION 'Restrição esperada ausente: %. Nenhuma alteração será aplicada.', item.restricao;
    END IF;
    IF position('europa_legal' IN regra_anterior) = 0 THEN
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', item.tabela, item.restricao);
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK ((%s) OR %I = %L)',
        item.tabela, item.restricao, regra_anterior, item.coluna, 'europa_legal'
      );
    END IF;
  END LOOP;
END;
$migration$;

COMMENT ON COLUMN public.leads_meta.europa_legal_respostas IS
  'Respostas de qualificação do formulário Meta da Europa Legal, preservadas como texto.';

COMMIT;

-- Cria o acesso solicitado, com senha inicial aleatória exibida apenas neste resultado.
-- Guarde a senha retornada. Reexecutar o script NÃO troca senha de conta existente.
WITH novo_acesso AS (
  INSERT INTO public.users_faculdades
    (email, ativo, faculdade, unidade, nome_completo, password_hash)
  VALUES (
    'michelli@europalegal.com', true, 'europa_legal', 'europa_legal',
    'Michelli — Europa Legal', replace(gen_random_uuid()::text, '-', '')
  )
  ON CONFLICT (email) DO NOTHING
  RETURNING email, password_hash AS senha_inicial
)
SELECT email, senha_inicial FROM novo_acesso;
