export const EUROPA_LEGAL_FORM_ID = '1703779678204926';
export const EUROPA_LEGAL_ACCOUNT_ID = '1166826220644175';

export const EUROPA_LEGAL_QUESTIONS = [
  { key: 'renda_mensal', label: 'Qual é a sua renda mensal atual (do trabalho ou da atividade profissional)?' },
  { key: 'situacao_trabalho', label: 'Como é o seu trabalho hoje?' },
  { key: 'tempo_relacao_trabalho', label: 'Há quanto tempo existe essa relação de trabalho (empresa ou clientes)?' },
  { key: 'pais_residencia', label: 'Onde você mora hoje?' },
  { key: 'previsao_mudanca', label: 'Quando você pretende se mudar para a Espanha?' },
  { key: 'formacao_experiencia', label: 'Você tem formação superior (universidade, formação profissional ou escola de negócios) ou pelo menos 3 anos de experiência na função?' },
];

/** @param {string | undefined} value */
function normalize(value) {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

/**
 * Preserva respostas literais, inclusive negativas; não classifica elegibilidade.
 * @param {Array<{name?: string, values?: string[]}> | undefined} fields
 * @param {Array<{key?: string, label?: string}> | undefined} [questions]
 * @returns {Record<string, string | null>}
 */
export function mapEuropaLegalAnswers(fields, questions) {
  return Object.fromEntries(EUROPA_LEGAL_QUESTIONS.map((question) => {
    const definition = (questions ?? []).find((item) => normalize(item.label) === normalize(question.label));
    const names = [question.label, definition?.key].filter(Boolean).map(normalize);
    const field = (fields ?? []).find((item) => names.includes(normalize(item.name)));
    const values = (field?.values ?? []).map((v) => v.trim()).filter(Boolean);
    return [question.key, values.length ? values.join('; ') : null];
  }));
}
