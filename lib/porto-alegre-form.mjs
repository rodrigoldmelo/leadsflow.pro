const PORTO_ALEGRE_PRIVATE_FORM_IDS = new Set(['1130346776541594']);

/** @param {string | undefined} formId */
export function isPortoAlegrePrivateForm(formId) {
  return typeof formId === 'string' && PORTO_ALEGRE_PRIVATE_FORM_IDS.has(formId);
}
