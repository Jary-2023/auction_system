const DEFAULT_BACKEND_ORIGIN = 'http://localhost:3001';

function getBackendOrigin() {
  const configuredOrigin = (import.meta.env.VITE_BACKEND_ORIGIN || import.meta.env.VITE_API_ORIGIN || '').trim();
  if (configuredOrigin) {
    return configuredOrigin.replace(/\/+$/, '');
  }

  if (typeof window !== 'undefined' && window.location.port === '5173') {
    return DEFAULT_BACKEND_ORIGIN;
  }

  return typeof window !== 'undefined' ? window.location.origin : '';
}

export function resolveAssetUrl(value?: string | null) {
  const source = String(value || '').trim();
  if (!source) return '';

  if (/^(https?:)?\/\//i.test(source) || source.startsWith('data:') || source.startsWith('blob:')) {
    return source;
  }

  if (source.startsWith('/')) {
    const origin = getBackendOrigin();
    return origin ? `${origin}${source}` : source;
  }

  return source;
}

