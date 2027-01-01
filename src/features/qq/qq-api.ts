import { Buffer } from 'buffer';
import * as SecureStore from 'expo-secure-store';

import type { PlayerTrack } from '@/features/player/types';

type AnyRecord = Record<string, any>;

const ACCOUNT_KEY = 'qq_lite_account_v1';
const SIGN_CACHE_KEY = 'qq_lite_sign_cache_v1';

export type QQAccount = {
  cookie: string;
  musicid: string;
  musickey: string;
  nickname: string;
  avatar: string;
};

export type QQSignInInfo = {
  qualified: boolean;
  signedToday: boolean;
  expireTime: number;
};

export type QQSignInResult = {
  success: boolean;
  alreadyDone: boolean;
  expireTime: number;
  rewardSeconds: number;
  message: string;
};

let account: QQAccount | null = null;
let hydrated = false;
let hydratePromise: Promise<QQAccount | null> | null = null;

function asRecord(value: unknown): AnyRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as AnyRecord) : {};
}

function text(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
}

function parseCookieString(raw: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const index = part.indexOf('=');
    if (index <= 0) continue;
    result[part.slice(0, index).trim()] = part.slice(index + 1).trim();
  }
  return result;
}

function hash33(value: string, seed = 5381): number {
  let hash = seed;
  for (let i = 0; i < value.length; i += 1) {
    hash += (hash << 5) + value.charCodeAt(i);
    hash &= 0x7fffffff;
  }
  return hash;
}

export function getQQAccount(): QQAccount | null {
  return account;
}

export async function hydrateQQAccount(): Promise<QQAccount | null> {
  if (hydrated) return account;
  if (!hydratePromise) {
    hydratePromise = SecureStore.getItemAsync(ACCOUNT_KEY)
      .then((raw) => {
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as QQAccount;
            if (parsed?.musicid && parsed?.musickey && parsed?.cookie) {
              account = parsed;
            }
          } catch {
            // 损坏的登录信息直接丢弃
          }
        }
        hydrated = true;
        return account;
      })
      .catch(() => {
        hydrated = true;
        return null;
      });
  }
  return hydratePromise;
}

export function extractQQAccountFromCookie(rawCookie: string): QQAccount | null {
  const cookies = parseCookieString(rawCookie);
  const rawUin = text(cookies.uin, cookies.musicid, cookies.qqmusic_uin, cookies.wxuin);
  const musicid = rawUin.replace(/^o/i, '').replace(/\D/g, '');
  const musickey = text(
    cookies.qm_keyst,
    cookies.qqmusic_key,
    cookies.musickey,
    cookies.music_key,
    cookies.p_skey
  );
  if (!musicid || !musickey) return null;
  return {
    cookie: rawCookie.trim(),
    musicid,
    musickey,
    nickname: '',
    avatar: '',
  };
}

async function fetchQQProfile(target: QQAccount): Promise<{ nickname: string; avatar: string }> {
  const gtk = hash33(target.musickey, 5381);
  const url =
    'https://c6.y.qq.com/rsc/fcgi-bin/fcg_get_profile_homepage.fcg' +
    `?g_tk=${gtk}&format=json&inCharset=utf-8&outCharset=utf-8&notice=0&cid=205360838` +
    `&needNewCode=0&loginUin=${target.musicid}&hostUin=0&userid=${target.musicid}&reqfrom=1`;
  const response = await fetch(url, {
    headers: {
      Cookie: target.cookie,
      Referer: 'https://y.qq.com/',
      'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Mobile Safari/537.36',
    },
  });
  const body = asRecord(await response.json());
  const data = asRecord(body.data);
  return {
    nickname: text(data.nickname, data.nick, data.name),
    avatar: text(data.headpic, data.avatarUrl, data.headurl),
  };
}

export async function saveQQAccountFromCookie(rawCookie: string): Promise<QQAccount> {
  const base = extractQQAccountFromCookie(rawCookie);
  if (!base) {
    throw new Error('没有读取到 QQ 音乐登录信息，请确认已经登录成功');
  }
  let nickname = '';
  let avatar = '';
  try {
    const profile = await fetchQQProfile(base);
    nickname = profile.nickname;
    avatar = profile.avatar;
  } catch {
    // 资料读取失败不影响账号保存，稍后可以重试
  }
  const next: QQAccount = { ...base, nickname, avatar };
  account = next;
  hydrated = true;
  hydratePromise = Promise.resolve(next);
  await SecureStore.setItemAsync(ACCOUNT_KEY, JSON.stringify(next));
  return next;
}

export async function refreshQQProfile(): Promise<QQAccount | null> {
  const current = account ?? (await hydrateQQAccount());
  if (!current) return null;
  try {
    const profile = await fetchQQProfile(current);
    if (profile.nickname || profile.avatar) {
      const next = {
        ...current,
        nickname: profile.nickname || current.nickname,
        avatar: profile.avatar || current.avatar,
      };
      account = next;
      await SecureStore.setItemAsync(ACCOUNT_KEY, JSON.stringify(next));
      return next;
    }
  } catch {
    // 保持旧资料
  }
  return current;
}

export async function logoutQQ(): Promise<void> {
  account = null;
  hydrated = true;
  hydratePromise = Promise.resolve(null);
  await SecureStore.deleteItemAsync(ACCOUNT_KEY).catch(() => {});
}

export class QQApiError extends Error {
  code: number;
  data: AnyRecord;

  constructor(message: string, code = 0, data: AnyRecord = {}) {
    super(message);
    this.name = 'QQApiError';
    this.code = code;
    this.data = data;
  }
}

async function qqCgi(module: string, method: string, param: AnyRecord): Promise<AnyRecord> {
  const current = account ?? (await hydrateQQAccount());
  const musicid = current?.musicid || '0';
  const musickey = current?.musickey || '';
  const gtk = musickey ? hash33(musickey, 5381) : 5381;
  const comm: AnyRecord = {
    ct: 24,
    cv: 4747474,
    platform: 'yqq.json',
    chid: '0',
    uin: musicid,
    g_tk: gtk,
    g_tk_new_20200303: gtk,
    format: 'json',
    inCharset: 'utf-8',
    outCharset: 'utf-8',
    notice: 0,
    need_new_code: 1,
  };
  if (current) {
    comm.qq = musicid;
    comm.authst = musickey;
    comm.tmeLoginType = '1';
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Referer: 'https://y.qq.com/',
    'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Mobile Safari/537.36',
  };
  if (current?.cookie) {
    headers.Cookie = current.cookie;
  }
  const response = await fetch('https://u.y.qq.com/cgi-bin/musicu.fcg', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      comm,
      req_0: { module, method, param },
    }),
  });
  const body = asRecord(await response.json());
  const result = asRecord(body.req_0);
  const code = Number(result.code ?? 0);
  if (code !== 0) {
    throw new QQApiError(text(result.msg, result.message, `QQ 音乐接口错误（${code}）`), code, asRecord(result.data));
  }
  return asRecord(result.data);
}

export function qqSongToTrack(raw: unknown): PlayerTrack | null {
  const item = asRecord(raw);
  const mid = text(item.mid, item.songmid, item.songMid);
  if (!mid) return null;
  const file = asRecord(item.file);
  const album = asRecord(item.album);
  const singerList = Array.isArray(item.singer) ? item.singer.map(asRecord) : [];
  const singer = singerList.length
    ? singerList
        .map((entry) => text(entry.name, entry.title))
        .filter(Boolean)
        .join('/')
    : text(item.singerName, item.singer);
  const artistMid = text(singerList[0]?.mid, singerList[0]?.singerMid, item.singerMid);
  const albumMid = text(album.mid, album.albumMid, item.albumMid);
  const cover = text(
    item.cover,
    item.pic,
    albumMid ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${albumMid}.jpg` : ''
  );
  const mediaMid = text(file.media_mid, item.mediaMid, item.strMediaMid, mid);
  const interval = Number(item.interval ?? 0);
  const songId = Number(item.id ?? item.songId ?? 0);
  const rawType = Number(item.type ?? 0);
  return {
    hash: mid,
    title: text(item.name, item.title, item.songname) || '未知歌曲',
    artist: singer || text(item.singerName) || '未知歌手',
    album: text(album.name, album.title, item.albumName, item.albumname) || undefined,
    coverUrl: cover || null,
    durationMs: Number.isFinite(interval) && interval > 0 ? interval * 1000 : undefined,
    mediaMid,
    songId: Number.isFinite(songId) && songId > 0 ? songId : undefined,
    songType: Number.isFinite(rawType) ? rawType : 0,
    artistMid: artistMid || undefined,
    albumMid: albumMid || undefined,
    source: 'qq',
  };
}

export async function searchQQSongs(
  keyword: string,
  page = 1,
  num = 20
): Promise<{ tracks: PlayerTrack[]; total: number; hasMore: boolean }> {
  const data = await qqCgi('music.adaptor.SearchAdaptor', 'do_search_v2', {
    searchid: String(Date.now()),
    search_type: 100,
    page_num: num,
    query: keyword,
    page_id: page,
    highlight: 1,
    grp: 1,
  });
  const body = asRecord(data.body);
  const songBlock = asRecord(body.item_song);
  const items = Array.isArray(songBlock.items) ? songBlock.items : [];
  const tracks = items.map(qqSongToTrack).filter((item): item is PlayerTrack => Boolean(item));
  const total = Number(songBlock.total_num ?? tracks.length);
  return {
    tracks,
    total: Number.isFinite(total) ? total : tracks.length,
    hasMore: tracks.length > 0 && page * num < (Number.isFinite(total) ? total : 0),
  };
}

export type QQToplist = {
  topId: number;
  title: string;
  subtitle: string;
  coverUrl: string | null;
};

export async function fetchQQToplists(): Promise<QQToplist[]> {
  const data = await qqCgi('music.musicToplist.Toplist', 'GetAll', {});
  const groups = Array.isArray(data.group) ? data.group : [];
  const lists: QQToplist[] = [];
  for (const group of groups) {
    const items = Array.isArray(asRecord(group).toplist) ? asRecord(group).toplist : [];
    for (const item of items) {
      const record = asRecord(item);
      const topId = Number(record.topId ?? 0);
      if (!topId) continue;
      lists.push({
        topId,
        title: text(record.title, record.titleDetail) || '排行榜',
        subtitle: text(record.titleShare, record.updateTips, record.period),
        coverUrl:
          text(record.frontPicUrl, record.mbFrontPicUrl, record.mbHeadPicUrl, record.headPicUrl) || null,
      });
    }
  }
  return lists;
}

export async function fetchQQTopSongs(
  topId: number,
  page = 1,
  num = 30
): Promise<{ tracks: PlayerTrack[]; total: number; hasMore: boolean }> {
  const data = await qqCgi('music.musicToplist.Toplist', 'GetDetail', {
    topId,
    offset: Math.max(0, page - 1) * num,
    num,
  });
  const detail = asRecord(data.data);
  const richList = Array.isArray(data.songInfoList) ? data.songInfoList : [];
  const fallbackList = Array.isArray(data.song) ? data.song : [];
  const sourceList = richList.length ? richList : fallbackList;
  const tracks = sourceList.map(qqSongToTrack).filter((item): item is PlayerTrack => Boolean(item));
  const total = Number(detail.totalNum ?? data.total ?? tracks.length);
  return {
    tracks,
    total: Number.isFinite(total) ? total : tracks.length,
    hasMore: tracks.length > 0 && page * num < (Number.isFinite(total) ? total : 0),
  };
}

export async function fetchQQGuessRecommend(num = 30): Promise<PlayerTrack[]> {
  const data = await qqCgi('music.radioProxy.MbTrackRadioSvr', 'get_radio_track', {
    id: 99,
    num,
    from: 0,
    scene: 0,
    song_ids: [],
  });
  const list = Array.isArray(data.tracks) ? data.tracks : [];
  return list
    .map((entry) => {
      const record = asRecord(entry);
      return qqSongToTrack(record.track ?? record.songInfo ?? record.song ?? record);
    })
    .filter((item): item is PlayerTrack => Boolean(item));
}

export async function fetchQQSignInInfo(): Promise<QQSignInInfo> {
  const data = await qqCgi('MusicConcise.signInActivity.SignInActivityCgi', 'GetSignInInfo', {});
  const info = asRecord(data.info);
  return {
    qualified: Boolean(info.qualified),
    signedToday: Boolean(info.signedToday),
    expireTime: Number(data.expireTime ?? 0),
  };
}

export async function claimQQSignIn(): Promise<QQSignInResult> {
  const data = await qqCgi('MusicConcise.signInActivity.SignInActivityCgi', 'SignIn', {});
  const info = asRecord(data.info);
  const hasExplicitSuccess = typeof data.success === 'boolean';
  const success = hasExplicitSuccess ? Boolean(data.success) : Object.keys(data).length > 0;
  const alreadyDone = !success && Boolean(info.signedToday);
  const expireTime = Number(data.expireTime ?? 0);
  const rewardSeconds = Number(data.rewardSeconds ?? 0);
  const result: QQSignInResult = {
    success,
    alreadyDone,
    expireTime,
    rewardSeconds,
    message: success
      ? '今日畅听卡领取成功'
      : alreadyDone
        ? '今天已经领过了，明天再来'
        : '领取失败，请稍后重试',
  };
  if (success || alreadyDone) {
    await SecureStore.setItemAsync(
      SIGN_CACHE_KEY,
      JSON.stringify({ date: new Date().toDateString(), expireTime })
    ).catch(() => {});
  }
  return result;
}

export async function getCachedSignIn(): Promise<{ date: string; expireTime: number } | null> {
  try {
    const raw = await SecureStore.getItemAsync(SIGN_CACHE_KEY);
    return raw ? (JSON.parse(raw) as { date: string; expireTime: number }) : null;
  } catch {
    return null;
  }
}

/** 解析 QQ 音乐旧版歌词接口返回的 LRC 与翻译。 */
export function parseQQLyric(lyricText: string, transText = ''): import('@/features/player/types').LyricLine[] {
  const timePattern = /\[(\d{1,3}):(\d{1,2})(?:\.(\d{1,3}))?\]/g;
  const parseTime = (match: RegExpExecArray) => {
    const minutes = Number(match[1]);
    const seconds = Number(match[2]);
    const fraction = match[3] ? Number(match[3].padEnd(3, '0')) : 0;
    return minutes * 60_000 + seconds * 1000 + fraction;
  };
  const parseLines = (text: string): Map<number, string> => {
    const map = new Map<number, string>();
    for (const rawLine of (text || '').split(/\r?\n/)) {
      const times: number[] = [];
      timePattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = timePattern.exec(rawLine))) {
        times.push(parseTime(match));
      }
      if (!times.length) continue;
      const content = rawLine.replace(timePattern, '').trim();
      if (!content || /^(作词|作曲|编曲|制作人|词：|曲：|编曲：)/.test(content)) continue;
      for (const time of times) {
        map.set(time, content);
      }
    }
    return map;
  };
  const lyricsMap = parseLines(lyricText);
  const transMap = parseLines(transText);
  return [...lyricsMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([timeMs, content]) => {
      const translation = transMap.get(timeMs);
      return {
        timeMs,
        text: content,
        ...(translation && translation !== content ? { translation } : {}),
      };
    });
}

function randomGuid(): string {
  let out = '';
  for (let i = 0; i < 16; i += 1) out += Math.floor(Math.random() * 10);
  return out;
}

export async function resolveQQSongUrl(
  track: PlayerTrack
): Promise<{ uri: string; durationMs: number; trial?: boolean }> {
  const current = account ?? (await hydrateQQAccount());
  if (!current?.musickey) {
    throw new Error('请先登录 QQ 音乐');
  }
  const mediaMid = track.mediaMid || track.hash;
  const output: Record<string, string> = {};
  const filenames = [`M800${mediaMid}.mp3`, `M500${mediaMid}.mp3`];
  const guid = randomGuid();
  let purl = '';
  let lastMessage = '';
  for (const filename of filenames) {
    try {
      const data = await qqCgi('music.vkey.GetVkey', 'UrlGetVkey', {
        uin: current.musicid,
        filename: [filename],
        guid,
        songmid: [track.hash],
        songtype: [0],
        ctx: 0,
      });
      const info = Array.isArray(data.midurlinfo) ? asRecord(data.midurlinfo[0]) : {};
      const candidate = text(info.purl);
      if (candidate) {
        purl = candidate;
        output.url = candidate;
        break;
      }
      lastMessage = text(info.errtype, info.result, data.msg);
    } catch (error) {
      if (error instanceof QQApiError && error.code === 1000) {
        throw new Error('QQ 音乐登录已失效，请重新登录');
      }
      lastMessage = error instanceof Error ? error.message : '';
    }
  }
  if (!purl) {
    if (/104003|104009|invalidq/i.test(lastMessage)) {
      throw new Error('QQ 音乐登录已失效，请重新登录');
    }
    throw new Error('这首歌暂时无法播放，可能需要会员或暂无版权');
  }
  const uri = /^https?:\/\//i.test(purl)
    ? purl
    : `https://ws.stream.qqmusic.qq.com/${purl.replace(/^\//, '')}`;
  return { uri, durationMs: track.durationMs ?? 0 };
}

export async function fetchQQLyric(songMid: string): Promise<{ lyric: string; trans: string }> {
  const url =
    'https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg' +
    `?songmid=${encodeURIComponent(songMid)}&format=json&nobase64=1&g_tk=5381`;
  const current = account ?? (await hydrateQQAccount());
  const response = await fetch(url, {
    headers: {
      Referer: 'https://y.qq.com/',
      'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Mobile Safari/537.36',
      ...(current?.cookie ? { Cookie: current.cookie } : {}),
    },
  });
  const body = asRecord(await response.json());
  const decode = (value: unknown) => {
    const raw = text(value);
    if (!raw) return '';
    if (/^[A-Za-z0-9+/=\r\n]+$/.test(raw) && !raw.includes('[')) {
      try {
        return Buffer.from(raw, 'base64').toString('utf8');
      } catch {
        return raw;
      }
    }
    return raw;
  };
  return { lyric: decode(body.lyric), trans: decode(body.trans) };
}

export type QQUserPlaylist = {
  id: number;
  dirid?: number;
  title: string;
  coverUrl: string | null;
  songCount: number;
  desc: string;
  playCount?: number;
  creator?: string;
  tags?: string[];
};

export async function fetchQQUserPlaylists(): Promise<QQUserPlaylist[]> {
  const current = account ?? (await hydrateQQAccount());
  if (!current?.musickey) return [];
  const data = await qqCgi('music.musicasset.PlaylistBaseRead', 'GetPlaylistByUin', {
    uin: current.musicid,
  });
  const raw = Array.isArray(data.v_playlist)
    ? data.v_playlist
    : Array.isArray(data.playlist)
      ? data.playlist
      : Array.isArray(data.data)
        ? data.data
        : [];
  const result: QQUserPlaylist[] = [];
  for (const entry of raw) {
    const item = asRecord(entry);
    const id = Number(item.tid ?? item.id ?? item.disstid ?? 0);
    if (!id) continue;
    const cover = text(
      item.picurl,
      item.picUrl,
      item.cover,
      item.logo,
      item.albumPicUrl,
      item.bigpicUrl
    );
    const dirid = Number(item.dirid ?? item.dirId ?? 0);
    result.push({
      id,
      dirid: Number.isFinite(dirid) && dirid > 0 ? dirid : undefined,
      title: text(item.title, item.dissname, item.name) || '未命名歌单',
      coverUrl: cover || null,
      songCount: Number(item.songnum ?? item.songNum ?? item.song_cnt ?? 0) || 0,
      desc: text(item.desc, item.description),
      creator: text(asRecord(item.creator).nick, item.nickname, item.nick),
    });
  }
  return result;
}

export async function fetchQQPlaylistSongs(
  playlistId: number,
  page = 1,
  num = 30
): Promise<{
  title: string;
  coverUrl: string | null;
  dirid: number;
  tracks: PlayerTrack[];
  total: number;
  hasMore: boolean;
}> {
  const data = await qqCgi('music.srfDissInfo.DissInfo', 'CgiGetDiss', {
    disstid: playlistId,
    dirid: 0,
    tag: false,
    song_begin: Math.max(0, page - 1) * num,
    song_num: num,
    userinfo: false,
    orderlist: true,
    onlysonglist: false,
  });
  const info = asRecord(data.dirinfo);
  const raw = Array.isArray(data.songlist) ? data.songlist : [];
  const tracks = raw.map(qqSongToTrack).filter((item): item is PlayerTrack => Boolean(item));
  const total = Number(data.total_song_num ?? data.total ?? tracks.length);
  const cover = text(info.picurl, info.picUrl, info.cover, info.logo);
  const dirid = Number(info.dirid ?? info.dirId ?? 0);
  return {
    title: text(info.title, info.dissname, info.name) || '歌单',
    coverUrl: cover || null,
    dirid: Number.isFinite(dirid) && dirid > 0 ? dirid : 0,
    tracks,
    total: Number.isFinite(total) ? total : tracks.length,
    hasMore: tracks.length > 0 && page * num < (Number.isFinite(total) ? total : 0),
  };
}

// ==================== 扩展：歌单广场 / 歌手 / 专辑 / 收藏 / 写操作 ====================

function qqAlbumCover(albumMid: string): string | null {
  return albumMid ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${albumMid}.jpg` : null;
}

function qqArtistAvatar(mid: string): string | null {
  return mid ? `https://y.gtimg.cn/music/photo_new/T001R300x300M000${mid}.jpg` : null;
}

async function requireQQAccount(): Promise<QQAccount> {
  const current = account ?? (await hydrateQQAccount());
  if (!current?.musickey) throw new Error('请先登录 QQ 音乐');
  return current;
}

export type QQPlaylistSquareItem = QQUserPlaylist & {
  dirid: number;
  playCount: number;
  tags: string[];
};

export async function fetchQQPlaylistSquare(page = 1, num = 20): Promise<{
  items: QQPlaylistSquareItem[];
  hasMore: boolean;
}> {
  const data = await qqCgi('music.playlist.PlaylistSquare', 'GetRecommendFeed', {
    From: Math.max(0, page - 1) * num,
    Size: num,
  });
  const raw = Array.isArray(data.List) ? data.List : Array.isArray(data.list) ? data.list : [];
  const items: QQPlaylistSquareItem[] = [];
  for (const entry of raw) {
    const wrapper = asRecord(entry);
    const basic = asRecord(asRecord(wrapper.Playlist).basic ?? wrapper.basic ?? wrapper);
    const id = Number(basic.tid ?? basic.id ?? basic.dissid ?? 0);
    if (!id) continue;
    const coverObj = asRecord(basic.cover);
    const cover = text(coverObj.default_url, coverObj.medium_url, basic.picurl, basic.coverUrl);
    const dirid = Number(basic.dirid ?? basic.dirId ?? 0);
    const creator = asRecord(basic.creator);
    const tagsRaw = Array.isArray(basic.v_tag) ? basic.v_tag : [];
    items.push({
      id,
      dirid: Number.isFinite(dirid) && dirid > 0 ? dirid : 0,
      title: text(basic.title, basic.dissname, basic.name) || '推荐歌单',
      coverUrl: cover || null,
      songCount: Number(basic.song_cnt ?? basic.songnum ?? basic.songNum ?? 0) || 0,
      desc: text(basic.desc, basic.description),
      playCount: Number(basic.play_cnt ?? basic.playCount ?? basic.listennum ?? 0) || 0,
      creator: text(creator.nick, basic.nickname),
      tags: tagsRaw.map((tag) => text(asRecord(tag).name)).filter(Boolean).slice(0, 3),
    });
  }
  return { items, hasMore: Boolean(data.HasMore ?? data.hasMore) && items.length > 0 };
}

export type QQArtist = {
  mid: string;
  name: string;
  avatarUrl: string | null;
};

export async function fetchQQArtistSongs(mid: string, page = 1, num = 30): Promise<{
  tracks: PlayerTrack[];
  total: number;
  hasMore: boolean;
}> {
  if (!mid) throw new Error('歌手 MID 为空');
  const data = await qqCgi('musichall.song_list_server', 'GetSingerSongList', {
    singerMid: mid,
    order: 1,
    number: num,
    begin: Math.max(0, page - 1) * num,
  });
  const raw = Array.isArray(data.songList) ? data.songList : [];
  const tracks = raw
    .map((entry) => qqSongToTrack(asRecord(asRecord(entry).songInfo ?? entry)))
    .filter((item): item is PlayerTrack => Boolean(item));
  const total = Number(data.totalNum ?? data.total ?? tracks.length);
  const safeTotal = Number.isFinite(total) ? total : tracks.length;
  return {
    tracks,
    total: safeTotal,
    hasMore: tracks.length > 0 && page * num < safeTotal,
  };
}

export type QQAlbum = {
  mid: string;
  id?: number;
  name: string;
  coverUrl: string | null;
  artist: string;
  artistMid?: string;
  publishDate?: string;
  songCount?: number;
  albumType?: string;
  description?: string;
};

export async function fetchQQArtistAlbums(mid: string, page = 1, num = 20): Promise<{
  items: QQAlbum[];
  total: number;
  hasMore: boolean;
}> {
  if (!mid) throw new Error('歌手 MID 为空');
  const data = await qqCgi('music.musichallAlbum.AlbumListServer', 'GetAlbumList', {
    singerMid: mid,
    order: 1,
    number: num,
    begin: Math.max(0, page - 1) * num,
  });
  const raw = Array.isArray(data.albumList) ? data.albumList : [];
  const items: QQAlbum[] = [];
  for (const entry of raw) {
    const item = asRecord(entry);
    const albumMid = text(item.albumMid, item.mid);
    if (!albumMid) continue;
    const albumId = Number(item.albumID ?? item.id ?? 0);
    items.push({
      mid: albumMid,
      id: Number.isFinite(albumId) && albumId > 0 ? albumId : undefined,
      name: text(item.albumName, item.name) || '未知专辑',
      coverUrl: text(item.picurl, item.picUrl) || qqAlbumCover(albumMid),
      artist: text(item.singerName, item.singer) || '未知歌手',
      artistMid: mid,
      publishDate: text(item.publishDate, item.time_public),
      songCount: Number(item.totalNum ?? item.songnum ?? 0) || undefined,
      albumType: text(item.albumType),
    });
  }
  const total = Number(data.total ?? items.length);
  const safeTotal = Number.isFinite(total) ? total : items.length;
  return { items, total: safeTotal, hasMore: items.length > 0 && page * num < safeTotal };
}

export async function fetchQQAlbumDetail(albumMid: string): Promise<QQAlbum> {
  const data = await qqCgi('music.musichallAlbum.AlbumInfoServer', 'GetAlbumDetail', {
    albumMId: albumMid,
  });
  const basic = asRecord(data.basicInfo ?? data.album ?? data);
  const singerWrap = asRecord(data.singer);
  const singersRaw = Array.isArray(singerWrap.singerList)
    ? singerWrap.singerList
    : Array.isArray(data.singers)
      ? data.singers
      : [];
  const singers = singersRaw.map(asRecord);
  const artist = singers.map((item) => text(item.name)).filter(Boolean).join('/');
  const mid = text(basic.albumMid, basic.mid, albumMid);
  const id = Number(basic.albumID ?? basic.id ?? 0);
  return {
    mid,
    id: Number.isFinite(id) && id > 0 ? id : undefined,
    name: text(basic.albumName, basic.name, basic.title) || '未知专辑',
    coverUrl: text(basic.picUrl, basic.pic, basic.cover) || qqAlbumCover(mid),
    artist: artist || text(basic.singerName, basic.singer) || '未知歌手',
    artistMid: text(singers[0]?.mid, singers[0]?.singerMid) || undefined,
    publishDate: text(basic.publishDate, basic.time_public),
    description: text(basic.desc, basic.description),
    albumType: text(basic.albumType),
  };
}

export async function fetchQQAlbumSongs(albumMid: string, page = 1, num = 30): Promise<{
  tracks: PlayerTrack[];
  total: number;
  hasMore: boolean;
}> {
  if (!albumMid) throw new Error('专辑 MID 为空');
  const data = await qqCgi('music.musichallAlbum.AlbumSongList', 'GetAlbumSongList', {
    albumMid,
    begin: Math.max(0, page - 1) * num,
    num,
  });
  const raw = Array.isArray(data.songList) ? data.songList : [];
  const tracks = raw
    .map((entry) => qqSongToTrack(asRecord(asRecord(entry).songInfo ?? entry)))
    .filter((item): item is PlayerTrack => Boolean(item));
  const total = Number(data.totalNum ?? data.total ?? tracks.length);
  const safeTotal = Number.isFinite(total) ? total : tracks.length;
  return {
    tracks,
    total: safeTotal,
    hasMore: tracks.length > 0 && page * num < safeTotal,
  };
}

export async function searchQQSmartSuggestions(keyword: string): Promise<{
  singers: QQArtist[];
  albums: QQAlbum[];
}> {
  const query = keyword.trim();
  if (!query) return { singers: [], albums: [] };
  const url =
    'https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?format=json&key=' +
    encodeURIComponent(query);
  const current = account ?? (await hydrateQQAccount());
  const response = await fetch(url, {
    headers: {
      Referer: 'https://y.qq.com/',
      'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Mobile Safari/537.36',
      ...(current?.cookie ? { Cookie: current.cookie } : {}),
    },
  });
  const body = asRecord(await response.json());
  const data = asRecord(body.data);
  const singerRaw = Array.isArray(asRecord(data.singer).itemlist)
    ? asRecord(data.singer).itemlist
    : [];
  const albumRaw = Array.isArray(asRecord(data.album).itemlist) ? asRecord(data.album).itemlist : [];
  const singers: QQArtist[] = [];
  for (const entry of singerRaw) {
    const item = asRecord(entry);
    const mid = text(item.mid, item.id);
    if (!mid) continue;
    singers.push({
      mid,
      name: text(item.name) || '未知歌手',
      avatarUrl: text(item.pic) || qqArtistAvatar(mid),
    });
  }
  const albums: QQAlbum[] = [];
  for (const entry of albumRaw) {
    const item = asRecord(entry);
    const mid = text(item.mid, item.id);
    if (!mid) continue;
    albums.push({
      mid,
      name: text(item.name) || '未知专辑',
      coverUrl: text(item.pic) || qqAlbumCover(mid),
      artist: text(item.singer) || '未知歌手',
    });
  }
  return { singers, albums };
}

export async function fetchQQFavoriteSongs(page = 1, num = 50): Promise<{
  tracks: PlayerTrack[];
  total: number;
  hasMore: boolean;
}> {
  await requireQQAccount();
  const data = await qqCgi('music.srfDissInfo.DissInfo', 'CgiGetDiss', {
    disstid: 0,
    dirid: 201,
    tag: true,
    song_begin: Math.max(0, page - 1) * num,
    song_num: num,
    userinfo: true,
    orderlist: true,
  });
  const raw = Array.isArray(data.songlist) ? data.songlist : [];
  const tracks = raw.map(qqSongToTrack).filter((item): item is PlayerTrack => Boolean(item));
  const total = Number(data.total_song_num ?? data.total ?? tracks.length);
  const safeTotal = Number.isFinite(total) ? total : tracks.length;
  return {
    tracks,
    total: safeTotal,
    hasMore: tracks.length > 0 && page * num < safeTotal,
  };
}

function toSonglistWriteType(songType?: number): number {
  const value = Number(songType ?? 0);
  if (value === 0 || value === 1) return 0;
  if ([5, 111, 112, 113].includes(value)) return value;
  return 1;
}

function songWritePayload(track: PlayerTrack): { songId: number; songType: number } {
  const songId = Number(track.songId ?? 0);
  if (!Number.isFinite(songId) || songId <= 0) {
    throw new Error('这首歌缺少 QQ 音乐歌曲 ID，无法操作');
  }
  return { songId, songType: toSonglistWriteType(track.songType) };
}

function checkPlaylistWrite(data: AnyRecord, label: string): void {
  const ret = data.retCode ?? data.ret_code;
  if (ret !== undefined && ret !== null) {
    if (Number(ret) !== 0) throw new Error(`${label}失败（${ret}）`);
    return;
  }
  if (Object.keys(data).length === 0) throw new Error(`${label}失败，请稍后重试`);
}

async function qqPlaylistWrite(
  method: 'AddSonglist' | 'DelSonglist',
  dirid: number,
  tid: number,
  track: PlayerTrack,
  label: string
): Promise<void> {
  await requireQQAccount();
  if (!Number.isFinite(dirid) || dirid <= 0) throw new Error('歌单目录 ID 无效，请刷新歌单后重试');
  const info = songWritePayload(track);
  const data = await qqCgi('music.musicasset.PlaylistDetailWrite', method, {
    dirId: dirid,
    tid: Number.isFinite(tid) ? tid : 0,
    bFmtUtf8: true,
    v_songInfo: [{ songId: info.songId, songType: info.songType }],
  });
  checkPlaylistWrite(data, label);
}

export async function likeQQSong(track: PlayerTrack): Promise<void> {
  await qqPlaylistWrite('AddSonglist', 201, 0, track, '收藏');
}

export async function unlikeQQSong(track: PlayerTrack): Promise<void> {
  await qqPlaylistWrite('DelSonglist', 201, 0, track, '取消喜欢');
}

export async function addQQSongToPlaylist(
  tid: number,
  dirid: number,
  track: PlayerTrack
): Promise<void> {
  await qqPlaylistWrite('AddSonglist', dirid, tid, track, '添加到歌单');
}

export async function removeQQSongFromPlaylist(
  tid: number,
  dirid: number,
  track: PlayerTrack
): Promise<void> {
  await qqPlaylistWrite('DelSonglist', dirid, tid, track, '移出歌单');
}

export async function createQQPlaylist(name: string): Promise<QQUserPlaylist> {
  await requireQQAccount();
  const dirName = name.trim();
  if (!dirName) throw new Error('歌单名称不能为空');
  const data = await qqCgi('music.musicasset.PlaylistBaseWrite', 'AddPlaylist', { dirName });
  const ret = data.retCode ?? data.ret_code;
  if (ret !== undefined && ret !== null && Number(ret) !== 0) {
    throw new Error(`创建歌单失败（${ret}）`);
  }
  const result = asRecord(data.result);
  const id = Number(result.tid ?? result.id ?? data.tid ?? data.id ?? 0);
  const dirid = Number(result.dirId ?? result.dirid ?? data.dirId ?? data.dirid ?? 0);
  if (!id) throw new Error('创建歌单失败，请稍后重试');
  return {
    id,
    dirid: Number.isFinite(dirid) && dirid > 0 ? dirid : undefined,
    title: text(result.dirName, result.name, data.dirName, data.name) || dirName,
    coverUrl: null,
    songCount: 0,
    desc: '',
  };
}

export async function searchQQPlaylists(
  keyword: string,
  page = 1,
  num = 20
): Promise<{ items: QQPlaylistSquareItem[]; total: number; hasMore: boolean }> {
  const query = keyword.trim();
  if (!query) return { items: [], total: 0, hasMore: false };
  const data = await qqCgi('music.adaptor.SearchAdaptor', 'do_search_v2', {
    searchid: String(Date.now()),
    search_type: 3,
    num_per_page: num,
    query,
    page_num: page,
    highlight: true,
    grp: true,
    selectors: {},
    vec_selectors: [],
  });
  const body = asRecord(data.body);
  const block = asRecord(body.item_songlist);
  const list = Array.isArray(block.items)
    ? block.items
    : Array.isArray(asRecord(body.songlist).list)
      ? asRecord(body.songlist).list
      : [];
  const items: QQPlaylistSquareItem[] = [];
  for (const entry of list) {
    const item = asRecord(entry);
    const id = Number(item.dissid ?? item.tid ?? item.id ?? 0);
    if (!id) continue;
    const dirid = Number(item.dirid ?? item.dirId ?? 0);
    const coverObj = asRecord(item.cover);
    items.push({
      id,
      dirid: Number.isFinite(dirid) && dirid > 0 ? dirid : 0,
      title: text(item.dissname, item.title, item.name) || '歌单',
      coverUrl: text(coverObj.default_url, item.imgurl, item.picurl, item.cover) || null,
      songCount: Number(item.songnum ?? item.song_cnt ?? item.songNum ?? 0) || 0,
      desc: text(item.desc, item.description),
      playCount: Number(item.listennum ?? item.play_cnt ?? 0) || 0,
      creator: text(asRecord(item.creator).name, item.nickname, item.creator && typeof item.creator === 'string' ? item.creator : ''),
      tags: [],
    });
  }
  const total = Number(block.total_num ?? block.total ?? items.length);
  const safeTotal = Number.isFinite(total) ? total : items.length;
  return { items, total: safeTotal, hasMore: items.length > 0 && page * num < safeTotal };
}

export async function fetchQQCategoryPlaylists(
  categoryId: number,
  page = 1,
  num = 20
): Promise<{ items: QQPlaylistSquareItem[]; total: number; hasMore: boolean }> {
  const sin = Math.max(0, page - 1) * num;
  const ein = page * num - 1;
  const url =
    `https://c.y.qq.com/splcloud/fcgi-bin/fcg_get_diss_by_tag.fcg?categoryId=${categoryId}` +
    `&sortId=5&sin=${sin}&ein=${ein}&format=json&inCharset=utf-8&outCharset=utf-8`;
  const current = account ?? (await hydrateQQAccount());
  const response = await fetch(url, {
    headers: {
      Referer: 'https://y.qq.com/',
      'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Mobile Safari/537.36',
      Cookie: current?.cookie || 'uin=0',
    },
  });
  const body = asRecord(await response.json());
  const code = Number(body.code ?? 0);
  if (code !== 0) {
    throw new QQApiError(text(body.message, `歌单分类接口错误（${code}）`), code);
  }
  const data = asRecord(body.data);
  const raw = Array.isArray(data.list) ? data.list : [];
  const items: QQPlaylistSquareItem[] = [];
  for (const entry of raw) {
    const item = asRecord(entry);
    const id = Number(item.dissid ?? item.tid ?? item.id ?? 0);
    if (!id) continue;
    const img = text(item.imgurl, item.picurl, item.cover).replace(/^http:\/\//i, 'https://');
    const creator = item.creator;
    const creatorName =
      typeof creator === 'string' ? creator : text(asRecord(creator).name);
    items.push({
      id,
      dirid: 0,
      title: text(item.dissname, item.title, item.name) || '推荐歌单',
      coverUrl: img || null,
      songCount: Number(item.songnum ?? item.song_cnt ?? 0) || 0,
      desc: text(item.introduction, item.desc),
      playCount: Number(item.listennum ?? item.listen_num ?? 0) || 0,
      creator: creatorName,
      tags: [],
    });
  }
  const total = Number(data.sum ?? data.total ?? items.length);
  const safeTotal = Number.isFinite(total) ? total : items.length;
  return {
    items,
    total: safeTotal,
    hasMore: items.length > 0 && sin + items.length < safeTotal,
  };
}
