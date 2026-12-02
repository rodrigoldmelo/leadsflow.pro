import test from 'node:test';
import assert from 'node:assert/strict';
import { EUROPA_LEGAL_QUESTIONS, mapEuropaLegalAnswers } from '../lib/europa-legal-form.mjs';

test('Preserva as seis respostas sem usar os dados de contato como qualificação', () => {
  const answers = ['Abaixo de 2.500 €', 'Não trabalho remoto / meu trabalho é presencial', '3 meses ou mais', 'Brasil', 'Não pretendo me mudar agora', 'Sim, tenho formação superior'];
  const fields = EUROPA_LEGAL_QUESTIONS.map((q, i) => ({name: q.label, values: [answers[i]]}));
  fields.push({name: 'email', values: ['teste@example.invalid']});
  assert.deepEqual(Object.values(mapEuropaLegalAnswers(fields)), answers);
});
test('Aceita chaves normalizadas pela Meta e acentos', () => {
  assert.equal(mapEuropaLegalAnswers([{name: 'como_é_o_seu_trabalho_hoje?', values: [' Remoto ']}]).situacao_trabalho, 'Remoto');
});
test('Campos ausentes permanecem vazios e perguntas extras não são confundidas', () => {
  assert.deepEqual(Object.values(mapEuropaLegalAnswers([{name: 'curso', values: ['Medicina']}])) , Array(6).fill(null));
});

test('Relaciona chaves internas da Meta com o texto original das seis perguntas', () => {
  const answers = ['2500 a 3500', 'Remoto', 'Mais de 3 meses', 'Brasil', 'Em 6 meses', 'Sim'];
  const definitions = EUROPA_LEGAL_QUESTIONS.map((q, i) => ({key: `custom_question_${i}`, label: q.label}));
  const fields = definitions.map((q, i) => ({name: q.key, values: [answers[i]]}));
  assert.deepEqual(Object.values(mapEuropaLegalAnswers(fields, definitions)), answers);
});
