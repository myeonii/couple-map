import TabIcon from './TabIcon';

// 위시 작은 아이콘: 추억 타임라인과 같은 선 아이콘 (할 것 = 보라 배지, 볼 것 = 청록 TV)
// 글 옆·칩 안에 위시를 표시할 때 이모지(✍️) 대신 이걸 씀
export default function WishIcon({ w }) {
  const watch = w?.kind === 'watch';
  return <span className={`wish-ico ${watch ? 'watch' : ''}`}><TabIcon name={watch ? 'tv' : 'badge'} /></span>;
}
