import { NextRequest, NextResponse } from 'next/server';
import { RIO_COOKIE, readRioSession } from '@/lib/rio-private';
import { RIO_FORM_ID } from '@/lib/rio-form';
import { supabaseAdmin } from '@/lib/supabase';

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const userId = readRioSession(req.cookies.get(RIO_COOKIE)?.value);
  if (!userId) return reply({ error: 'Entre novamente na conta do Rio para ver estes dados.' }, 401);
  const { data: account, error: authError } = await supabaseAdmin.from('users_faculdades').select('id')
    .eq('id', userId).eq('email', 'rio@uninassau.com').eq('ativo', true).eq('unidade', 'uninassau_rio').maybeSingle();
  if (authError || !account) return reply({ error: 'Acesso indisponível.' }, 403);
  const { id } = await ctx.params;
  const { data: lead, error: leadError } = await supabaseAdmin.from('leads_meta').select('meta_lead_id')
    .eq('id', id).eq('unidade', 'uninassau_rio').eq('meta_form_id', RIO_FORM_ID).maybeSingle();
  if (leadError || !lead) return reply({ error: 'Lead não encontrado.' }, 404);
  const { data, error } = await supabaseAdmin.from('rio_formulario_privado').select('cpf,endereco,nascimento')
    .eq('meta_lead_id', String(lead.meta_lead_id)).maybeSingle();
  return error ? reply({ error: 'Não foi possível carregar as respostas.' }, 503) : reply({ respostas: data });
}
