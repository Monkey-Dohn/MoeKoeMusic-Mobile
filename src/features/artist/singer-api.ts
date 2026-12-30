import { pickNumber, pickStringLike, pickText, toRecord, toRecords } from '@/lib/api-parse';
import { sizedImage } from '@/lib/format';
import { bootstrapMobileApi, mobileApi } from '@/lib/kugou-api';

export type SingerItem = {
  id: string;
  name: string;
  avatarUrl: string | null;
  fansCount: number;
};

export type SingerSexFilter = 0 | 1 | 2 | 3;

export async function fetchSingerList(sextype: SingerSexFilter = 0, type = 0): Promise<SingerItem[]> {
  await bootstrapMobileApi();
  const response = await mobileApi.singer_list({
    hotsize: 150,
    sextype,
    type,
  });
  const data = toRecord(toRecord(response.body).data);
  const sections = toRecords(data.info);
  const seen = new Set<string>();
  const singers: SingerItem[] = [];

  for (const section of sections) {
    for (const item of toRecords(section.singer)) {
      const id = pickStringLike(item.singerid, item.singer_id, item.id);
      const name = pickText(item.singername, item.singer_name, item.name);
      if (!id || !name || seen.has(id)) {
        continue;
      }
      seen.add(id);
      singers.push({
        id,
        name,
        avatarUrl: sizedImage(pickText(item.imgurl, item.sizable_avatar, item.avatar), 240),
        fansCount: pickNumber(item.fanscount, item.fans_count, item.fans),
      });
    }
  }

  return singers;
}
