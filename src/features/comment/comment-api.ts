import { pickNumber, pickStringLike, pickText, toRecord, toRecords } from '@/lib/api-parse';
import { sizedImage } from '@/lib/format';
import { bootstrapMobileApi, mobileApi } from '@/lib/kugou-api';

export type SongComment = {
  id: string;
  content: string;
  userName: string;
  avatarUrl: string | null;
  timeText: string;
  likes: number;
  replyCount: number;
};

export async function fetchSongComments(
  mixsongId: string,
  page: number
): Promise<{ comments: SongComment[]; total: number; hasMore: boolean }> {
  await bootstrapMobileApi();
  const response = await mobileApi.comment_music({
    mixsongid: mixsongId,
    page,
    pagesize: 20,
    show_classify: 0,
    show_hotword_list: 0,
  });
  const body = toRecord(response.body);
  const comments = toRecords(body.list)
    .map<SongComment | null>((item) => {
      const content = pickText(item.content, item.scontent);
      if (!content) {
        return null;
      }
      const like = toRecord(item.like);

      return {
        id: pickStringLike(item.id, item.commentid) || `${page}-${content.slice(0, 12)}`,
        content,
        userName: pickText(item.user_name, item.nickname, '听友'),
        avatarUrl: sizedImage(pickText(item.user_pic, item.avatar), 120),
        timeText: pickText(item.addtime, item.create_time),
        likes: pickNumber(like.count, like.likenum, item.like_count, item.likecount),
        replyCount: pickNumber(item.reply_num, item.reply_count, item.comments_num),
      };
    })
    .filter((item): item is SongComment => Boolean(item));

  const total = pickNumber(body.combine_count, body.count);
  return {
    comments,
    total,
    hasMore: comments.length >= 20 && (total === 0 || page * 20 < total),
  };
}
