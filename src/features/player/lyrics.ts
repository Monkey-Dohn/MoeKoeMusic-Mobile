import { mobileApi } from '@/lib/kugou-api';

import type { LyricLine, PlayerTrack } from './types';

type UnknownRecord = Record<string, unknown>;

function toRecord(value: unknown): UnknownRecord {
  return value && typeof value === 'object' ? (value as UnknownRecord) : {};
}

function toRecords(value: unknown): UnknownRecord[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is UnknownRecord => Boolean(item) && typeof item === 'object');
}

const KRC_LINE = /^\[(\d+),\d+\](.*)$/;
const KRC_WORD = /<\d+,\d+,\d+>/g;

export function parseKrc(content: string): LyricLine[] {
  const lines: LyricLine[] = [];

  for (const rawLine of content.split(/\r?\n/)) {
    const match = rawLine.match(KRC_LINE);
    if (!match) {
      continue;
    }

    const timeMs = Number(match[1]);
    const text = match[2].replace(KRC_WORD, '').trim();
    if (Number.isFinite(timeMs) && text) {
      lines.push({ timeMs, text });
    }
  }

  return lines
    .sort((a, b) => a.timeMs - b.timeMs)
    .filter((line, index, list) => index === 0 || line.timeMs !== list[index - 1].timeMs || line.text !== list[index - 1].text);
}

/** 按 hash 搜索歌词；找不到时用“歌名+歌手”兜底搜索，再下载解码 KRC。 */
export async function loadLyricLines(track: PlayerTrack): Promise<LyricLine[]> {
  const searchByHash = await mobileApi.search_lyric({
    hash: track.hash,
    duration: track.durationMs ?? 0,
  });
  let candidates =
    searchByHash.status === 200
      ? toRecords(toRecord(searchByHash.body).candidates)
      : [];

  if (!candidates.length && track.title) {
    const keyword = `${track.title} ${track.artist || ''}`.trim();
    const searchByKeyword = await mobileApi.search_lyric({
      keywords: keyword,
      duration: track.durationMs ?? 0,
    });
    if (searchByKeyword.status === 200) {
      candidates = toRecords(toRecord(searchByKeyword.body).candidates);
    }
  }

  const usable = candidates.filter((item) => item.id && item.accesskey);
  // 多个候选时优先歌名/歌手都对得上的，避免同歌名的翻唱版歌词串台。
  const norm = (value: unknown) =>
    String(value ?? '').toLowerCase().replace(/[\s()（）\[\]【】·\-_.]/g, '');
  const title = norm(track.title);
  const artist = norm(track.artist);
  const candidate =
    usable.find((item) => {
      const song = norm(item.song);
      const singer = norm(item.singer);
      const titleOk = !title || !song || song === title || song.includes(title) || title.includes(song);
      const singerOk = !artist || !singer || singer.includes(artist) || artist.includes(singer);
      return titleOk && singerOk && song && song !== '纯音乐';
    }) ?? usable[0];
  if (!candidate?.id || !candidate.accesskey) {
    return [];
  }

  const lyricResponse = await mobileApi.lyric({
    id: String(candidate.id),
    accesskey: String(candidate.accesskey),
    fmt: 'krc',
    decode: true,
  });
  const content = toRecord(lyricResponse.body).decodeContent;
  if (lyricResponse.status !== 200 || typeof content !== 'string') {
    throw new Error('歌词获取失败');
  }

  return parseKrc(content);
}

export function findActiveLyricIndex(lines: LyricLine[], positionMs: number): number {
  if (!lines.length) {
    return -1;
  }

  let low = 0;
  let high = lines.length - 1;
  let result = -1;

  while (low <= high) {
    const middle = (low + high) >> 1;
    if (lines[middle].timeMs <= positionMs) {
      result = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }

  return result;
}
