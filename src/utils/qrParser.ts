import { ParsedQr, SecurityNotice, VCardDetails, WifiDetails } from '../types/qr';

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

const DANGEROUS_SCHEMES = ['javascript:', 'data:', 'vbscript:', 'file:'];

function isIpHostname(hostname: string): boolean {
  const ipv4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
  const ipv6 = /^\[?[0-9a-fA-F:]+\]?$/;
  if (ipv4.test(hostname)) return true;
  if (hostname.includes(':') && ipv6.test(hostname)) return true;
  return false;
}

function unescapeWifiValue(val: string): string {
  return val.replace(/\\([\\;,:"])/g, '$1');
}

function parseWifi(raw: string): WifiDetails {
  const body = raw.slice(5);
  const fields: Record<string, string> = {};
  let current = '';
  let key = '';
  let inKey = true;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '\\' && i + 1 < body.length) {
      current += ch + body[i + 1];
      i++;
      continue;
    }
    if (inKey && ch === ':') {
      key = current.toUpperCase();
      current = '';
      inKey = false;
    } else if (ch === ';') {
      if (key) {
        fields[key] = unescapeWifiValue(current);
      }
      key = '';
      current = '';
      inKey = true;
    } else {
      current += ch;
    }
  }
  if (key) {
    fields[key] = unescapeWifiValue(current);
  }

  return {
    ssid: fields.S || 'Red sin nombre',
    password: fields.P || '',
    security: fields.T || 'Sin contraseña',
    hidden: (fields.H || '').toLowerCase() === 'true',
  };
}

function parseVCard(raw: string): VCardDetails {
  const lines = raw.split(/\r?\n/);
  const result: VCardDetails = {
    fullName: '',
    organization: '',
    phone: '',
    email: '',
    url: '',
  };

  for (const line of lines) {
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const rawKey = line.slice(0, colonIdx).toUpperCase().split(';')[0];
    const value = line.slice(colonIdx + 1).trim();
    if (!value) continue;

    if (rawKey === 'FN' && !result.fullName) {
      result.fullName = value;
    } else if (rawKey === 'N' && !result.fullName) {
      const parts = value.split(';').filter(Boolean);
      result.fullName = parts.reverse().join(' ');
    } else if (rawKey === 'ORG' && !result.organization) {
      result.organization = value.replace(/;/g, ' · ');
    } else if (rawKey === 'TEL' && !result.phone) {
      result.phone = value;
    } else if (rawKey === 'EMAIL' && !result.email) {
      result.email = value;
    } else if (rawKey === 'URL' && !result.url) {
      result.url = value;
    }
  }

  return result;
}

function looksLikeBareDomain(text: string): boolean {
  if (/\s/.test(text)) return false;
  return /^(?:localhost|(?:www\.)?[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+)(?::\d{1,5})?(?:\/[^\s]*)?$/.test(
    text,
  );
}

function isLocalBareHost(text: string): boolean {
  const hostPort = text.split('/')[0].toLowerCase();
  const host = hostPort.split(':')[0];
  return (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.localhost') ||
    /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)
  );
}

function buildUrlAnalysis(urlString: string, raw: string): ParsedQr {
  const parsed = new URL(urlString);
  const protocol = parsed.protocol.replace(':', '').toUpperCase();
  const hostname = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : null;
  const queryParams: Array<{ key: string; value: string }> = [];

  parsed.searchParams.forEach((value, key) => {
    queryParams.push({ key, value });
  });

  const notices: SecurityNotice[] = [];

  if (parsed.protocol === 'https:') {
    notices.push({
      level: 'safe',
      title: 'Conexión cifrada (HTTPS)',
      detail: 'El tráfico entre tu navegador y este sitio viajará cifrado.',
    });
  } else if (parsed.protocol === 'http:') {
    notices.push({
      level: 'warning',
      title: 'Conexión sin cifrar (HTTP)',
      detail: 'Este enlace no utiliza HTTPS. Evita introducir contraseñas o datos personales.',
    });
  }

  if (parsed.username || parsed.password) {
    notices.push({
      level: 'danger',
      title: 'Enlace con credenciales incrustadas',
      detail: 'Contiene un símbolo "@" que puede usarse para ocultar el dominio real.',
    });
  }

  if (isIpHostname(hostname)) {
    notices.push({
      level: 'warning',
      title: 'Apunta a una dirección IP directa',
      detail: 'No usa un nombre de dominio habitual. Verifica que confíes en su origen.',
    });
  }

  const normalizedHost = hostname.replace(/^www\./, '');
  if (SHORTENER_DOMAINS.has(normalizedHost)) {
    notices.push({
      level: 'warning',
      title: 'Enlace acortado',
      detail: `Usa el servicio ${normalizedHost}. Puede redirigir a otro sitio distinto al que ves aquí.`,
    });
  }

  if (hostname.includes('xn--')) {
    notices.push({
      level: 'warning',
      title: 'Dominio internacional (Punycode)',
      detail: 'Contiene caracteres especiales codificados. Revisa con atención el destino antes de abrir.',
    });
  }

  return {
    raw,
    kind: 'url',
    kindLabel: 'Enlace web',
    title: normalizedHost || parsed.href,
    subtitle: pathname ? pathname : 'Página principal',
    displayTarget: parsed.href,
    openHref: parsed.href,
    openLabel: 'Abrir enlace',
    protocol,
    hostname: parsed.hostname,
    pathname,
    queryParams,
    securityNotices: notices,
  };
}

export function parseQrContent(rawInput: string): ParsedQr {
  const raw = rawInput.trim();
  const lower = raw.toLowerCase();

  // Block dangerous schemes explicitly
  if (DANGEROUS_SCHEMES.some((scheme) => lower.startsWith(scheme))) {
    return {
      raw,
      kind: 'unsafe',
      kindLabel: 'Enlace bloqueado',
      title: 'Esquema potencialmente peligroso',
      subtitle: 'Por tu seguridad, este código no puede abrirse directamente.',
      displayTarget: raw,
      openHref: null,
      openLabel: null,
      protocol: raw.split(':')[0]?.toUpperCase() || null,
      hostname: null,
      pathname: null,
      queryParams: [],
      securityNotices: [
        {
          level: 'danger',
          title: 'Acción bloqueada por seguridad',
          detail: 'Los enlaces de tipo script o archivo local pueden ejecutar código no deseado.',
        },
      ],
    };
  }

  // Standard http / https URLs
  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    try {
      return buildUrlAnalysis(raw, raw);
    } catch {
      // fall through to text
    }
  }

  // Bare domain or local host like "example.com/menu" or "localhost:3000"
  if (looksLikeBareDomain(raw)) {
    try {
      const scheme = isLocalBareHost(raw) ? 'http' : 'https';
      const normalized = `${scheme}://${raw}`;
      const result = buildUrlAnalysis(normalized, raw);
      result.securityNotices = [
        ...result.securityNotices,
        {
          level: 'warning',
          title: 'Sin protocolo explícito',
          detail: `El código no especificaba http:// o https://. Se abrirá usando ${scheme.toUpperCase()}.`,
        },
      ];
      return result;
    } catch {
      // fall through
    }
  }

  // Email
  if (lower.startsWith('mailto:')) {
    try {
      const url = new URL(raw);
      const emailTo = decodeURIComponent(url.pathname);
      const emailSubject = url.searchParams.get('subject') || '';
      const emailBody = url.searchParams.get('body') || '';
      return {
        raw,
        kind: 'email',
        kindLabel: 'Correo electrónico',
        title: emailTo || 'Destinatario sin especificar',
        subtitle: emailSubject ? `Asunto: ${emailSubject}` : 'Abrir en tu aplicación de correo',
        displayTarget: raw,
        openHref: raw,
        openLabel: 'Enviar correo',
        protocol: 'MAILTO',
        hostname: null,
        pathname: null,
        queryParams: [],
        securityNotices: [],
        emailTo,
        emailSubject,
        emailBody,
      };
    } catch {
      // fall through
    }
  }

  // Phone
  if (lower.startsWith('tel:')) {
    const number = raw.slice(4).trim();
    return {
      raw,
      kind: 'phone',
      kindLabel: 'Teléfono',
      title: number || 'Número telefónico',
      subtitle: 'Realizar una llamada desde tu dispositivo',
      displayTarget: number,
      openHref: `tel:${number.replace(/\s+/g, '')}`,
      openLabel: 'Llamar número',
      protocol: 'TEL',
      hostname: null,
      pathname: null,
      queryParams: [],
      securityNotices: [],
      phoneNumber: number,
    };
  }

  // SMS
  if (lower.startsWith('smsto:') || lower.startsWith('sms:')) {
    const afterScheme = raw.replace(/^smsto:/i, '').replace(/^sms:/i, '');
    const parts = afterScheme.split(':');
    const smsNumber = parts[0] || '';
    const smsBody = parts.slice(1).join(':') || '';
    const href = smsBody
      ? `sms:${smsNumber}?body=${encodeURIComponent(smsBody)}`
      : `sms:${smsNumber}`;
    return {
      raw,
      kind: 'sms',
      kindLabel: 'Mensaje SMS',
      title: smsNumber || 'Número SMS',
      subtitle: smsBody ? smsBody : 'Enviar un mensaje de texto',
      displayTarget: raw,
      openHref: href,
      openLabel: 'Enviar SMS',
      protocol: 'SMS',
      hostname: null,
      pathname: null,
      queryParams: [],
      securityNotices: [],
      smsNumber,
      smsBody,
    };
  }

  // Wi-Fi
  if (lower.startsWith('wifi:')) {
    const wifi = parseWifi(raw);
    return {
      raw,
      kind: 'wifi',
      kindLabel: 'Red Wi-Fi',
      title: wifi.ssid,
      subtitle: `Seguridad: ${wifi.security === 'nopass' ? 'Abierta' : wifi.security}`,
      displayTarget: raw,
      openHref: null,
      openLabel: null,
      protocol: 'WIFI',
      hostname: null,
      pathname: null,
      queryParams: [],
      securityNotices: [],
      wifi,
    };
  }

  // Geo coordinates
  if (lower.startsWith('geo:')) {
    const coords = raw.slice(4).split('?')[0].trim();
    const mapHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coords)}`;
    return {
      raw,
      kind: 'geo',
      kindLabel: 'Ubicación geográfica',
      title: coords,
      subtitle: 'Coordenadas de mapa',
      displayTarget: coords,
      openHref: mapHref,
      openLabel: 'Abrir en mapa',
      protocol: 'GEO',
      hostname: null,
      pathname: null,
      queryParams: [],
      securityNotices: [],
      geoCoords: coords,
    };
  }

  // vCard
  if (raw.toUpperCase().startsWith('BEGIN:VCARD')) {
    const vcard = parseVCard(raw);
    const safeUrl =
      vcard.url &&
      (vcard.url.toLowerCase().startsWith('https://') ||
        vcard.url.toLowerCase().startsWith('http://'))
        ? vcard.url
        : null;
    return {
      raw,
      kind: 'vcard',
      kindLabel: 'Tarjeta de contacto',
      title: vcard.fullName || 'Contacto',
      subtitle: vcard.organization || vcard.email || vcard.phone || 'Información vCard',
      displayTarget: raw,
      openHref: safeUrl,
      openLabel: safeUrl ? 'Abrir sitio del contacto' : null,
      protocol: 'VCARD',
      hostname: null,
      pathname: null,
      queryParams: [],
      securityNotices: [],
      vcard,
    };
  }

  // Plain text fallback
  return {
    raw,
    kind: 'text',
    kindLabel: 'Texto plano',
    title: raw.length > 64 ? `${raw.slice(0, 64)}…` : raw,
    subtitle: `${raw.length} ${raw.length === 1 ? 'carácter' : 'caracteres'}`,
    displayTarget: raw,
    openHref: null,
    openLabel: null,
    protocol: null,
    hostname: null,
    pathname: null,
    queryParams: [],
    securityNotices: [],
  };
}

export function formatRelativeTime(timestamp: number): string {
  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSeconds < 10) return 'Ahora mismo';
  if (diffSeconds < 60) return `Hace ${diffSeconds} s`;
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `Hace ${diffMinutes} min`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `Hace ${diffHours} h`;
  const date = new Date(timestamp);
  return date.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
  });
}
