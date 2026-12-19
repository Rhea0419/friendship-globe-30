/** Resolve a file from `public/` against the deployed base path. */
export function publicUrl(path: string): string {
  const clean = path.replace(/^\/+/, '');
  const base = import.meta.env.BASE_URL || './';

  if (typeof window === 'undefined') {
    return `${base.endsWith('/') ? base : `${base}/`}${clean}`;
  }

  const page = new URL(window.location.href);
  page.hash = '';
  page.search = '';
  if (!page.pathname.endsWith('/')) {
    const last = page.pathname.split('/').pop() ?? '';
    page.pathname = last.includes('.')
      ? page.pathname.slice(0, page.pathname.lastIndexOf('/') + 1)
      : `${page.pathname}/`;
  }

  const baseUrl = new URL(base, page);
  const directory = baseUrl.href.endsWith('/') ? baseUrl : new URL('./', baseUrl);
  return new URL(clean, directory).href;
}
