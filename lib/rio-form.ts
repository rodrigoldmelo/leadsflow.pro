export const RIO_FORM_ID = '2143801596244364';

export type RioQuestion = { key?: string; label?: string; type?: string };
type Field = { name?: string; values?: string[] };

function normalize(value?: string) {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

export function mapRioContact(fields: Field[] = [], questions: RioQuestion[] = []) {
  function read(labels: string[], types: string[] = []) {
    const aliases = new Set(labels.map(normalize));
    for (const q of questions) {
      if (aliases.has(normalize(q.label)) || types.includes(q.type ?? '')) {
        if (q.key) aliases.add(normalize(q.key));
      }
    }
    return fields.find((field) => aliases.has(normalize(field.name)))?.values?.[0]?.trim() || undefined;
  }

  return {
    nome: read(['nome completo', 'full_name'], ['FULL_NAME']),
    telefone: read(['número de WhatsApp', 'whatsapp_number', 'phone_number'], ['WHATSAPP_NUMBER', 'PHONE', 'PHONE_OTP', 'USER_PROVIDED_PHONE_NUMBER']),
    email: read(['email', 'e-mail', 'email_address'], ['EMAIL']),
    curso: read(['Qual o seu curso de interesse?', 'Qual é o seu curso de interesse?', 'curso']),
  };
}
