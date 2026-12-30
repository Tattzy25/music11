import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, ImagePlus, Loader2, Search, X } from 'lucide-react';
import { JellyGlass, type JellyItem } from './components/ui/jelly-glass';
import { ShaderBackground } from './components/ui/mesh-drift-shader';
import { ActivityViewport } from './components/ui/activity';
import { showSong, songState, type PlayerFeature } from './components/song';
import './home.css';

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

const SHOW_PLAYER = false;
const MAX_IMAGES = 10;

type AttachedImage = {
  id: string;
  file: File;
  url: string;
};

export default function App() {
  const [features, setFeatures] = useState<PlayerFeature[]>([]);
  const [allFeatures, setAllFeatures] = useState<PlayerFeature[]>([]);
  const [selectedFeature, setSelectedFeature] = useState<PlayerFeature | null>(null);
  const [images, setImages] = useState<AttachedImage[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [fetchingFeature, setFetchingFeature] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const fetchIdRef = useRef(0);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const imagesRef = useRef<AttachedImage[]>([]);

  useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  useEffect(() => {
    return () => {
      imagesRef.current.forEach((img) => URL.revokeObjectURL(img.url));
    };
  }, []);

  const handleFilesSelected = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files;
    if (!selected || selected.length === 0) return;

    const incoming = Array.from(selected).filter((file) => file.type.startsWith('image/'));
    event.target.value = '';

    setImages((prev) => {
      const remaining = MAX_IMAGES - prev.length;
      if (remaining <= 0) {
        setError(`Maximum of ${MAX_IMAGES} images allowed.`);
        return prev;
      }
      if (incoming.length > remaining) {
        setError(`Only ${remaining} more image${remaining === 1 ? '' : 's'} can be added (max ${MAX_IMAGES}).`);
      } else {
        setError(null);
      }
      const next = incoming.slice(0, remaining).map((file) => ({
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        file,
        url: URL.createObjectURL(file),
      }));
      return [...prev, ...next];
    });
  }, []);

  const handleRemoveImage = useCallback((id: string) => {
    setImages((prev) => {
      const target = prev.find((img) => img.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((img) => img.id !== id);
    });
    setError(null);
  }, []);

  // 1. Page load — fetch all features and metadata directly from Cloudflare Worker.
  useEffect(() => {
    const controller = new AbortController();

    fetch(RANGE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cursor: '0',
        limit: 200,
        includeMetadata: true,
        includeData: false,
        includeVectors: false,
      }),
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error(`/range returned HTTP ${res.status}`);
        return res.json();
      })
      .then((payload) => {
        const valid = assertFeatureList(payload?.result?.vectors, '/range');
        setError(null);
        setAllFeatures(valid);
        setFeatures(valid);
        if (valid[0]) {
          setSelectedFeature((current) => current ?? valid[0]);
        }
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : '/range failed.');
      })
      .finally(() => {
        setInitialLoading(false);
      });

    return () => controller.abort();
  }, []);

  // 2. Search features directly via Cloudflare Worker.
  const runSearch = useCallback(
    async (rawQuery: string) => {
      const trimmed = rawQuery.trim();
      const currentRequest = ++requestIdRef.current;

      if (!trimmed) {
        setSearching(false);
        setError(null);
        setFeatures(allFeatures);
        return;
      }

      setSearching(true);
      setError(null);
      try {
        const res = await fetch(QUERY_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            data: trimmed,
            topK: 50,
            includeMetadata: true,
            includeData: false,
            includeVectors: false,
          }),
        });
        if (!res.ok) throw new Error(`/query-data returned HTTP ${res.status}`);
        const payload = await res.json();
        if (currentRequest !== requestIdRef.current) return;
        const valid = assertFeatureList(payload?.result, '/query-data');
        setFeatures(valid);
      } catch (err) {
        if (currentRequest !== requestIdRef.current) return;
        setError(err instanceof Error ? err.message : '/query-data failed.');
      } finally {
        if (currentRequest === requestIdRef.current) {
          setSearching(false);
        }
      }
    },
    [allFeatures],
  );

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      ++requestIdRef.current;
      setSearching(false);
      setFeatures(allFeatures);
      return;
    }

    const timer = window.setTimeout(() => {
      void runSearch(trimmed);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [query, allFeatures, runSearch]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void runSearch(query);
  };

  // 3. Retrieve chosen feature and its full generation prompt directly.
  const fetchFeatureById = useCallback(async (id: string, fallbackFeature?: PlayerFeature) => {
    const currentFetch = ++fetchIdRef.current;
    if (fallbackFeature) {
      setSelectedFeature(fallbackFeature);
    }
    setFetchingFeature(true);
    setError(null);

    try {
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
      if (currentFetch !== fetchIdRef.current) return;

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
      setSelectedFeature(record);
    } catch (err) {
      if (currentFetch !== fetchIdRef.current) return;
      setError(err instanceof Error ? err.message : '/fetch failed.');
    } finally {
      if (currentFetch === fetchIdRef.current) {
        setFetchingFeature(false);
      }
    }
  }, []);

  const handleSelect = useCallback(
    (item: JellyItem) => {
      if (!item.id) return;
      const match = features.find((feature) => feature.id === item.id);
      void fetchFeatureById(item.id, match);
    },
    [features, fetchFeatureById],
  );

  // Mount the wet black glass music player once when enabled.
  useEffect(() => {
    if (!SHOW_PLAYER) return;
    const handle = showSong();
    return () => handle.dismiss();
  }, []);

  // Push live feature state updates into the mounted player smoothly.
  useEffect(() => {
    songState.set({
      feature: selectedFeature,
      loading: initialLoading || fetchingFeature,
      error,
      onReset: selectedFeature ? () => void fetchFeatureById(selectedFeature.id, selectedFeature) : undefined,
    });
  }, [selectedFeature, initialLoading, fetchingFeature, error, fetchFeatureById]);

  const galleryItems = useMemo<JellyItem[]>(
    () =>
      features.map((feature) => ({
        id: feature.id,
        shaderColors: feature.metadata.shaderColors,
        alt: feature.metadata.description || feature.metadata.name,
        label: feature.metadata.name,
      })),
    [features],
  );

  return (
    <main className="roast-app">
      <ShaderBackground className="roast-background" />
      <JellyGlass
        items={galleryItems}
        rows={3}
        offsetY={-0.045}
        onSelect={handleSelect}
        className="roast-gallery"
      />

      {error && (
        <div
          role="alert"
          className="wet-glass-bar fixed top-15 left-1/2 z-40 max-w-[min(42rem,calc(100vw-2rem))] -translate-x-1/2 rounded-full px-3 py-1.5 text-xs font-medium text-red-200"
        >
          {error}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        role="search"
        className="fixed top-3 left-1/2 z-40 w-[min(42rem,calc(100vw-2rem))] -translate-x-1/2"
      >
        <div className="wet-glass-bar flex h-9 items-center gap-2 rounded-full px-3 text-white transition-shadow focus-within:ring-2 focus-within:ring-white/40">
          {searching ? (
            <Loader2 className="size-3.5 shrink-0 animate-spin text-white/80" aria-hidden />
          ) : (
            <Search className="size-3.5 shrink-0 text-white/75" aria-hidden />
          )}
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search…"
            aria-label="Search features"
            autoComplete="off"
            spellCheck={false}
            className="w-full min-w-0 bg-transparent p-0 text-sm font-medium leading-none tracking-[-0.01em] text-white placeholder:text-white/60 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="grid size-6 shrink-0 place-items-center rounded-full text-white/55 transition-colors hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      </form>

      {images.length > 0 && (
        <div
          aria-label="Selected images"
          className="fixed bottom-28 left-1/2 z-40 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 overflow-x-auto p-1"
        >
          {images.map((image) => (
            <div
              key={image.id}
              className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-black/40 shadow-md"
            >
              <img
                src={image.url}
                alt={image.file.name}
                className="size-full object-cover"
              />
              <button
                type="button"
                onClick={() => handleRemoveImage(image.id)}
                aria-label={`Remove ${image.file.name}`}
                className="absolute top-0.5 right-0.5 grid size-4 place-items-center rounded-full bg-black/70 text-white hover:bg-black"
              >
                <X className="size-2.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFilesSelected}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFilesSelected}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />

      {SHOW_PLAYER && (
        <ActivityViewport position="bottom-center" layout="single" className="bottom-6" />
      )}

      {!SHOW_PLAYER && (
        <div className="fixed bottom-2.5 left-1/2 z-40 flex -translate-x-1/2 items-end gap-3.5">
          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            disabled={images.length >= MAX_IMAGES}
            aria-label="Open camera"
            className="wet-glass-bar grid size-22 shrink-0 cursor-pointer place-items-center rounded-[24px] text-white transition-transform active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            <Camera className="size-10" aria-hidden />
          </button>

          <button
            type="button"
            className="wet-glass-bar flex h-11 w-[min(11rem,calc(50vw-1rem))] shrink-0 cursor-pointer items-center justify-center rounded-full px-5 text-sm font-medium tracking-[-0.01em] text-white transition-transform active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            Generate
          </button>

          <button
            type="button"
            onClick={() => uploadInputRef.current?.click()}
            disabled={images.length >= MAX_IMAGES}
            aria-label="Upload images"
            className="wet-glass-bar grid size-22 shrink-0 cursor-pointer place-items-center rounded-[24px] text-white transition-transform active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            <ImagePlus className="size-10" aria-hidden />
          </button>
        </div>
      )}
    </main>
  );
}
