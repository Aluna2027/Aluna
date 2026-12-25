import { boundedFetch } from './mobile-fetch';

export async function uploadContributionEvidence(form: FormData) {
  if (!navigator.onLine) throw new Error('Reconnect before uploading evidence.');
  const send = boundedFetch(window.fetch.bind(window));
  try {
    const response = await send('/api/pr43/evidence', { method: 'POST', body: form });
    if (response.ok) return;
    const result = await response.json().catch(() => null);
    if (typeof result?.error === 'string') throw new Error(result.error);
  } catch (error) {
    if (error instanceof Error && error.name !== 'AbortError' && !(error instanceof TypeError)) throw error;
  }
  throw new Error('Evidence could not be confirmed. Reconnect and retry the same file.');
}
