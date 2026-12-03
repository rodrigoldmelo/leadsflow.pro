import { createHmac, timingSafeEqual } from 'node:crypto';
import { supabaseAdmin } from '@/lib/supabase';
import { mapRioPrivateFields } from '@/lib/rio-form';

export const RIO_COOKIE = 'lf_rio_private';
export const RIO_SESSION_SECONDS = 30 * 60;

function sign(payload: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('Chave de sessão indisponível');
  return createHmac('sha256', key).update('leadsflow:rio:v1:' + payload).digest('base64url');
}

export function createRioSession(userId: string) {
  const payload = Buffer.from(JSON.stringify({ userId, expires: Date.now() + RIO_SESSION_SECONDS * 1000 })).toString('base64url');
  return payload + '.' + sign(payload);
}

export function readRioSession(session?: string): string | null {
  if (!session || session.length > 512) return null;
  const [payload, signature, extra] = session.split('.');
  if (!payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload));
  const supplied = Buffer.from(signature);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;
  try {
    const { userId, expires } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof userId === 'string' && typeof expires === 'number' && expires > Date.now() ? userId : null;
  } catch {
    return null;
  }
}

export async function saveRioPrivateFields(rows: Array<{ meta_lead_id: string } & ReturnType<typeof mapRioPrivateFields>>) {
  const answered = rows.filter((row) => row.cpf || row.endereco || row.nascimento);
  if (!answered.length) return;
  const { error } = await supabaseAdmin.from('rio_formulario_privado').upsert(answered);
  if (error) throw new Error('Falha ao salvar os campos protegidos do formulário do Rio.');
}
