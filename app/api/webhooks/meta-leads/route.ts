import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

import { isPortoAlegrePrivateForm } from '@/lib/porto-alegre-form.mjs';
import { saveRioPrivateFields } from '@/lib/rio-private';
import { mapRioPrivateFields, mapRioContact, RIO_FORM_ID, type RioQuestion } from '@/lib/rio-form';
import { supabaseAdmin } from '@/lib/supabase';
import { getVilhenaMedicineFields, VILHENA_MEDICINE_FORM_ID } from '@/lib/vilhena-medicine-form.mjs';
import { EUROPA_LEGAL_FORM_ID, mapEuropaLegalAnswers } from '@/lib/europa-legal-form.mjs';
import type { EuropaLegalQuestionDefinition } from '@/lib/europa-legal-form.mjs';
import type { LeadStatus } from '@/lib/types';
import {
  faculdadeFromUnidade,
  getUnidadeFromAccount,
  normalizeAdAccountId,
} from '@/lib/unidade-mapping';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const GRAPH_VERSION = 'v18.0';
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;

type FieldDatum = { name?: string; values?: string[] };

type LeadgenGraphResponse = {
  id?: string;
  created_time?: string;
  field_data?: FieldDatum[];
  ad_id?: string;
  ad_name?: string;
  adset_id?: string;
  adset_name?: string;
  campaign_id?: string;
  campaign_name?: string;
  form_id?: string;
  error?: { message?: string; type?: string; code?: number };
};

type WebhookChange = {
  field?: string;
  value?: {
    leadgen_id?: string;
    page_id?: string;
    form_id?: string;
    adgroup_id?: string;
    ad_id?: string;
    created_time?: number;
    ad_account_id?: string;
  };
};

type WebhookPayload = {
  object?: string;
  entry?: Array<{
    id?: string;
    changes?: WebhookChange[];
  }>;
};

function logPrefix() {
  return `[webhook-meta-leads ${new Date().toISOString()}]`;
}

function verifyMetaSignature256(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string
): boolean {
  if (!signatureHeader?.startsWith('sha256=')) {
    console.warn(logPrefix(), 'Assinatura ausente ou formato inválido');
    return false;
  }
  const receivedHex = signatureHeader.slice('sha256='.length);
  const expected = crypto.createHmac('sha256', appSecret).update(rawBody, 'utf8').digest('hex');

  try {
    const a = Buffer.from(receivedHex, 'hex');
    const b = Buffer.from(expected, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function pickField(fieldData: FieldDatum[] | undefined, keys: string[]): string | undefined {
  if (!fieldData?.length) return undefined;
  const normalizedKeys = keys.map(normalizeFieldName);
  for (const row of fieldData) {
    const n = normalizeFieldName(row.name);
    if (!normalizedKeys.includes(n)) continue;
    const v = row.values?.[0];
    if (v && v.trim()) return v.trim();
  }
  return undefined;
}

function normalizeFieldName(value: string | undefined) {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function normalizeModalidade(value: string | undefined) {
  if (!value) return null;

  const normalized = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (normalized.includes('ead') || normalized.includes('digital') || normalized.includes('online')) {
    return 'EAD';
  }
  if (normalized.includes('presencial')) {
    return 'Presencial';
  }
  if (normalized.includes('hibrid')) {
    return 'Híbrido';
  }

  return null;
}

async function fetchLeadFromGraph(leadgenId: string): Promise<LeadgenGraphResponse> {
  const token = process.env.META_ACCESS_TOKEN?.trim();
  if (!token) throw new Error('META_ACCESS_TOKEN não configurado');

  const fields = [
    'created_time',
    'id',
    'field_data',
    'ad_id',
    'ad_name',
    'adset_id',
    'adset_name',
    'campaign_id',
    'campaign_name',
    'form_id',
  ].join(',');

  const url = new URL(`${GRAPH_BASE}/${encodeURIComponent(leadgenId)}`);
  url.searchParams.set('fields', fields);
  url.searchParams.set('access_token', token);

  console.log(logPrefix(), 'Graph API: buscando leadgen', { leadgenId });

  const res = await fetch(url.toString(), { method: 'GET' });
  const json = (await res.json()) as LeadgenGraphResponse;

  if (!res.ok || json.error) {
    console.error(logPrefix(), 'Graph API erro', res.status, json.error?.code);
    throw new Error(json.error?.message ?? `Graph API HTTP ${res.status}`);
  }

  return json;
}

async function resolveAdAccountId(adId?: string): Promise<string | null> {
  if (!adId || !/^\d+$/.test(adId)) return null;
  const token = process.env.META_ACCESS_TOKEN?.trim();
  if (!token) throw new Error('META_ACCESS_TOKEN não configurado');
  const url = new URL(`${GRAPH_BASE}/${adId}`);
  url.searchParams.set('fields', 'account_id');
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`Falha ao localizar a conta do anúncio (HTTP ${response.status})`);
  const ad = await response.json() as { account_id?: string };
  return normalizeAdAccountId(ad.account_id);
}

function mapLeadRow(
  leadgenId: string,
  g: LeadgenGraphResponse,
  webhookValue?: WebhookChange['value'],
  formQuestions?: Array<EuropaLegalQuestionDefinition & RioQuestion>,
  resolvedAdAccountId?: string | null
): Record<string, unknown> {
  const fd = g.field_data;

  const nome =
    pickField(fd, [
      'full_name',
      'full name',
      'first_name',
      'first name',
      'nome',
      'nome_completo',
      'name',
      'your_name',
    ]) ??
    '—';
  const telefone =
    pickField(fd, [
      'phone_number',
      'phone number',
      'telefone',
      'whatsapp',
      'whats_app',
      'whats',
      'zap',
      'numero_de_whatsapp',
      'número_de_whatsapp',
      'numero_do_whatsapp',
      'número_do_whatsapp',
      'qual_o_seu_whatsapp?',
      'qual_seu_whatsapp?',
      'seu_whatsapp',
      'whatsapp_para_contato',
      'contato_whatsapp',
      'telefone_whatsapp',
      'mobile',
      'phone',
      'cell_phone',
    ]) ?? '—';
  const email = pickField(fd, ['email', 'e-mail', 'email_address', 'work_email']);

  const campaignName = g.campaign_name ?? undefined;
  const adName = g.ad_name ?? undefined;

  const adAccountNormalized = normalizeAdAccountId(webhookValue?.ad_account_id)
    ?? resolvedAdAccountId ?? null;

  const formId = g.form_id ?? webhookValue?.form_id;
  const portoAlegre = isPortoAlegrePrivateForm(formId);
  const rio = formId === RIO_FORM_ID || portoAlegre ? mapRioContact(fd, formQuestions) : null;
  const unidade = formId === RIO_FORM_ID
    ? 'uninassau_rio'
    : portoAlegre
    ? 'unifael_porto_alegre'
    : formId === EUROPA_LEGAL_FORM_ID
    ? 'europa_legal'
    : (g.form_id ?? webhookValue?.form_id) === VILHENA_MEDICINE_FORM_ID
    ? 'uninassau_vilhena'
    : getUnidadeFromAccount(adAccountNormalized, {
        leadgenId,
        campaign_name: campaignName,
        ad_name: adName,
      });

  console.log(logPrefix(), 'Unidade aplicada ao lead:', {
    unidade,
    faculdadeDerivada: faculdadeFromUnidade(unidade),
  });

  const faculdade = faculdadeFromUnidade(unidade);

  const curso = pickField(fd, [
    'curso',
    'course',
    'program',
    'which_program',
    'area',
    'qual_o_seu_curso_de_interesse?',
    'qual_seu_curso_de_interesse?',
    'qual_seu_curso_de_interesse?_',
  ]);
  const modalidadeRaw = pickField(fd, [
    'modalidade',
    'formato',
    'qual_o_melhor_formato_para_você?',
    'qual_o_melhor_formato_para_voce?',
    'qual_melhor_formato_para_voce?',
    'qual_modalidade_você_prefere?',
    'qual_modalidade_voce_prefere?',
  ]);
  const medico = pickField(fd, [
    'voce_e_medico_a',
    'você_é_medico(a)?',
    'você_é_médico(a)?',
    'voce_e_medico?',
    'você_é_médico?',
    'você_é_medico?',
    'voce_e_médico?',
    'e_medico?',
    'é_médico?',
    'medico',
    'médico',
  ]);

  const medicine = getVilhenaMedicineFields(g.form_id ?? webhookValue?.form_id, fd);

  const dataSub =
    g.created_time && !Number.isNaN(Date.parse(g.created_time))
      ? new Date(g.created_time).toISOString()
      : new Date().toISOString();

  const now = new Date().toISOString();
  const status: LeadStatus = 'novo';

  return {
    ...(unidade === 'europa_legal' ? { europa_legal_respostas: mapEuropaLegalAnswers(fd, formQuestions) } : {}),
    meta_lead_id: String(leadgenId),
    nome: rio?.nome ?? nome,
    telefone: rio?.telefone ?? telefone,
    email: rio?.email ?? email ?? null,
    curso: medicine ? medicine.curso : rio?.curso ?? curso ?? null,
    modalidade: medicine ? medicine.modalidade : normalizeModalidade(modalidadeRaw),
    medico: medico ?? null,
    faculdade,
    unidade,
    status,
    campanha_nome: campaignName ?? adName ?? null,
    meta_form_id: g.form_id ?? webhookValue?.form_id ?? null,
    meta_ad_id: g.ad_id != null ? String(g.ad_id) : null,
    meta_campaign_id: g.campaign_id != null ? String(g.campaign_id) : null,
    ad_account_id: adAccountNormalized,
    data_submissao: dataSub,
    updated_at: now,
  };
}

/**
 * GET — verificação do webhook (Meta envia hub.mode, hub.verify_token, hub.challenge).
 */
export async function GET(req: NextRequest) {
  const mode = req.nextUrl.searchParams.get('hub.mode');
  const token = req.nextUrl.searchParams.get('hub.verify_token');
  const challenge = req.nextUrl.searchParams.get('hub.challenge');

  const expected = process.env.META_WEBHOOK_VERIFY_TOKEN?.trim();

  console.log(logPrefix(), 'GET verificação', {
    mode,
    tokenMatch: Boolean(expected && token === expected),
    hasChallenge: Boolean(challenge),
  });

  if (mode === 'subscribe' && challenge && expected && token === expected) {
    return new NextResponse(challenge, { status: 200 });
  }

  return new NextResponse('Forbidden', { status: 403 });
}

/**
 * POST — recebe notificações leadgen, valida assinatura, busca lead no Graph e persiste.
 */
export async function POST(req: NextRequest) {
  const appSecret = process.env.META_APP_SECRET?.trim();
  if (!appSecret) {
    console.error(logPrefix(), 'META_APP_SECRET ausente');
    return NextResponse.json({ error: 'Servidor mal configurado' }, { status: 500 });
  }

  let rawBody: string;
  try {
    rawBody = await req.text();
  } catch (e) {
    console.error(logPrefix(), 'Falha ao ler body', e);
    return NextResponse.json({ error: 'Body inválido' }, { status: 400 });
  }

  const sig = req.headers.get('x-hub-signature-256');
  if (!verifyMetaSignature256(rawBody, sig, appSecret)) {
    console.warn(logPrefix(), 'Assinatura inválida');
    return NextResponse.json({ error: 'Invalid signature' }, { status: 403 });
  }

  let payload: WebhookPayload;
  try {
    payload = JSON.parse(rawBody) as WebhookPayload;
  } catch (e) {
    console.error(logPrefix(), 'JSON inválido', e);
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const results: Array<{ leadgen_id: string; ok: boolean; detail?: string }> = [];

  try {
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        if (change.field !== 'leadgen') {
          console.log(logPrefix(), 'Ignorando field', change.field);
          continue;
        }

        console.log(logPrefix(), 'Payload leadgen (value)', change.value ?? null);

        const leadgenId = change.value?.leadgen_id;
        if (!leadgenId) {
          console.warn(logPrefix(), 'leadgen_id ausente em change.value', change.value);
          results.push({ leadgen_id: 'unknown', ok: false, detail: 'missing leadgen_id' });
          continue;
        }

        try {
          const graphLead = await fetchLeadFromGraph(leadgenId);
          let formQuestions: Array<EuropaLegalQuestionDefinition & RioQuestion> | undefined;
          const formId = graphLead.form_id ?? change.value?.form_id;
          if (formId === EUROPA_LEGAL_FORM_ID || formId === RIO_FORM_ID || isPortoAlegrePrivateForm(formId)) {
            const formUrl = new URL(`${GRAPH_BASE}/${formId}`);
            formUrl.searchParams.set('fields', 'questions');
            const response = await fetch(formUrl.toString(), {
              headers: { Authorization: `Bearer ${process.env.META_ACCESS_TOKEN?.trim()}` },
            });
            const form = await response.json();
            if (!response.ok || form.error) {
              throw new Error(form.error?.message ?? 'Falha ao consultar as perguntas do formulário');
            }
            formQuestions = form.questions;
          }
          const knownForm = formId === EUROPA_LEGAL_FORM_ID || formId === RIO_FORM_ID
            || formId === VILHENA_MEDICINE_FORM_ID || isPortoAlegrePrivateForm(formId);
          const accountId = knownForm || normalizeAdAccountId(change.value?.ad_account_id)
            ? null
            : await resolveAdAccountId(graphLead.ad_id ?? change.value?.ad_id);
          const row = mapLeadRow(leadgenId, graphLead, change.value, formQuestions, accountId);

          console.log(logPrefix(), 'Salvar leads_meta', {
            meta_lead_id: row.meta_lead_id,
                  faculdade: row.faculdade,
            unidade: row.unidade,
            ad_account_id: row.ad_account_id,
          });

          const { data: existingLead, error: existingError } = await supabaseAdmin
            .from('leads_meta')
            .select('meta_lead_id')
            .eq('meta_lead_id', String(row.meta_lead_id))
            .maybeSingle();

          if (existingError) {
            throw existingError;
          }

          let error = null;

          if (existingLead) {
            const {
              meta_lead_id: _metaLeadId,
              status: _status,
              updated_at: _updatedAt,
              ...sourcePayload
            } = row;

            const updateResult = await supabaseAdmin
              .from('leads_meta')
              .update(sourcePayload)
              .eq('meta_lead_id', String(row.meta_lead_id));

            error = updateResult.error;
          } else {
            const insertResult = await supabaseAdmin.from('leads_meta').insert(row);
            error = insertResult.error;
          }

          if (error) {
            console.error(logPrefix(), 'Supabase salvar lead erro', error);
            results.push({ leadgen_id: leadgenId, ok: false, detail: error.message });
          } else {
            if (formId === RIO_FORM_ID || isPortoAlegrePrivateForm(formId)) {
              await saveRioPrivateFields([{
                meta_lead_id: String(leadgenId),
                ...mapRioPrivateFields(graphLead.field_data, formQuestions),
              }], formId === RIO_FORM_ID ? 'rio' : 'porto-alegre');
            }
            results.push({ leadgen_id: leadgenId, ok: true });
          }
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          console.error(logPrefix(), 'Erro processando leadgen', leadgenId, msg);
          results.push({ leadgen_id: leadgenId, ok: false, detail: msg });
        }
      }
    }

    const allOk = results.every((r) => r.ok);

    console.log(logPrefix(), 'Processamento concluído', { results });

    return NextResponse.json(
      { ok: allOk, processed: results },
      { status: allOk ? 200 : 503 }
    );
  } catch (e) {
    console.error(logPrefix(), 'Erro não tratado', e);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
