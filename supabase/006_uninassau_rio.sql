-- Habilita a unidade UNINASSAU Rio. O login é provisionado separadamente.
BEGIN;
DO $migration$
DECLARE
  item record;
  regra text;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('leads_meta', 'leads_meta_unidade_chk'),
    ('users_faculdades', 'users_faculdades_unidade_chk')
  ) AS regras(tabela, restricao)
  LOOP
    SELECT pg_get_expr(conbin, conrelid) INTO regra
    FROM pg_constraint
    WHERE conrelid = format('public.%I', item.tabela)::regclass
      AND conname = item.restricao;

    IF regra IS NULL THEN
      RAISE EXCEPTION 'Restrição ausente: %', item.restricao;
    END IF;

    IF position('uninassau_rio' IN regra) = 0 THEN
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', item.tabela, item.restricao);
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK ((%s) OR unidade = %L)',
        item.tabela, item.restricao, regra, 'uninassau_rio'
      );
    END IF;
  END LOOP;
END;
$migration$;
COMMIT;
