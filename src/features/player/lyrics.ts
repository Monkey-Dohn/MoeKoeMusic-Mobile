import { Buffer } from 'buffer';

import { fetchQQLyric, parseQQLyric } from '@/features/qq/qq-api';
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
const KRC_LANGUAGE = /\[language:([^\]]+)\]/;

type KrcLanguageTexts = {
  translation?: string[];
  transliteration?: string[];
};

/**
 * 解析 KRC 的 [language:base64] 翻译块。
 * JSON 结构：{ content: [{ type: 1(翻译) | 0(音译), lyricContent: string[][] }] }
 * 每个条目里的行数组与 KRC 时间戳行按原始行索引一一对应（包含空行），
 * 因此解析主歌词时必须保留原始行号再挂载译文，不能先过滤空行。
 */
function parseKrcLanguage(content: string): KrcLanguageTexts {
  const match = content.match(KRC_LANGUAGE);
  if (!match) {
    return {};
  }

  try {
    const decoded = Buffer.from(match[1], 'base64').toString('utf8');
    const parsed: unknown = JSON.parse(decoded);
    const entries = toRecords(toRecord(parsed).content);
    const result: KrcLanguageTexts = {};

    for (const entry of entries) {
      const type = Number(entry.type);
      const rows = Array.isArray(entry.lyricContent) ? entry.lyricContent : [];
      const texts = rows.map((row) =>
        Array.isArray(row)
          ? row.map((part) => String(part ?? '')).join('').trim()
          : ''
      );
      if (type === 1 && !result.translation) {
        result.translation = texts;
      } else if (type === 0 && !result.transliteration) {
        result.transliteration = texts;
      }
    }

    return result;
  } catch {
    // 翻译块损坏时只显示原歌词，不影响主歌词加载
    return {};
  }
}

export function parseKrc(content: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const language = parseKrcLanguage(content);
  const hasTranslation = Boolean(language.translation?.some((item) => item.trim().length > 0));
  let sourceIndex = -1;

  for (const rawLine of content.split(/\r?\n/)) {
    const match = rawLine.match(KRC_LINE);
    if (!match) {
      continue;
    }

    sourceIndex += 1;
    const timeMs = Number(match[1]);
    const text = match[2].replace(KRC_WORD, '').trim();
    if (!Number.isFinite(timeMs) || !text) {
      continue;
    }

    const translationRaw = language.translation?.[sourceIndex]?.trim() ?? '';
    const transliterationRaw = language.transliteration?.[sourceIndex]?.trim() ?? '';
    const translation = translationRaw && translationRaw !== text ? translationRaw : '';
    const transliteration =
      !hasTranslation && transliterationRaw && transliterationRaw !== text ? transliterationRaw : '';

    lines.push({
      timeMs,
      text,
      ...(translation ? { translation } : {}),
      ...(transliteration ? { transliteration } : {}),
    });
  }

  return lines
    .sort((a, b) => a.timeMs - b.timeMs)
    .filter((line, index, list) => index === 0 || line.timeMs !== list[index - 1].timeMs || line.text !== list[index - 1].text);
}

/** 按 hash 搜索歌词；找不到时用“歌名+歌手”兜底搜索，再下载解码 KRC。 */
export async function loadLyricLines(track: PlayerTrack): Promise<LyricLine[]> {
  if (track.source === 'qq') {
    try {
      const result = await fetchQQLyric(track.hash);
      return parseQQLyric(result.lyric, result.trans);
    } catch {
      return [];
    }
  }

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
