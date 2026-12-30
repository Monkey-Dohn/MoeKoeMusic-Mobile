import { useCallback } from 'react';

import { TrackCollectionScreen } from '@/components/ui/track-collection-screen';
import { fetchGuessSongs } from '@/features/home/load-home-data';

export default function GuessScreen() {
  const loadPage = useCallback(async (page: number) => {
    if (page > 1) {
      return { tracks: [], hasMore: false };
    }
    const tracks = await fetchGuessSongs();
    return { tracks, hasMore: false, total: tracks.length };
  }, []);

  return (
    <TrackCollectionScreen
      collectionKey="guess-like"
      title="猜你喜欢"
      subtitle="根据你的播放口味实时推荐"
      coverUrl={null}
      coverIcon="sparkles"
      emptyText="暂时没有猜你喜欢的内容"
      loadPage={loadPage}
    />
  );
}
