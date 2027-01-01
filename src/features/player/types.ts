export type PlayerTrack = {
  /** 播放用音频 hash，全流程主键。 */
  hash: string;
  title: string;
  artist: string;
  album?: string;
  coverUrl: string | null;
  albumId?: string;
  albumAudioId?: string;
  durationMs?: number;
  vip?: boolean;
  /** 可用最高音质：sq=无损，hq=320k；缺省为普通音质。 */
  quality?: 'sq' | 'hq';
  /** 歌曲在所属歌单里的实例 ID，仅来自歌单曲目接口；从歌单移除歌曲必须用它。 */
  fileid?: string;
  /** 曲目来源；cloud=云盘，qq=QQ音乐。 */
  source?: 'cloud' | 'qq';
  /** QQ 音乐媒体 MID（取播放地址用，可能和歌曲 MID 不同）。 */
  mediaMid?: string;
  /** QQ 音乐数字歌曲 ID。 */
  songId?: number;
  /** QQ 音乐歌曲类型（写歌单时使用）。 */
  songType?: number;
  /** 第一位歌手的 QQ 音乐 MID。 */
  artistMid?: string;
  /** 专辑 MID。 */
  albumMid?: string;
};

export type PlayMode = 'sequence' | 'shuffle' | 'single';

export type LyricLine = {
  timeMs: number;
  text: string;
  /** KRC 翻译（type=1，中文译文） */
  translation?: string;
  /** KRC 音译/罗马音（type=0） */
  transliteration?: string;
};

export type LyricsStatus = 'idle' | 'loading' | 'ready' | 'empty' | 'error';
