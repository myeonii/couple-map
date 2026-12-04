// 위시 종류: 'do'(할 것) | 'watch'(볼 것: 영화·드라마·예능 등). kind 칸이 없던 예전 위시는 할 것
import { stripTags, extractTags } from './tags.js';

export const isWatch = (w) => w?.kind === 'watch';

// 글을 보고 볼 것인지 짐작 (새 위시를 적을 때 종류를 미리 골라 두는 용도. 사용자가 바꿀 수 있음)
// 태그(#영화)나 글에 영화·드라마·넷플릭스 같은 말이 있으면 볼 것
const WATCH_WORDS = ['영화', '드라마', '예능', '애니', '넷플릭스', '넷플', '티빙', '왓챠', '디즈니플러스', '디플', '쿠팡플레이', '웨이브', '유튜브', '다큐', '시리즈', '시즌', '정주행', '보기', '볼거', '볼 것', '영상'];
// '보기'는 '불꽃놀이 보기'처럼 나가서 하는 일에도 붙어서, 이 말이 같이 있으면 할 것으로
const DO_WORDS = ['보러', '극장', '영화관', 'cgv', '메가박스', '롯데시네마', '불꽃', '공연', '전시', '뮤지컬', '콘서트', '야경', '일출', '일몰', '벚꽃', '단풍'];

export function guessWishKind(text) {
  const t = String(text || '').toLowerCase();
  const body = stripTags(t);
  const tags = extractTags(t);
  if (tags.some((g) => WATCH_WORDS.includes(g))) return 'watch';
  if (DO_WORDS.some((k) => body.includes(k))) return 'do';
  return WATCH_WORDS.some((k) => body.includes(k)) ? 'watch' : 'do';
}
