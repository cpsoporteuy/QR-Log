import { UrlSafetyReport } from '../types/qr';

export async function checkUrlSafety(
  url: string,
  signal?: AbortSignal,
): Promise<UrlSafetyReport> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 9000);

  const onExternalAbort = () => controller.abort();
  signal?.addEventListener('abort', onExternalAbort);

  try {
    const response = await fetch('/api/check-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error('Error de verificación');
    }

    const data = (await response.json()) as UrlSafetyReport;
    return data;
  } catch {
    return {
      verdict: 'unknown',
      summary: 'No fue posible consultar las bases abiertas en este momento.',
      checkedSources: [],
      warnings: [],
      checkedAt: Date.now(),
    };
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}
