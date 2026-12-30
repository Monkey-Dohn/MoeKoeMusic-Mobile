import { useCallback } from 'react';

import { TrackCollectionScreen } from '@/components/ui/track-collection-screen';
import { fetchDailyRecommendSongs } from '@/features/home/load-home-data';

export default function DailyScreen() {
  const loadPage = useCallback(async (page: number) => {
    if (page > 1) {
      return { tracks: [], hasMore: false };
    }
    const tracks = await fetchDailyRecommendSongs();
    return { tracks, hasMore: false, total: tracks.length };
  }, []);

  return (
    <TrackCollectionScreen
      collectionKey="daily-recommend"
      title="每日推荐"
      subtitle="根据你的口味每天更新"
      coverUrl={null}
      coverIcon="musical-notes"
      emptyText="今天的推荐还在路上"
      loadPage={loadPage}
    />
  );
}
