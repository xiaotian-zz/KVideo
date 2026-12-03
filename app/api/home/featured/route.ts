import { NextResponse } from 'next/server';
import { fetchDoubanJson } from '@/lib/server/douban';
import {
  buildDoubanImageUrl,
  getMetadataConfig,
} from '@/lib/server/metadata-proxy';
import { fetchShortDramaPage } from '@/lib/server/shortdrama';
import type { MetadataConfig } from '@/lib/metadata';

export const runtime = 'nodejs';

interface FeaturedItem {
  id: string;
  title: string;
  cover: string;
  rate?: string;
  episodeCount?: number;
  remarks?: string;
  url?: string;
}

interface DoubanRecentHotResponse {
  items?: Array<{
    id?: string | number;
    title?: string;
    pic?: { normal?: string; large?: string };
    rating?: { value?: number };
  }>;
}

const CACHE_SECONDS = 3600;
const LIMIT = 20;
const SHORT_DRAMA_LIMIT = 8;

async function fetchDoubanRecentHot(
  kind: 'movie' | 'tv',
  category: string,
  type: string,
  metadata: MetadataConfig
): Promise<FeaturedItem[]> {
  const originalUrl =
    `https://m.douban.com/rexxar/api/v2/subject/recent_hot/${kind}?start=0&limit=${LIMIT}` +
    `&category=${encodeURIComponent(category)}&type=${encodeURIComponent(type)}`;

  try {
    const data = await fetchDoubanJson<DoubanRecentHotResponse>(originalUrl);

    return (Array.isArray(data.items) ? data.items : [])
      .filter((item) => item.title)
      .slice(0, LIMIT)
      .map((item) => {
        const cover = item.pic?.normal || item.pic?.large || '';
        return {
          id: String(item.id ?? item.title),
          title: String(item.title),
          cover: cover ? buildDoubanImageUrl(cover, metadata) : '',
          rate: item.rating?.value ? item.rating.value.toFixed(1) : undefined,
        };
      });
  } catch {
    return [];
  }
}

/**
 * 首页“精品推荐”聚合数据（排版与内容对齐 LunaTV 首页）：
 * 热门电影、热门剧集、热门综艺、热门短剧。
 */
export async function GET() {
  const metadata = await getMetadataConfig();

  const [hotMovies, hotTvShows, hotVarietyShows, shortDramaResult] = await Promise.all([
    fetchDoubanRecentHot('movie', '热门', '全部', metadata),
    fetchDoubanRecentHot('tv', 'tv', 'tv', metadata),
    fetchDoubanRecentHot('tv', 'show', 'show', metadata),
    fetchShortDramaPage(),
  ]);

  const hotShortDramas = shortDramaResult.items.slice(0, SHORT_DRAMA_LIMIT);

  // 任一区块为空时不缓存，避免源站瞬时失败导致“暂无内容”持续一小时
  const hasEmptySection =
    hotMovies.length === 0 ||
    hotTvShows.length === 0 ||
    hotVarietyShows.length === 0 ||
    hotShortDramas.length === 0;

  return NextResponse.json(
    {
      success: true,
      data: {
        hotMovies,
        hotTvShows,
        hotVarietyShows,
        hotShortDramas,
      },
    },
    {
      headers: {
        'Cache-Control': hasEmptySection
          ? 'no-store'
          : `public, max-age=${CACHE_SECONDS}, s-maxage=${CACHE_SECONDS}`,
      },
    }
  );
}
