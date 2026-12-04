import { NextRequest, NextResponse } from 'next/server';
import { PORTO_ALEGRE_COOKIE, readRioSession } from '@/lib/rio-private';
import { isPortoAlegrePrivateForm } from '@/lib/porto-alegre-form.mjs';
import { supabaseAdmin } from '@/lib/supabase';

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const userId = readRioSession(req.cookies.get(PORTO_ALEGRE_COOKIE)?.value, 'porto-alegre');
  if (!userId) return reply({ error: 'Entre novamente na conta de Porto Alegre para ver estes dados.' }, 401);
  const { data: account, error: authError } = await supabaseAdmin.from('users_faculdades').select('id')
    .eq('id', userId).eq('email', 'portoalegre@unifael.com').eq('ativo', true).eq('unidade', 'unifael_porto_alegre').maybeSingle();
  if (authError || !account) return reply({ error: 'Acesso indisponível.' }, 403);
  const { id } = await ctx.params;
  const { data: lead, error: leadError } = await supabaseAdmin.from('leads_meta').select('meta_lead_id,meta_form_id')
    .eq('id', id).eq('unidade', 'unifael_porto_alegre').maybeSingle();
  if (leadError || !lead) return reply({ error: 'Lead não encontrado.' }, 404);
  if (!isPortoAlegrePrivateForm(lead.meta_form_id ?? undefined)) return reply({ respostas: null });
  const { data, error } = await supabaseAdmin.from('porto_alegre_formulario_privado').select('cpf,endereco,nascimento')
    .eq('meta_lead_id', String(lead.meta_lead_id)).maybeSingle();
  return error ? reply({ error: 'Não foi possível carregar as respostas.' }, 503) : reply({ respostas: data });
}
