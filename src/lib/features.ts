import type { PlayerFeature } from '../components/song';

const RANGE_ENDPOINT = 'https://4stash.roasttid.com/range';
const QUERY_ENDPOINT = 'https://4stash.roasttid.com/query-data';
const FETCH_ENDPOINT = 'https://4stash.roasttid.com/fetch';

function assertFeatureList(items: unknown, source: string): PlayerFeature[] {
  if (!Array.isArray(items)) {
    throw new Error(`${source} did not return a feature array.`);
  }
  for (const item of items) {
    if (typeof item?.id !== 'string' || typeof item?.metadata?.name !== 'string') {
      throw new Error(`${source} returned a feature missing id or metadata.name.`);
    }
    if (
      !Array.isArray(item.metadata.shaderColors) ||
      item.metadata.shaderColors.length === 0 ||
      item.metadata.shaderColors.some((c: unknown) => typeof c !== 'string')
    ) {
      throw new Error(`${source} returned a feature missing metadata.shaderColors.`);
    }
  }
  return items as PlayerFeature[];
}

export async function listFeatures(signal?: AbortSignal): Promise<PlayerFeature[]> {
  const res = await fetch(RANGE_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      cursor: '0',
      limit: 200,
      includeMetadata: true,
      includeData: false,
      includeVectors: false,
    }),
    signal,
  });
  if (!res.ok) throw new Error(`/range returned HTTP ${res.status}`);
  const payload = await res.json();
  return assertFeatureList(payload?.result?.vectors, '/range');
}

export async function searchFeatures(query: string): Promise<PlayerFeature[]> {
  const res = await fetch(QUERY_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      data: query,
      topK: 50,
      includeMetadata: true,
      includeData: false,
      includeVectors: false,
    }),
  });
  if (!res.ok) throw new Error(`/query-data returned HTTP ${res.status}`);
  const payload = await res.json();
  return assertFeatureList(payload?.result, '/query-data');
}

export async function fetchFeature(id: string): Promise<PlayerFeature> {
  const res = await fetch(FETCH_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ids: [id],
      includeMetadata: true,
      includeData: true,
      includeVectors: false,
    }),
  });
  if (!res.ok) throw new Error(`/fetch returned HTTP ${res.status}`);
  const payload = await res.json();
  if (!Array.isArray(payload?.result) || !payload.result[0]) {
    throw new Error('/fetch did not return payload.result[0].');
  }
  const record = payload.result[0] as PlayerFeature;
  if (typeof record.id !== 'string' || typeof record.metadata?.name !== 'string') {
    throw new Error('/fetch returned a feature missing id or metadata.name.');
  }
  if (record.id !== id) {
    throw new Error('/fetch returned a mismatched feature id.');
  }
  return record;
}
