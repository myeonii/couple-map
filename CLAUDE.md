# 우리 갈 곳 (couple-map)

둘이 쓰는 장소·위시·티켓 공유 앱. Next.js 15 (App Router, 클라이언트 컴포넌트 위주) + Supabase + 카카오맵. 모바일 우선, 한국어 UI.
기능 목록과 설치 순서는 README.md 참고.

## 작업 규칙
- 사용자는 한국어로 대화하고, 화면 문구도 한국어(짧고 친근한 '~해요'체).
- `main`에 바로 커밋·push하면 Vercel이 자동 배포한다. 커밋 메시지는 한국어로 무엇을·왜.
- 바꾼 뒤엔 `npm test`(순수 함수 단위 테스트)와 `npx next build`가 통과하는지 확인.
- 날짜·거리·링크 해석 같은 로직은 `lib/`에 순수 함수로 두고 `tests/*.test.mjs`에 테스트 추가.

## DB 변경 (중요)
- 스키마는 `supabase/schema.sql` 한 파일. 2026-12에 '지금 쓰는 최종 모양'으로 한 번 정리했다(테이블 → 기존 DB 맞추기 → 인덱스 → 함수 → RLS → 실시간). 파일 전체를 다시 실행해도 안전하다.
- 바꿀 땐 **맨 아래에 블록을 추가**하고 `if not exists` 등으로 여러 번 실행해도 안전하게.
- 앱에는 anon 키만 있어서 DDL을 실행할 수 없다. **사용자가 Supabase SQL Editor에서 직접 실행**해야 하니, 새 블록을 만들면 반드시 실행해 달라고 알려줄 것.
- DB 칸이 아직 없을 때를 대비해, 저장 실패 시 "schema.sql 맨 아래 'OO' 블록을 실행해 주세요" 같은 안내를 띄우는 패턴을 쓰고 있다.
- RLS: 모든 테이블은 `couple_id = my_couple_id()`로 내 커플 데이터만. 새 테이블도 같은 정책을 붙일 것.
- 테이블: couples, members(생일 포함), places, wishes, bookings(티켓), notes·note_replies(포스트잇 쪽지·답장), shifts(근무), plans(일정·`pending` 제안), visits(방문 기록), day_memos(캘린더 날짜 메모, 커플·날짜당 한 칸).
- 맨 아래에 이미 붙은 블록: '제안'(plans.pending), '방문 기록 쌓기'(visits 테이블 + 예전 places의 별점·리뷰를 첫 방문 기록으로 옮기기), '위시 메모'(wishes.memo), '별점 0.1 단위', '캘린더 메모'(day_memos), '위시 해본 기간'(wishes.done_until), '위시 볼 것'(wishes.kind: do 할 것 | watch 볼 것).

## 방문 기록 (visits)
- 같은 장소를 또 가면 visits에 한 줄씩 쌓인다(날짜·별점 0.1 단위(별 반쪽 누르기 + −·＋로 0.1씩)·한줄평 100자).
- `places.visited_on·rating·review`는 이제 **요약 칸**: VisitSheet가 기록을 저장·수정·삭제할 때마다 `lib/visits.js`의 `placePatchFrom()`으로 최근 날짜·평균 별점(소수 한 자리)·최근 한줄평을 places에 다시 써 둔다. 목록·지도는 이 요약 칸을 읽는다.
- 방문 기록을 바꾸는 코드를 새로 만들면 places 요약도 같이 맞출 것.
- 위시를 해봤어요로 바꾸면(위시 탭 체크·추억 ＋ '해본 위시') 붙인 장소(`place_ids`)마다 VisitSheet가 차례로 뜬다(page.js `visitQueue`, 날짜는 해본 날). 닫으면 그곳은 건너뜀 — 위시 후보로 여러 곳을 붙였을 수 있어서 자동 저장은 안 함.

## 구조
- `app/page.js` 앱 셸: 탭(장소·추억·＋·위시·캘린더. 장소 탭 안에서 위쪽 [지도|목록] `ViewSwitch`로 `tab`을 map↔list로 바꾸고 마지막 쪽은 `placeView`에 기억), 데이터 로드(places·visits 등), 실시간 구독, 시트 열기/닫기 상태. 설정은 탭이 아니라 캘린더 화면 오른쪽 위 ⚙️에서 연다(`tab === 'settings'`).
- 위시 탭 안에 `planMode`(wish | booking)로 위시·티켓을 오간다.
- 위시 종류(`wishes.kind`): 할 것(do, 기본) | 볼 것(watch: 영화·드라마 등). 위시 목록은 [✍️ 할 것|🎬 볼 것] 탭(`kind`) + 오른쪽 [✓ 완료] 칩(`view`). 볼 것은 장소·할 날·제안하기 없음, 제안 후보에서도 빠지고, 리포트 위시 달성률·취향에서 빼고 '같이 본 것 N편'(`watched`). 새로 적을 때 `lib/wishes.js` `guessWishKind`로 짐작(사용자가 바꿀 수 있음). 위시 카드는 왼쪽으로 밀면 '삭제'(`SwipeRow`, 눌러야 지워짐).
- `components/`
  - MapView: 헤더+지도 카드+핀 미니 카드. 멀리 줌아웃하면 핀이 작은 점으로(`zoom_changed` → `markFar`), 아래쪽에 다음 데이트·내 근처 줄. 칩이 바뀌면(`chipKey`) 미니 카드를 닫고 핀만 다시 그림. 칩으로 거르는데 지금 화면에 맞는 핀이 없으면 '이 화면엔 고른 곳이 없어요 · 다 보기' 버튼(`noneHere`, 지도 `idle`마다 다시 봄). 내 근처 줄은 칩과 상관없이 전체 장소에서, 칩에 가려진 곳을 누르면 칩을 풀고 이동(`onFocusHidden`). 내 근처 줄은 3km 안에 세 곳도 안 되면(타지 등) 멀어도 가까운 순으로(`nearestWant` minNear). 칩을 켰는데 화면에 그 장소가 세 곳도 안 되면 지도 가운데 근처 5km(없으면 가장 가까운 세 곳)까지 넓힘(`widenIfFew`), 충분히 보이면 지도는 그대로.
  - HomeHeader(타이틀·○일·다음 데이트·포스트잇), EasterArt(제목 옆 그림: 두 번 누르면 말풍선, 5번 빠르게 누르면 하트 비)
  - ListView(맨 위 늘 펴 둔 🔍 검색창 + 오른쪽 [정렬▾](가까운순 기본·지역별 묶기·최근/오래된 등록순·이름순, 다녀온 곳이면 + 최근 다녀온 순·별점 높은 순, 계산은 `lib/places.js` `sortPlaces`) → 아래 [📍 지역▾][구▾] … [다녀온 곳][⇕ 모두 접기는 지역별일 때만] 한 줄. 지역 칸은 거르기만(내 주변은 정렬로 옮김). 찾는 동안 지역·다녀온 곳 무시, 테마만 따름), Filters, ViewSwitch(장소 탭 [지도|목록])
  - WishView, BookingView(티켓), PlacePicker(위시·일정에 장소 연결), TagTextarea·AutoTextarea
  - MemoryView(추억 탭: 오른쪽 위 '💌 우리 리포트' 칩을 누르면 위 요약 카드는 그대로 두고 아래만 대시보드로(`Report`, 계산은 `lib/memories.js`의 `buildReport`: '언제 만났을까'(달마다 막대 + 요일 동그라미)·만남 간격·둘 다 쉬는 날 중 만난 비율(`lib/calendar.js` `bothOffDays`)·테마 비율·최애 음식 종류·가 본 지역·제일 멀리 간 곳(`readLastPos` 기준, 자주 간 동네와 좌우 반 칸)·음식점만 별점 TOP·단골·자주 간 동네·위시 달성률·가고 싶은 곳 소화율(이 둘은 연도 상관없이 지금까지, 좌우 반 칸), 연도 칩 따라감. 위시는 전부 읽고 타임라인엔 해본 것만), 제목 옆 토끼 두 번 누르면 지난 기록 하나 꺼내기(`pickMemory`·`memoryLine`, 'N년 전 오늘' 먼저 → 그날 캘린더), 연도 칩·'올해 우리는' 요약(만난 날=캘린더 하트 찍은 날 수·다녀온 곳·해본 위시, 누르면 캘린더·목록 다녀온 곳·위시 해본 것으로)·달마다, 하루씩 묶은 타임라인(줄을 누르면 모두 그 날짜 캘린더 창). 캘린더 지난 데이트 날(하트)·같이 한 일정·다녀온 기록·해본 위시·다 쓴 티켓을 모음, 계산은 `lib/memories.js`), VisitPickSheet(추억 ＋: 내 근처 저장한 곳 → 방문 기록)
  - CalendarView: 달력(좌우로 밀어 달 넘김), 공휴일, 교대 근무(모닝·야간·비·휴가·대근 — 근무표는 교대하는 한 사람 것만 있고, 그 근무는 둘 다(본인 포함) 칸·그날 창에서 봄. 근무 채우기는 3일 교대, 고르는 칸 없이 근무표 있는 사람(없으면 상대) 것을 채움: 모닝 첫날이 든 달 1일부터 1년치(그날 앞쪽도 같은 주기로), 대근·휴가로 고친 날은 남기고, 고른 달 1일부터 뒤쪽 원래 근무는 지운 뒤 새로 채움 — 그래서 따로 '근무표 지우기'는 없음), 일정·제안, 둘 다 쉬는 날, 다녀온 곳(visits를 읽어 날짜를 눌렀을 때 그날 창에만 — 칸엔 안 띄움, plans에 따로 저장 안 함), 해본 위시(wishes.done_on~done_until을 읽어 그날 창 '해본 위시'에만 — 칸엔 안 띄움, 같은 날 일정에 붙은 위시는 빼고 — `lib/calendar.js` `doneWishOn`), `focusDay`(추억에서 날짜 누르면 그날 창), 날짜 메모(day_memos: 그날 창 맨 아래 — 수정에서 쓰고 읽기에 회색 칸 + 마지막 쓴 사람·날짜, 칸엔 날짜 옆 점. 추억 타임라인엔 안 띄움)
  - DetailSheet(장소 상세: 읽기/수정 분리), VisitSheet(방문 기록 추가·수정), AddSheet(장소 추가, 카카오맵 링크·붙여넣기 해석), CourseSheet(핀 카드 '🧭 코스': 근처 식사→카페→놀거리 잇기)
  - Settings(커플 정보·비밀번호·나가기), Auth, Sheet(바텀시트 공통), InstaLinks, ThemeIcon, TabIcon, useAddSignal
- `lib/` 순수 함수(각각 `tests/*.test.mjs` 있음): places(거리·테마·목록 검색 `searchPlaces`·목록 정렬 `sortPlaces`·카카오 결과 변환 `kakaoDocToCandidate`), memories(추억 타임라인·요약), visits(방문 요약), calendar(달력·공휴일·근무 패턴), course(코스·도보 시간), booking, dday, insta, share, tags, wishes(위시 종류 짐작). supabase.js는 클라이언트.
- 하단 ＋는 탭마다 다르다: 지도·목록·설정은 장소 추가(AddSheet), 추억은 '추억 남기기'(VisitPickSheet: [다녀온 곳: 저장한 곳 고르기 → VisitSheet, 없으면 AddSheet `thenVisit` → 저장 뒤 VisitSheet | 해본 위시: 하고 싶은 것 골라 done·done_on, 없으면 해본 걸로 새로 | 만난 날: 그날 is_date 하트 넣기 + 적은 건 day_memos에 이어 붙이기]), 위시·티켓·캘린더는 `addSignal`(숫자 올리기)을 넘겨 각 화면이 `useAddSignal`로 자기 추가를 연다. 위시 ＋는 창만 열고 키보드는 저절로 올리지 않는다(사용자 요청). ＋로 여는 창(위시·장소 추가·캘린더 날짜 고르기)은 모두 `side`라 PC에선 오른쪽 칸, 폰에선 하단 탭 바로 위에서 멈춰 탭을 가리지 않는다(CSS `.sheet.side`). 탭을 누르면 열린 창은 닫힌다(같은 탭을 다시 눌러도: `wishReset`·`calReset`·`setAdding(null)`).
- 탭을 다시 누르면 초기화: 장소 탭은 보던 쪽만(지도는 테마 '전체'+내 위치로, 목록은 테마 전체+`DEFAULT_FILTERS`로). 다른 탭에서 오면 초기화 없이 `placeView`로. 위시는 티켓→위시·해본 것→하고 싶은 것·태그 전체로(`wishReset`).
- 테마 칩(`themes`: 켠 테마 배열, [] = 전체)은 지도·목록이 **같이 쓴다**. page.js가 `ThemeChips`를 한 번 만들어 `chips`로 넘기고, 거르기는 `inTheme(p)`. 순서는 고정(고른 칩만 진하게, 화면 밖이면 줄만 밀어 보여 줌), 여러 개 같이 켜기. 칩 숫자는 지도 탭에선 지금 화면 안 개수(MapView가 `idle`마다 `onVisibleChange`로 알려 줌 → `countPlaces`), 목록 탭에선 전체 개수. 어떤 칩·음식 종류를 보여 줄지는 늘 전체 기준(줄이 흔들리지 않게). 지역·다녀온 곳(`filters`)은 목록 전용.
- 음식점 종류(`foodSub`: 한식·중식·일식·양식·아시안·술집·분식·치킨·기타): 음식점 칩이 켜진 상태에서 한 번 더 누르면 종류 목록(▾, body에 portal)이 뜨고, 고르면 칩 이름이 '한식 ▾'로. 목록 맨 아래 '음식점 끄기'. DB 칸 없이 카카오 분류 글 `places.category`를 `lib/places.js`의 `foodKind(category, name)`로 읽어 나눔(분류가 없으면 가게 이름으로 짐작, 모르면 기타). 음식점을 끄면 전체로.

## 겪은 함정
- `Sheet`는 `createPortal`로 body에 띄운다. 창 안에서 창을 열면(위시 수정 → 장소 추가) 바깥 `.sheet.side`(z-index 19)의 층에 갇혀 하단 탭 바 뒤로 저장 버튼이 숨었던 적이 있다.
- 같은 부모 아래 나란히 뜨는 시트에 같은 `key`(예: 둘 다 장소 id)를 주면 React가 혼동해 창이 안 닫힌다 → `detail-…`, `visit-…`처럼 접두어를 붙인다.
- 전역 `.empty` 클래스(여백 60px)가 있다. 새 컴포넌트에 `empty` 같은 흔한 클래스명을 쓰지 말 것. `.wish`(위시 카드: flex·패딩·테두리)도 전역이라 `mem-dot wish`처럼 덧붙이면 아이콘이 밀린다 → `mem-k-wish`처럼 접두어.
- 셸/파이썬으로 코드를 고칠 때 `\n`, `\r` 같은 이스케이프가 실제 줄바꿈으로 바뀌어 문법 오류가 난 적이 있다. 정규식이 든 코드는 편집 도구로 직접 고칠 것.
- 카카오맵 지도 로고·축척은 약관상 숨기지 않는다. 지도 핀은 크기 0 고정점(`.pin-anchor`, xAnchor·yAnchor 0)에 CSS로 붙인다 — 카카오가 처음 잰 크기로 위치를 잡아서, 멀리선 점·가까이선 큰 핀으로 모양이 바뀌면 쏠렸음. 카카오 콘솔에 등록된 도메인에서만 지도가 뜬다(localhost:3000, Vercel 주소).
- 위시 글의 `#태그`는 위시 화면에서만 칩으로 보여 준다. 다른 곳(추억·캘린더·상세·티켓·말풍선 등)에 위시 글을 보여 줄 땐 `lib/tags.js`의 `wishLine()`으로 태그를 빼고 한 줄로.
- 위치를 받으면 `components/lastPos.js`의 `saveLastPos()`로 기억해 둔다. 위치를 못 받을 때(http 주소·권한 거절) 가까운 순의 기준으로 `readLastPos()`를 쓴다. 폰에서 `http://내부IP:3000`으로 열면 위치 권한이 안 나온다(https 아님).
- 포스트잇(쪽지)은 헤더 높이를 고정하려고 크기 124×58·24자로 묶어 두었다. 크기를 바꾸면 글자 수 제한도 다시 재야 한다.
