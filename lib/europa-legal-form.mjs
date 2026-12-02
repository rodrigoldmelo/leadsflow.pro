export const EUROPA_LEGAL_FORM_ID = '1703779678204926';
export const EUROPA_LEGAL_ACCOUNT_ID = '1166826220644175';

export const EUROPA_LEGAL_QUESTIONS = [
  { key: 'renda_mensal', shortLabel: 'Renda mensal', label: 'Qual é a sua renda mensal atual (do trabalho ou da atividade profissional)?' },
  { key: 'situacao_trabalho', shortLabel: 'Situação de trabalho', label: 'Como é o seu trabalho hoje?' },
  { key: 'tempo_relacao_trabalho', shortLabel: 'Tempo na relação de trabalho', label: 'Há quanto tempo existe essa relação de trabalho (empresa ou clientes)?' },
  { key: 'pais_residencia', shortLabel: 'País de residência', label: 'Onde você mora hoje?' },
  { key: 'previsao_mudanca', shortLabel: 'Previsão de mudança', label: 'Quando você pretende se mudar para a Espanha?' },
  { key: 'formacao_experiencia', shortLabel: 'Formação ou experiência', label: 'Você tem formação superior (universidade, formação profissional ou escola de negócios) ou pelo menos 3 anos de experiência na função?' },
];

// Rótulos de exibição para os códigos já importados antes da leitura das opções da Meta.
const LEGACY_OPTIONS = {
  renda_mensal: {
    abaixo_2500: 'Abaixo de 2.500 €',
    entre_2500_2850: 'Entre 2.500 € e 2.850 €',
    a_partir_2850: 'A partir de 2.850 €',
  },
  situacao_trabalho: {
    nao_remoto: 'Não trabalho remoto / meu trabalho é presencial',
    autonomo_fora: 'Autônomo com clientes fora da Espanha',
    remoto_contrato_fora: 'Trabalho remoto com contrato fora da Espanha',
    remoto_na_espanha: 'Trabalho remoto na Espanha',
  },
  tempo_relacao_trabalho: {
    '3_ou_mais': '3 meses ou mais',
    menos_3: 'Menos de 3 meses',
    vou_comecar: 'Ainda vou começar',
  },
  pais_residencia: {
    brasil: 'Brasil',
    europa_fora_es: 'Europa, fora da Espanha',
    ja_espanha: 'Já moro na Espanha',
    latam: 'Outro país da América Latina',
  },
  previsao_mudanca: {
    '3_meses': 'Em 3 meses',
    '6_12': 'Entre 6 e 12 meses',
    nao_pretendo: 'Não pretendo me mudar agora',
    sem_data: 'Ainda sem data',
  },
  formacao_experiencia: {
    ambos: 'Tenho formação superior e experiência na função',
    experiencia: 'Tenho pelo menos 3 anos de experiência na função',
    formacao: 'Sim, tenho formação superior',
    nenhum: 'Nenhuma das opções',
  },
};

/**
 * @typedef {{key?: string, label?: string, options?: Array<{key?: string, value?: string}>}} EuropaLegalQuestionDefinition
 */

/**
 * @param {string} key
 * @param {string | null | undefined} value
 * @returns {string | null}
 */
export function formatEuropaLegalAnswer(key, value) {
  if (!value?.trim()) return null;
  /** @type {Record<string, Record<string, string>>} */
  const labels = LEGACY_OPTIONS;
  return value.split('; ').map((entry) => {
    const options = Object.hasOwn(labels, key) ? labels[key] : undefined;
    return options && Object.hasOwn(options, entry) ? options[entry] : entry;
  }).join('; ');
}

/** @param {string | undefined} value */
function normalize(value) {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

/**
 * Usa o texto da opção quando a Meta fornece a definição do formulário.
 * @param {Array<{name?: string, values?: string[]}> | undefined} fields
 * @param {EuropaLegalQuestionDefinition[] | undefined} [questions]
 * @returns {Record<string, string | null>}
 */
export function mapEuropaLegalAnswers(fields, questions) {
  return Object.fromEntries(EUROPA_LEGAL_QUESTIONS.map((question) => {
    const definition = (questions ?? []).find((item) => normalize(item.label) === normalize(question.label));
    const names = [question.label, definition?.key].filter(Boolean).map(normalize);
    const field = (fields ?? []).find((item) => names.includes(normalize(item.name)));
    const values = (field?.values ?? []).map((v) => v.trim()).filter(Boolean).map((value) =>
      definition?.options?.find((option) => option.key === value)?.value?.trim() || value
    );
    return [question.key, values.length ? values.join('; ') : null];
  }));
}
