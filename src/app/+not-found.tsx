import { Redirect } from 'expo-router';

/**
 * 兜底路由：小爱同学等会把只有官方 App 才认识的深链（例如
 * kugou://m.kugou.com/thirdsdkbind）打到本应用，匹配不到页面时直接回首页，
 * 避免出现 expo-router 默认的 “Unmatched Route” 报错页。
 */
export default function NotFoundScreen() {
  return <Redirect href="/" />;
}
