export const RIO_FORM_ID = '2143801596244364';

export type RioQuestion = { key?: string; label?: string; type?: string };
type Field = { name?: string; values?: string[] };

function normalize(value?: string) {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

function rioReader(fields: Field[] = [], questions: RioQuestion[] = []) {
  return function read(labels: string[], types: string[] = []) {
    const aliases = new Set(labels.map(normalize));
    for (const q of questions) {
      if (aliases.has(normalize(q.label)) || types.includes(q.type ?? '')) {
        if (q.key) aliases.add(normalize(q.key));
      }
    }
    return fields.find((field) => aliases.has(normalize(field.name)))?.values?.[0]?.trim() || undefined;
  };
}

export function mapRioContact(fields: Field[] = [], questions: RioQuestion[] = []) {
  const read = rioReader(fields, questions);
  return {
    nome: read(['nome completo', 'full_name'], ['FULL_NAME']),
    telefone: read(['número de WhatsApp', 'whatsapp_number', 'phone_number'], ['WHATSAPP_NUMBER', 'PHONE', 'PHONE_OTP', 'USER_PROVIDED_PHONE_NUMBER']),
    email: read(['email', 'e-mail', 'email_address'], ['EMAIL']),
    curso: read(['Qual o seu curso de interesse?', 'Qual é o seu curso de interesse?', 'curso']),
  };
}


export function mapRioPrivateFields(fields?: Field[], questions?: RioQuestion[]) {
  const read = rioReader(fields, questions);
  return {
    cpf: read(['CPF', 'CPF (Brazil)', 'CPF (Brazil) (Opcional)', 'id_cpf'], ['ID_CPF']) ?? null,
    endereco: read(['endereço', 'street_address', 'address'], ['STREET_ADDRESS']) ?? null,
    nascimento: read(['data de nascimento', 'date_of_birth', 'dob'], ['DOB']) ?? null,
  };
}
