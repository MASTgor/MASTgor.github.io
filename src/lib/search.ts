import type { GameSource } from '../types';

export interface SearchPickItem {
  id: string;
  name: string;
  year: string;
  image: string;
  source: GameSource;
}

const KP_DEV_API_KEY = 'VCDNK8J-WWQM78H-K3CKT5D-FC31P7E';
const TWITCH_GQL_CLIENT_ID = 'kimne78kx3ncx6brgo4mv6wki5h1ko';
const TWITCH_GQL_HASH = '00ebae2e5aeb23782c1214c9c4ca2d838769657b62c515c68a4cfb2277b30dcc';

export async function searchCategories(
  source: GameSource,
  query: string,
  signal?: AbortSignal,
): Promise<SearchPickItem[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  if (source === 'kinopoisk') {
    const url = `https://api.poiskkino.dev/v1.4/movie/search?page=1&limit=8&query=${encodeURIComponent(trimmed)}`;
    const res = await fetch(url, {
      signal,
      headers: {
        Accept: 'application/json',
        'X-API-KEY': KP_DEV_API_KEY,
      },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      docs?: Array<{
        id?: number | string;
        name?: string;
        alternativeName?: string;
        enName?: string;
        year?: number;
        releaseYears?: Array<{ start?: number }>;
        poster?: { previewUrl?: string; url?: string };
      }>;
    };
    return (data.docs || []).slice(0, 8).map((item) => {
      const name = item.name || item.alternativeName || item.enName || 'Без названия';
      const yearVal = item.year || item.releaseYears?.[0]?.start;
      const year = yearVal ? ` (${yearVal})` : '';
      const image = item.poster?.previewUrl || item.poster?.url || '';
      return {
        id: String(item.id || `kp_${Date.now()}`),
        name,
        year,
        image,
        source: 'kinopoisk' as const,
      };
    });
  }

  const payload = [
    {
      operationName: 'EditBroadcastCategoryDropdownSearch',
      variables: { query: trimmed },
      extensions: { persistedQuery: { version: 1, sha256Hash: TWITCH_GQL_HASH } },
    },
  ];
  const res = await fetch('https://gql.twitch.tv/gql', {
    method: 'POST',
    signal,
    headers: {
      'Client-ID': TWITCH_GQL_CLIENT_ID,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as Array<{
    data?: {
      searchCategories?: {
        edges?: Array<{
          node?: { id?: string; displayName?: string; boxArtURL?: string };
        }>;
      };
    };
  }>;
  const edges = data?.[0]?.data?.searchCategories?.edges || [];
  return edges
    .slice(0, 8)
    .map((e) => e?.node)
    .filter((n): n is { id?: string; displayName: string; boxArtURL?: string } =>
      Boolean(n?.displayName),
    )
    .map((node) => ({
      id: String(node.id || `tw_${Date.now()}`),
      name: node.displayName,
      year: '',
      image: String(node.boxArtURL || '').replace('-144x192', '-285x380'),
      source: 'twitch' as const,
    }));
}
