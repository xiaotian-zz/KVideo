import {
  buildDoubanDataUrl,
  buildDoubanRequestHeaders,
  getMetadataConfig,
} from '@/lib/server/metadata-proxy';

/**
 * 豆瓣 JSON 请求逻辑对齐 LunaTV：
 * - 同一 URL 5 分钟内存缓存，空数据也会在 5 分钟后重新请求
 * - inflight 去重，避免并发冷启动重复打豆瓣
 * - 500ms 请求间隔 + 100-400ms 智能延时
 * - 10 秒超时
 */
const DATA_CACHE_TTL = 5 * 60 * 1000;
const DATA_CACHE_MAX = 300;
const MIN_REQUEST_INTERVAL = 500;
const REQUEST_TIMEOUT_MS = 10000;

interface CacheEntry {
  data: unknown;
  expires: number;
}

const dataCache = new Map<string, CacheEntry>();
const inflightRequests = new Map<string, Promise<unknown>>();

let lastRequestTime = 0;

function getSmartDelay(url: string): { min: number; max: number } {
  if (url.includes('m.douban.com')) {
    return { min: 100, max: 400 };
  }
  if (url.includes('movie.douban.com')) {
    return { min: 300, max: 800 };
  }
  return { min: 200, max: 500 };
}

function smartRandomDelay(url: string): Promise<void> {
  const { min, max } = getSmartDelay(url);
  const delay = Math.floor(Math.random() * (max - min + 1)) + min;
  return new Promise((resolve) => setTimeout(resolve, delay));
}

function rememberData(url: string, data: unknown): void {
  if (dataCache.size >= DATA_CACHE_MAX) {
    const now = Date.now();
    for (const [key, value] of dataCache) {
      if (value.expires <= now) {
        dataCache.delete(key);
      }
    }
    while (dataCache.size >= DATA_CACHE_MAX) {
      const oldest = dataCache.keys().next().value;
      if (oldest === undefined) break;
      dataCache.delete(oldest);
    }
  }

  dataCache.set(url, { data, expires: Date.now() + DATA_CACHE_TTL });
}

async function requestWithFallback(
  targetUrl: string,
  originalUrl: string,
  headers: Record<string, string>
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(targetUrl, {
      headers,
      signal: controller.signal,
      cache: 'no-store',
    });

    if (!response.ok && targetUrl !== originalUrl) {
      return await fetch(originalUrl, {
        headers,
        signal: controller.signal,
        cache: 'no-store',
      });
    }

    return response;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * 按全局元数据代理配置请求豆瓣 JSON 接口。
 * 代理不可用时回退到豆瓣原始地址。
 */
export async function fetchDoubanJson<T>(originalUrl: string): Promise<T> {
  const metadata = await getMetadataConfig();
  const targetUrl = buildDoubanDataUrl(originalUrl, metadata);
  const headers = buildDoubanRequestHeaders(metadata);

  const cached = dataCache.get(targetUrl);
  if (cached && cached.expires > Date.now()) {
    return cached.data as T;
  }

  const inflight = inflightRequests.get(targetUrl);
  if (inflight) {
    return inflight as Promise<T>;
  }

  const request = (async () => {
    const now = Date.now();
    const timeSinceLastRequest = now - lastRequestTime;
    if (timeSinceLastRequest < MIN_REQUEST_INTERVAL) {
      await new Promise((resolve) =>
        setTimeout(resolve, MIN_REQUEST_INTERVAL - timeSinceLastRequest)
      );
    }
    lastRequestTime = Date.now();

    await smartRandomDelay(targetUrl);

    const response = await requestWithFallback(targetUrl, originalUrl, headers);

    if (!response.ok) {
      throw new Error(`Douban API returned ${response.status}`);
    }

    return (await response.json()) as T;
  })();

  inflightRequests.set(targetUrl, request);

  try {
    const data = await request;
    rememberData(targetUrl, data);
    return data;
  } finally {
    inflightRequests.delete(targetUrl);
  }
}
