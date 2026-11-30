'use client';
import { useState } from 'react';
import Sheet from './Sheet';
import ThemeIcon from './ThemeIcon';
import { THEMES, formatDistance } from '@/lib/places';
import { buildCourse, routeLink } from '@/lib/course';

// 핀 미니 카드의 '🧭 코스': 이 장소 근처로 식사 → 카페 → 놀거리 잇기
export default function CourseSheet({ start, places, onClose, onPick }) {
  const [alt, setAlt] = useState(0);
  const { stops, canShuffle } = buildCourse(start, places, { alt });

  return (
    <Sheet title="🧭 여기서 데이트 코스" onClose={onClose}>
      <div className="course">
        {stops.map(({ place, km, min }, i) => {
          const t = THEMES[place.theme] || THEMES.etc;
          const prev = i > 0 ? stops[i - 1].place : null;
          return (
            <div key={place.id}>
              {prev && (
                <div className="course-leg">
                  <span className="course-leg-time">걸어서 약 {min}분 · {formatDistance(km)}</span>
                  <a href={routeLink(prev, place, 'walk')} target="_blank" rel="noopener noreferrer">도보 길</a>
                  <a href={routeLink(prev, place, 'traffic')} target="_blank" rel="noopener noreferrer">대중교통</a>
                </div>
              )}
              <button className={`course-stop ${place.id === start.id ? 'is-start' : ''}`} onClick={() => onPick(place)}>
                <span className="course-em" style={{ background: t.color + '22' }}><ThemeIcon theme={place.theme} size={18} /></span>
                <span className="course-body">
                  <span className="course-name">{place.name}</span>
                  <span className="course-meta">
                    {t.label}{place.id === start.id ? ' · 여기서 출발' : ''}{place.status === 'visited' ? ' · 다녀옴' : ''}
                  </span>
                </span>
                <span className="course-go">›</span>
              </button>
            </div>
          );
        })}
      </div>
      {stops.length <= 1 && (
        <p className="course-note">근처 3km 안에 이어 갈 식사·카페·놀거리가 아직 없어요. 장소를 더 저장해 보세요!</p>
      )}
      {stops.length > 1 && (
        <p className="course-note">걸리는 시간은 직선거리로 어림한 값이에요. 정확한 길은 ‘도보 길’·‘대중교통’을 눌러 카카오맵에서 봐요.</p>
      )}
      {canShuffle && (
        <button className="btn course-shuffle" onClick={() => setAlt((a) => a + 1)}>🎲 다른 조합</button>
      )}
    </Sheet>
  );
}
