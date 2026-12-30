import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { TrackCollectionScreen } from '@/components/ui/track-collection-screen';
import { fetchAudiobookTracks } from '@/features/audiobook/audiobook-api';

export default function AudiobookScreen() {
  const params = useLocalSearchParams<{
    id: string;
    name?: string;
    cover?: string;
    author?: string;
    intro?: string;
  }>();
  const albumId = typeof params.id === 'string' ? params.id : '';
  const name = typeof params.name === 'string' && params.name ? params.name : '听书';
  const cover = typeof params.cover === 'string' && params.cover ? params.cover : null;
  const author = typeof params.author === 'string' ? params.author : '';
  const intro = typeof params.intro === 'string' ? params.intro : '';
  const subtitle = [author, intro].filter(Boolean).join(' · ');

  const loadPage = useCallback(
    async (page: number) => {
      const result = await fetchAudiobookTracks(albumId, page, cover);
      return {
        tracks: result.tracks,
        hasMore: result.hasMore,
        total: result.total,
      };
    },
    [albumId, cover]
  );

  return (
    <TrackCollectionScreen
      collectionKey={`audiobook-${albumId}`}
      title={name}
      subtitle={subtitle}
      coverUrl={cover}
      emptyText="这本听书暂时没有音频"
      loadPage={loadPage}
    />
  );
}
