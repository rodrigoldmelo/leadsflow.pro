-- Rode no SQL Editor após publicar a alteração. Guarde a nova senha retornada.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS public.porto_alegre_formulario_privado (
  meta_lead_id text PRIMARY KEY,
  cpf text,
  endereco text,
  nascimento text
);
CREATE TABLE IF NOT EXISTS public.porto_alegre_credencial_privada (
  usuario_id text PRIMARY KEY,
  senha_hash text NOT NULL
);
ALTER TABLE public.porto_alegre_formulario_privado ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.porto_alegre_credencial_privada ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.porto_alegre_formulario_privado, public.porto_alegre_credencial_privada FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.porto_alegre_formulario_privado TO service_role;

CREATE OR REPLACE FUNCTION public.porto_alegre_autenticar(p_senha text)
RETURNS TABLE(id text, email text, faculdade text, unidade text, nome_completo text)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, extensions AS $fn$
  SELECT u.id::text, u.email::text, u.faculdade::text, u.unidade::text, u.nome_completo::text
  FROM public.users_faculdades AS u
  JOIN public.porto_alegre_credencial_privada AS c ON c.usuario_id = u.id::text
  WHERE u.email = 'portoalegre@unifael.com'
    AND u.ativo IS TRUE AND u.unidade = 'unifael_porto_alegre'
    AND octet_length(p_senha) BETWEEN 1 AND 72
    AND c.senha_hash = extensions.crypt(p_senha, c.senha_hash);
$fn$;
REVOKE ALL ON FUNCTION public.porto_alegre_autenticar(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.porto_alegre_autenticar(text) TO service_role;
COMMIT;

WITH credencial AS MATERIALIZED (
  SELECT id, encode(extensions.gen_random_bytes(18), 'hex') AS senha
  FROM public.users_faculdades
  WHERE email = 'portoalegre@unifael.com' AND unidade = 'unifael_porto_alegre' AND ativo IS TRUE
), nova AS (
  INSERT INTO public.porto_alegre_credencial_privada (usuario_id, senha_hash)
  SELECT id::text, extensions.crypt(senha, extensions.gen_salt('bf', 10)) FROM credencial
  ON CONFLICT (usuario_id) DO NOTHING RETURNING usuario_id
)
UPDATE public.users_faculdades u
SET password_hash = 'porto-alegre-login-privado:' || encode(extensions.gen_random_bytes(32), 'hex')
FROM credencial c JOIN nova n ON c.id::text = n.usuario_id
WHERE u.id = c.id
RETURNING u.email, c.senha AS nova_senha;
