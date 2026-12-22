import express from 'express';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type SourceStatus = 'clean' | 'flagged' | 'unavailable';
type Verdict = 'safe' | 'warning' | 'danger' | 'unknown';

interface CheckedSource {
  id: 'cloudflare' | 'openphish';
  name: string;
  status: SourceStatus;
  detail: string;
}

interface SecurityWarning {
  level: 'safe' | 'warning' | 'danger';
  title: string;
  detail: string;
}

interface FeedCache {
  urls: Set<string>;
  hosts: Set<string>;
  fetchedAt: number;
  ready: boolean;
  inflight: Promise<void> | null;
}

const FEED_TTL_MS = 30 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 4500;
const MAX_FEED_BYTES = 8 * 1024 * 1024;

const openPhishCache: FeedCache = {
  urls: new Set(),
  hosts: new Set(),
  fetchedAt: 0,
  ready: false,
  inflight: null,
};

const SHORTENER_DOMAINS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'is.gd',
  'buff.ly',
  'rebrand.ly',
  'cutt.ly',
  'shorturl.at',
  'tiny.cc',
  'rb.gy',
  'qr.io',
  'qrco.de',
  'lnkd.in',
  'ift.tt',
  's.id',
  'clk.sh',
  'bl.ink',
]);

function normalizeUrlKey(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    u.hash = '';
    const pathname = u.pathname.replace(/\/+$/, '') || '';
    return `${u.protocol}//${u.hostname.toLowerCase()}${pathname}${u.search}`;
  } catch {
    return rawUrl.trim().toLowerCase().replace(/\/+$/, '');
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs: number): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'QRlog-SafetyCheck/1.0' },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const text = await response.text();
    if (text.length > MAX_FEED_BYTES) {
      return text.slice(0, MAX_FEED_BYTES);
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}

function parseUrlFeedIntoCache(text: string, cache: FeedCache): void {
  const urls = new Set<string>();
  const hosts = new Set<string>();
  const lines = text.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) continue;
    urls.add(normalizeUrlKey(trimmed));
    try {
      const parsed = new URL(trimmed);
      const h = parsed.hostname.toLowerCase().replace(/^www\./, '');
      if (h) hosts.add(h);
    } catch {
      // Skip malformed line
    }
  }

  cache.urls = urls;
  cache.hosts = hosts;
  cache.fetchedAt = Date.now();
  cache.ready = urls.size > 0;
}

async function refreshOpenPhish(): Promise<void> {
  if (openPhishCache.inflight) return openPhishCache.inflight;
  if (openPhishCache.ready && Date.now() - openPhishCache.fetchedAt < FEED_TTL_MS) {
    return;
  }

  openPhishCache.inflight = (async () => {
    const sources = [
      'https://raw.githubusercontent.com/openphish/public_feed/main/feed.txt',
      'https://openphish.com/feed.txt',
    ];
    for (const src of sources) {
      try {
        const text = await fetchTextWithTimeout(src, 6000);
        parseUrlFeedIntoCache(text, openPhishCache);
        if (openPhishCache.ready) break;
      } catch {
        // Try next mirror
      }
    }
  })().finally(() => {
    openPhishCache.inflight = null;
  });

  return openPhishCache.inflight;
}

interface CloudflareDnsAnswer {
  data?: string;
}

interface CloudflareDnsResponse {
  Status?: number;
  Answer?: CloudflareDnsAnswer[];
  Comment?: string | string[];
}

async function checkCloudflareSecurityDns(hostname: string): Promise<CheckedSource> {
  const name = 'Cloudflare Security DNS';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const dnsUrl = `https://security.cloudflare-dns.com/dns-query?name=${encodeURIComponent(
      hostname,
    )}&type=A`;
    const response = await fetch(dnsUrl, {
      signal: controller.signal,
      headers: { Accept: 'application/dns-json' },
    });

    if (!response.ok) {
      return {
        id: 'cloudflare',
        name,
        status: 'unavailable',
        detail: 'No respondió en este momento.',
      };
    }

    const data = (await response.json()) as CloudflareDnsResponse;
    const answers = Array.isArray(data.Answer) ? data.Answer : [];
    const comments = Array.isArray(data.Comment)
      ? data.Comment.join(' ')
      : typeof data.Comment === 'string'
        ? data.Comment
        : '';

    const blockedByZeroIp = answers.some(
      (a) => a.data === '0.0.0.0' || a.data === '::',
    );
    const blockedByComment =
      /blocked|malware|phishing|censored|ede\s*16|ede\s*17/i.test(comments);

    if (blockedByZeroIp || blockedByComment) {
      return {
        id: 'cloudflare',
        name,
        status: 'flagged',
        detail: 'Dominio bloqueado por riesgo de phishing o malware.',
      };
    }

    return {
      id: 'cloudflare',
      name,
      status: 'clean',
      detail: 'Sin bloqueos de malware ni phishing.',
    };
  } catch {
    return {
      id: 'cloudflare',
      name,
      status: 'unavailable',
      detail: 'No se pudo consultar en este momento.',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function checkFeed(
  cache: FeedCache,
  refreshFn: () => Promise<void>,
  id: 'openphish',
  name: string,
  normalizedUrl: string,
  normalizedHost: string,
  threatLabel: string,
): Promise<CheckedSource> {
  if (!cache.ready || Date.now() - cache.fetchedAt >= FEED_TTL_MS) {
    await refreshFn();
  }

  if (!cache.ready) {
    return {
      id,
      name,
      status: 'unavailable',
      detail: 'Lista abierta no disponible temporalmente.',
    };
  }

  if (cache.urls.has(normalizedUrl)) {
    return {
      id,
      name,
      status: 'flagged',
      detail: `URL exacta listada por ${threatLabel}.`,
    };
  }

  if (cache.hosts.has(normalizedHost)) {
    return {
      id,
      name,
      status: 'flagged',
      detail: `Dominio presente en reportes activos de ${threatLabel}.`,
    };
  }

  return {
    id,
    name,
    status: 'clean',
    detail: `Sin coincidencias en la base de ${threatLabel}.`,
  };
}

function buildLocalWarnings(parsed: URL): SecurityWarning[] {
  const warnings: SecurityWarning[] = [];
  const hostname = parsed.hostname.toLowerCase();
  const normalizedHost = hostname.replace(/^www\./, '');

  if (parsed.protocol === 'https:') {
    warnings.push({
      level: 'safe',
      title: 'Conexión cifrada (HTTPS)',
      detail: 'El tráfico entre tu navegador y el sitio viajará cifrado.',
    });
  } else if (parsed.protocol === 'http:') {
    warnings.push({
      level: 'warning',
      title: 'Conexión sin cifrar (HTTP)',
      detail: 'Evita introducir contraseñas o información sensible en este sitio.',
    });
  }

  if (parsed.username || parsed.password) {
    warnings.push({
      level: 'danger',
      title: 'Enlace con credenciales incrustadas',
      detail: 'El símbolo "@" puede ocultar el verdadero destino del enlace.',
    });
  }

  if (net.isIP(hostname.replace(/^\[|\]$/g, '')) !== 0) {
    warnings.push({
      level: 'warning',
      title: 'Apunta a una dirección IP directa',
      detail: 'No usa un nombre de dominio habitual. Verifica que confíes en su origen.',
    });
  }

  if (SHORTENER_DOMAINS.has(normalizedHost)) {
    warnings.push({
      level: 'warning',
      title: 'Enlace acortado',
      detail: `Usa ${normalizedHost}. Puede redirigir a un destino distinto al mostrado.`,
    });
  }

  if (hostname.includes('xn--')) {
    warnings.push({
      level: 'warning',
      title: 'Dominio internacional codificado (Punycode)',
      detail: 'Revisa cuidadosamente el nombre del dominio para evitar suplantaciones.',
    });
  }

  return warnings;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));

app.post('/api/check-url', async (req, res) => {
  const rawInput = typeof req.body?.url === 'string' ? req.body.url.trim() : '';

  if (!rawInput || rawInput.length > 2048) {
    res.status(400).json({ error: 'Dirección inválida.' });
    return;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawInput);
  } catch {
    res.status(400).json({ error: 'El formato de la dirección no es válido.' });
    return;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    res.json({
      verdict: 'danger' as Verdict,
      summary: 'El enlace usa un protocolo que no corresponde a una página web segura.',
      checkedSources: [],
      warnings: [
        {
          level: 'danger',
          title: 'Protocolo no permitido',
          detail: 'Solo se verifican y abren enlaces web HTTP o HTTPS desde esta comprobación.',
        },
      ],
      checkedAt: Date.now(),
    });
    return;
  }

  const warnings = buildLocalWarnings(parsed);
  const hostname = parsed.hostname.toLowerCase();
  const normalizedHost = hostname.replace(/^www\./, '');
  const normalizedUrl = normalizeUrlKey(parsed.href);

  const [cloudflare, openphish] = await Promise.all([
    checkCloudflareSecurityDns(hostname),
    checkFeed(
      openPhishCache,
      refreshOpenPhish,
      'openphish',
      'OpenPhish',
      normalizedUrl,
      normalizedHost,
      'phishing',
    ),
  ]);

  const checkedSources = [cloudflare, openphish];
  const anyFlagged = checkedSources.some((s) => s.status === 'flagged');
  const cleanCount = checkedSources.filter((s) => s.status === 'clean').length;
  const hasDangerLocal = warnings.some((w) => w.level === 'danger');
  const hasWarnLocal = warnings.some((w) => w.level === 'warning');

  let verdict: Verdict;
  let summary: string;

  if (anyFlagged || hasDangerLocal) {
    verdict = 'danger';
    summary = anyFlagged
      ? 'Este sitio fue reportado como peligroso en una base de datos abierta.'
      : 'Este enlace presenta señales de riesgo importantes.';
  } else if (cleanCount === 0) {
    verdict = 'unknown';
    summary = 'No fue posible consultar las bases abiertas en este momento.';
  } else if (hasWarnLocal) {
    verdict = 'warning';
    summary = `Sin reportes maliciosos en ${cleanCount} de ${checkedSources.length} bases, pero conviene revisar las advertencias.`;
  } else {
    verdict = 'safe';
    summary = `Sin amenazas conocidas en ${cleanCount} de ${checkedSources.length} bases abiertas consultadas.`;
  }

  res.json({
    verdict,
    summary,
    checkedSources,
    warnings,
    checkedAt: Date.now(),
  });
});

// Warm up threat feeds in the background without blocking startup
void refreshOpenPhish();

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT) || 3000;

  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`QRlog listening on http://localhost:${port}`);
  });
}

void startServer();
