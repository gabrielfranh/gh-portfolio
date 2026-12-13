export type Repo = {
  id: number;
  name: string;
  description: string | null;
  html_url: string;
  language: string | null;
};

// Render only the expected repository shape and trusted HTTPS destinations.
export function parseRepositories(data: unknown): Repo[] {
  if (!Array.isArray(data)) throw new Error('Invalid repository response');
  const seen = new Set<number>();
  return data.filter((item): item is Repo => {
    if (!item || typeof item !== 'object') return false;
    const repo = item as Record<string, unknown>;
    if (!Number.isSafeInteger(repo.id) || (repo.id as number) <= 0 || seen.has(repo.id as number) ||
      typeof repo.name !== 'string' || !repo.name ||
      !(repo.description === null || typeof repo.description === 'string') ||
      !(repo.language === null || typeof repo.language === 'string') ||
      typeof repo.html_url !== 'string') return false;
    try {
      const url = new URL(repo.html_url);
      if (url.origin !== 'https://github.com' || url.username || url.password ||
        !/^\/gabrielfranh\/[A-Za-z0-9_.-]+\/?$/.test(url.pathname) ||
        url.hash || url.search) return false;
    } catch { return false; }
    seen.add(repo.id as number);
    return true;
  });
}
