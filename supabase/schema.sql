-- =========================================================
-- 우리 갈 곳 · 스키마 (지금 쓰는 최종 모양 한 파일)
-- Supabase 대시보드 > SQL Editor 에 통째로 붙여넣고 Run
-- 처음 설치할 때도, 이미 쓰는 DB에 다시 실행해도 안전해요 (if not exists·drop if exists)
-- 새로 바꿀 땐 맨 아래에 블록을 추가하세요
-- =========================================================

create extension if not exists pgcrypto;

-- =========================================================
-- 1. 테이블
-- =========================================================

-- 커플 공간
create table if not exists public.couples (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default '우리',
  invite_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 6)),
  started_on  date,                                   -- 우리 시작한 날 (○일·100일 단위·주년)
  note        text check (char_length(note) <= 60),   -- 지금 붙어 있는 포스트잇(오늘의 한마디)
  note_by     uuid references auth.users(id) on delete set null,
  note_at     timestamptz,                            -- 붙인 시각 = 답글·히스토리를 묶는 키
  next_date   date,                                   -- 다음 데이트 (캘린더 하트 중 가장 가까운 날, 캘린더가 맞춰 줌)
  created_at  timestamptz not null default now()
);

-- 회원 ↔ 커플 (한 사람은 한 커플에만)
create table if not exists public.members (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  couple_id  uuid not null references public.couples(id) on delete cascade,
  nickname   text,
  birthday   date,                                    -- 생일(양력). 각자 자기 것만 고침
  created_at timestamptz not null default now()
);

-- 장소
create table if not exists public.places (
  id             uuid primary key default gen_random_uuid(),
  couple_id      uuid not null references public.couples(id) on delete cascade,
  source         text not null check (source in ('naver','kakao','manual')),
  source_url     text,
  external_id    text,               -- 카카오 장소 ID (중복 감지용)
  name           text not null,
  address        text,
  lat            double precision,
  lng            double precision,
  category       text,               -- 카카오 원본 카테고리 문자열
  theme          text not null default 'etc' check (theme in ('food','cafe','stay','fun','etc')),
  region_sido    text,
  region_sigungu text,
  status         text not null default 'want' check (status in ('want','visited')),
  memo           text,
  insta_urls     text[] not null default '{}',
  visited_on     date,               -- 다녀온 날
  rating         numeric(2,1),       -- 별점 0.1 ~ 5.0 (0.1 단위, 예: 3.8)
  review         text check (char_length(review) <= 100),
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now()
);

-- 위시 (줄글 메모)
create table if not exists public.wishes (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null references public.couples(id) on delete cascade,
  content     text not null check (length(btrim(content)) > 0),
  done        boolean not null default false,
  done_on     date,                                   -- 해본 날
  place_ids   uuid[] not null default '{}',           -- 붙인 장소들
  insta_urls  text[] not null default '{}',
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- 티켓 (공연·숙소·이용권 등)
--   mode 'until' = 유효기간 (ends_on 만료일, 비우면 만료 없음) / 'date' = 날짜 지정 (starts_on 필수)
create table if not exists public.bookings (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null references public.couples(id) on delete cascade,
  kind        text not null default 'etc',
  mode        text not null default 'until',
  title       text not null check (length(btrim(title)) > 0),
  starts_on   date,
  ends_on     date check (ends_on is null or ends_on >= starts_on),
  start_time  time,
  code        text,              -- 예약번호
  url         text,              -- 예약 확인 링크
  memo        text,
  used        boolean not null default false,
  place_ids   uuid[] not null default '{}',
  wish_id     uuid references public.wishes(id) on delete set null,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);

-- 포스트잇: 붙였던 한마디 전부 (지금 붙은 것도 포함, 지난 한마디 보기)
create table if not exists public.notes (
  id         uuid primary key default gen_random_uuid(),
  couple_id  uuid not null references public.couples(id) on delete cascade,
  body       text not null,
  note_at    timestamptz not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 포스트잇 답글 (note_at으로 어느 한마디에 단 건지)
create table if not exists public.note_replies (
  id         uuid primary key default gen_random_uuid(),
  couple_id  uuid not null references public.couples(id) on delete cascade,
  note_at    timestamptz not null,
  body       text not null check (char_length(body) between 1 and 60),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 캘린더 근무표: 사람별 하루 한 칸 (morning 모닝 / night 야간 / off 비 / vacation 휴가 / sub_* 대근 / work 평일 근무)
create table if not exists public.shifts (
  couple_id  uuid not null references public.couples(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  day        date not null,
  kind       text not null check (char_length(kind) between 1 and 12),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

-- 캘린더 일정: 하루에 한 줄
--   for_user 비어 있음 = 우리 일정 / 사람 = 그 사람 개인 일정 / is_date = 데이트 날 하트
--   place_id·wish_id = 첫 번째 붙인 것, place_ids·wish_ids = 붙인 것 전부
create table if not exists public.plans (
  id         uuid primary key default gen_random_uuid(),
  couple_id  uuid not null references public.couples(id) on delete cascade,
  day        date not null,
  title      text not null check (char_length(title) between 1 and 60),
  for_user   uuid references auth.users(id) on delete cascade,
  is_date    boolean not null default false,
  place_id   uuid references public.places(id) on delete set null,
  wish_id    uuid references public.wishes(id) on delete set null,
  place_ids  uuid[] not null default '{}',
  wish_ids   uuid[] not null default '{}',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- =========================================================
-- 2. 이미 쓰던 DB 맞추기 (예전에 만든 테이블에 나중에 생긴 칸 채우기 · 있으면 건너뜀)
-- =========================================================
alter table public.couples  add column if not exists started_on date;
alter table public.couples  add column if not exists note text check (char_length(note) <= 60);
alter table public.couples  add column if not exists note_by uuid references auth.users(id) on delete set null;
alter table public.couples  add column if not exists note_at timestamptz;
alter table public.couples  add column if not exists next_date date;
alter table public.members  add column if not exists birthday date;
alter table public.places   add column if not exists insta_urls text[] not null default '{}';
alter table public.places   add column if not exists visited_on date;
alter table public.places   add column if not exists rating numeric(2,1);
alter table public.places   add column if not exists review text check (char_length(review) <= 100);
alter table public.wishes   add column if not exists done_on date;
alter table public.wishes   add column if not exists place_ids uuid[] not null default '{}';
alter table public.wishes   add column if not exists insta_urls text[] not null default '{}';
alter table public.bookings add column if not exists mode text not null default 'until';
alter table public.bookings add column if not exists used boolean not null default false;
alter table public.bookings add column if not exists wish_id uuid references public.wishes(id) on delete set null;
alter table public.bookings alter column starts_on drop not null;
alter table public.plans    add column if not exists for_user uuid references auth.users(id) on delete cascade;
alter table public.plans    add column if not exists is_date boolean not null default false;
alter table public.plans    add column if not exists place_ids uuid[] not null default '{}';
alter table public.plans    add column if not exists wish_ids uuid[] not null default '{}';

-- 별점: 0.1 단위 (예전 정수 칸이면 바꿈. numeric(2,1)이라 소수 한 자리까지)
alter table public.places drop constraint if exists places_rating_check;
alter table public.places alter column rating type numeric(2,1) using rating::numeric;
alter table public.places add constraint places_rating_check
  check (rating is null or rating between 0.1 and 5);

-- 티켓 종류·방식
alter table public.bookings drop constraint if exists bookings_kind_check;
alter table public.bookings add constraint bookings_kind_check
  check (kind in ('voucher','show','transport','stay','food','travel','etc'));
alter table public.bookings drop constraint if exists bookings_mode_check;
alter table public.bookings add constraint bookings_mode_check
  check (mode = 'until' or (mode = 'date' and starts_on is not null));

-- 안 쓰게 된 예전 칸·테이블 지우기 (남은 데이터는 새 자리로 옮긴 뒤)
alter table public.wishes drop column if exists place_id;       -- → place_ids
do $$ begin
  -- couples.birthdays({ user_id: 날짜 }) → members.birthday
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'couples' and column_name = 'birthdays') then
    execute $q$update public.members m set birthday = (c.birthdays ->> m.user_id::text)::date
      from public.couples c
      where c.id = m.couple_id and m.birthday is null and (c.birthdays ->> m.user_id::text) is not null$q$;
    alter table public.couples drop column birthdays;
  end if;
  -- note_history → notes
  if to_regclass('public.note_history') is not null then
    execute $q$insert into public.notes (couple_id, body, note_at, created_by)
      select h.couple_id, h.body, h.note_at, h.created_by from public.note_history h
      where not exists (select 1 from public.notes n where n.couple_id = h.couple_id and n.note_at = h.note_at)$q$;
    drop table public.note_history;
  end if;
end $$;

-- =========================================================
-- 3. 인덱스
-- =========================================================
create index if not exists places_couple_idx on public.places(couple_id, created_at desc);
create unique index if not exists places_dedupe_idx on public.places(couple_id, external_id) where external_id is not null;
create index if not exists wishes_couple_idx on public.wishes(couple_id, created_at desc);
create index if not exists wishes_place_ids_idx on public.wishes using gin (place_ids);
create index if not exists bookings_couple_idx on public.bookings(couple_id, starts_on);
create index if not exists bookings_wish_idx on public.bookings(wish_id) where wish_id is not null;
create index if not exists notes_couple_idx on public.notes(couple_id, note_at desc);
create index if not exists note_replies_note_idx on public.note_replies(couple_id, note_at);
create index if not exists shifts_couple_day_idx on public.shifts(couple_id, day);
create index if not exists plans_couple_day_idx on public.plans(couple_id, day);
drop index if exists public.wishes_place_idx;

-- =========================================================
-- 4. 함수
-- =========================================================

-- 내 커플 ID (RLS에서 사용)
create or replace function public.my_couple_id()
returns uuid language sql stable security definer set search_path = public as $$
  select couple_id from public.members where user_id = auth.uid()
$$;

-- 커플 만들기
create or replace function public.create_couple(p_name text default '우리', p_nickname text default null)
returns public.couples language plpgsql security definer set search_path = public as $$
declare c public.couples;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  if exists (select 1 from members where user_id = auth.uid()) then
    raise exception '이미 커플 공간에 들어가 있어요';
  end if;
  insert into couples(name) values (coalesce(nullif(p_name,''),'우리')) returning * into c;
  insert into members(user_id, couple_id, nickname) values (auth.uid(), c.id, p_nickname);
  return c;
end $$;

-- 초대코드로 들어가기 (최대 2명)
create or replace function public.join_couple(p_code text, p_nickname text default null)
returns public.couples language plpgsql security definer set search_path = public as $$
declare c public.couples;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  if exists (select 1 from members where user_id = auth.uid()) then
    raise exception '이미 커플 공간에 들어가 있어요';
  end if;
  select * into c from couples where invite_code = upper(trim(p_code));
  if c.id is null then raise exception '초대코드가 올바르지 않아요'; end if;
  if (select count(*) from members where couple_id = c.id) >= 2 then
    raise exception '이미 두 명이 연결된 공간이에요';
  end if;
  insert into members(user_id, couple_id, nickname) values (auth.uid(), c.id, p_nickname);
  return c;
end $$;

-- 공간에서 나가기: 상대가 남아 있으면 나만 빠짐. 혼자 남은 공간은 p_delete_space = true 일 때만 공간째 지움
create or replace function public.leave_couple(p_delete_space boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare cid uuid; n int;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  select couple_id into cid from members where user_id = auth.uid();
  if cid is null then raise exception '들어가 있는 공간이 없어요'; end if;
  select count(*) into n from members where couple_id = cid;
  if n <= 1 and not p_delete_space then
    raise exception 'LAST_MEMBER';
  end if;
  delete from members where user_id = auth.uid();
  if n <= 1 then delete from couples where id = cid; end if;
end $$;

revoke all on function public.leave_couple(boolean) from public, anon;
grant execute on function public.leave_couple(boolean) to authenticated;

-- 장소를 지우면 위시·티켓·캘린더 일정에 붙은 것에서도 빼기
create or replace function public.unlink_deleted_place()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update wishes   set place_ids = array_remove(place_ids, old.id) where old.id = any(place_ids);
  update bookings set place_ids = array_remove(place_ids, old.id) where old.id = any(place_ids);
  update plans    set place_ids = array_remove(place_ids, old.id) where old.id = any(place_ids);
  return old;
end $$;

drop trigger if exists places_unlink_wishes on public.places;
create trigger places_unlink_wishes after delete on public.places
  for each row execute function public.unlink_deleted_place();

-- 위시를 지우면 캘린더 일정에 붙은 것에서도 빼기
create or replace function public.unlink_deleted_wish()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update plans set wish_ids = array_remove(wish_ids, old.id) where old.id = any(wish_ids);
  return old;
end $$;

drop trigger if exists wishes_unlink_plans on public.wishes;
create trigger wishes_unlink_plans after delete on public.wishes
  for each row execute function public.unlink_deleted_wish();

-- =========================================================
-- 5. RLS: 모든 테이블은 내 커플 데이터만
-- =========================================================
alter table public.couples      enable row level security;
alter table public.members      enable row level security;
alter table public.places       enable row level security;
alter table public.wishes       enable row level security;
alter table public.bookings     enable row level security;
alter table public.notes        enable row level security;
alter table public.note_replies enable row level security;
alter table public.shifts       enable row level security;
alter table public.plans        enable row level security;

drop policy if exists couples_select on public.couples;
create policy couples_select on public.couples
  for select using (id = public.my_couple_id());

drop policy if exists couples_update on public.couples;
create policy couples_update on public.couples
  for update using (id = public.my_couple_id());

drop policy if exists members_select on public.members;
create policy members_select on public.members
  for select using (couple_id = public.my_couple_id());

-- 멤버 정보(닉네임·생일)는 자기 줄만 고침
drop policy if exists members_update_self on public.members;
create policy members_update_self on public.members
  for update using (user_id = auth.uid());

drop policy if exists places_all on public.places;
create policy places_all on public.places
  for all using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id());

-- 위시: 내 커플 장소만 붙일 수 있음
drop policy if exists wishes_all on public.wishes;
create policy wishes_all on public.wishes
  for all using (couple_id = public.my_couple_id())
  with check (
    couple_id = public.my_couple_id()
    and not exists (
      select 1 from unnest(place_ids) as pid
      where not exists (select 1 from public.places p where p.id = pid and p.couple_id = public.my_couple_id()))
  );

-- 티켓: 내 커플 위시·장소만 붙일 수 있음
drop policy if exists bookings_all on public.bookings;
create policy bookings_all on public.bookings
  for all using (couple_id = public.my_couple_id())
  with check (
    couple_id = public.my_couple_id()
    and (wish_id is null or exists (
      select 1 from public.wishes w where w.id = wish_id and w.couple_id = public.my_couple_id()))
    and not exists (
      select 1 from unnest(place_ids) as pid
      where not exists (select 1 from public.places p where p.id = pid and p.couple_id = public.my_couple_id()))
  );

drop policy if exists notes_all on public.notes;
create policy notes_all on public.notes
  for all using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id());

drop policy if exists note_replies_all on public.note_replies;
create policy note_replies_all on public.note_replies
  for all using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id());

-- 근무표: 우리 커플 멤버의 근무만
drop policy if exists shifts_all on public.shifts;
create policy shifts_all on public.shifts
  for all using (couple_id = public.my_couple_id())
  with check (
    couple_id = public.my_couple_id()
    and exists (select 1 from public.members m where m.user_id = shifts.user_id and m.couple_id = shifts.couple_id)
  );

drop policy if exists plans_all on public.plans;
create policy plans_all on public.plans
  for all using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id());

-- =========================================================
-- 6. 실시간 동기화 (상대가 바꾸면 바로 보이게)
-- =========================================================
do $$ begin alter publication supabase_realtime add table public.couples;      exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.places;       exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.wishes;       exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.bookings;     exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.note_replies; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.shifts;       exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.plans;        exception when others then null; end $$;

-- =========================================================
-- 7. 데이터 맞추기 (여러 번 실행해도 안전)
-- =========================================================
-- 지금 붙어 있는 포스트잇도 notes에 (이미 있으면 건너뜀)
insert into public.notes (couple_id, body, note_at, created_by)
select c.id, c.note, c.note_at, c.note_by from public.couples c
where c.note is not null and c.note_at is not null
  and not exists (select 1 from public.notes n where n.couple_id = c.id and n.note_at = c.note_at);

-- =========================================================
-- 새로 바꿀 땐 이 아래에 블록을 추가하세요
-- =========================================================

-- =========================================================
-- 제안 · 이미 위를 실행했다면 이 아래만 실행해도 돼요
--   plans.pending: "나 이날 이거 하고 싶어!" 제안 (created_by = 제안한 사람)
--   상대가 '좋아' → pending false(우리 일정) / '다음에' → 위시로 옮기고 지움
-- =========================================================
alter table public.plans add column if not exists pending boolean not null default false;

-- =========================================================
-- 방문 기록 쌓기 · 이미 위를 실행했다면 이 아래만 실행해도 돼요
--   같은 곳을 또 가면 한 줄씩 쌓임 (날짜·별점·한줄평)
--   places.visited_on·rating·review는 '요약'으로 앱이 맞춰 둠 (최근 날짜·평균 별점·최근 한줄평)
-- =========================================================
create table if not exists public.visits (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null references public.couples(id) on delete cascade,
  place_id    uuid not null references public.places(id) on delete cascade,
  visited_on  date,
  rating      numeric(2,1) check (rating is null or rating between 0.1 and 5),  -- 0.1 단위 (예: 3.8)
  review      text check (char_length(review) <= 100),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists visits_place_idx on public.visits(place_id, visited_on desc);
create index if not exists visits_couple_idx on public.visits(couple_id);

alter table public.visits enable row level security;
drop policy if exists visits_all on public.visits;
create policy visits_all on public.visits
  for all using (couple_id = public.my_couple_id())
  with check (
    couple_id = public.my_couple_id()
    and exists (select 1 from public.places p where p.id = place_id and p.couple_id = public.my_couple_id()));

do $$ begin alter publication supabase_realtime add table public.visits; exception when others then null; end $$;

-- 예전에 남긴 다녀온 기록은 첫 방문 기록으로 옮김 (이미 기록이 있는 곳은 건너뜀 · 여러 번 실행해도 안전)
insert into public.visits (couple_id, place_id, visited_on, rating, review, created_by, created_at)
select p.couple_id, p.id, p.visited_on, p.rating, p.review, p.created_by, coalesce(p.visited_on::timestamptz, p.created_at)
from public.places p
where p.status = 'visited'
  and (p.visited_on is not null or p.rating is not null or p.review is not null)
  and not exists (select 1 from public.visits v where v.place_id = p.id);

-- =========================================================
-- 위시 메모 · 이미 위를 실행했다면 이 아래만 실행해도 돼요
--   위시마다 따로 적어 두는 메모 (장소 메모·티켓 메모와 같은 칸)
-- =========================================================
alter table public.wishes add column if not exists memo text;

-- =========================================================
-- 별점 0.1 단위 · 이미 위를 실행했다면 이 아래만 실행해도 돼요
--   3.8점처럼 소수 한 자리까지 (예전엔 0.5 단위만). 장소 요약 별점도 평균을 0.1 단위로
-- =========================================================
alter table public.places drop constraint if exists places_rating_check;
alter table public.places add constraint places_rating_check
  check (rating is null or rating between 0.1 and 5);
alter table public.visits drop constraint if exists visits_rating_check;
alter table public.visits add constraint visits_rating_check
  check (rating is null or rating between 0.1 and 5);

-- =========================================================
-- 캘린더 메모 · 이미 위를 실행했다면 이 아래만 실행해도 돼요
--   날짜마다 둘이 같이 쓰는 메모 한 칸 (그날 창에서 쓰고, 추억 타임라인에도 보임)
-- =========================================================
create table if not exists public.day_memos (
  couple_id   uuid not null references public.couples(id) on delete cascade,
  day         date not null,
  memo        text not null check (char_length(memo) between 1 and 500),
  updated_by  uuid default auth.uid() references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now(),
  primary key (couple_id, day)
);

alter table public.day_memos enable row level security;
drop policy if exists day_memos_all on public.day_memos;
create policy day_memos_all on public.day_memos
  for all using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id());

do $$ begin alter publication supabase_realtime add table public.day_memos; exception when others then null; end $$;

-- =========================================================
-- 위시 해본 기간 · 이미 위를 실행했다면 이 아래만 실행해도 돼요
--   여행처럼 며칠에 걸쳐 해본 위시: done_on(시작) ~ done_until(끝). 하루면 done_until은 비움
-- =========================================================
alter table public.wishes add column if not exists done_until date;
alter table public.wishes drop constraint if exists wishes_done_until_check;
alter table public.wishes add constraint wishes_done_until_check
  check (done_until is null or (done_on is not null and done_until >= done_on));

-- =========================================================
-- 위시 볼 것 · 이미 위를 실행했다면 이 아래만 실행해도 돼요
--   위시 종류: do(할 것: 같이 나가서 할 일) | watch(볼 것: 영화·드라마·예능 등). 예전 위시는 모두 할 것
-- =========================================================
alter table public.wishes add column if not exists kind text not null default 'do';
alter table public.wishes drop constraint if exists wishes_kind_check;
alter table public.wishes add constraint wishes_kind_check check (kind in ('do', 'watch'));

-- =========================================================
-- 우리의 선곡 · 이미 위를 실행했다면 이 아래만 실행해도 돼요
--   둘이 쌓는 플레이리스트. 유튜브 뮤직 링크의 영상 번호로 저장하고, 누르면 유튜브 뮤직 앱으로 열림
-- =========================================================
create table if not exists public.songs (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null references public.couples(id) on delete cascade,
  video_id    text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  title       text not null check (char_length(title) between 1 and 200),
  artist      text check (artist is null or char_length(artist) <= 200),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  unique (couple_id, video_id)
);
create index if not exists songs_couple_created_idx on public.songs (couple_id, created_at desc);

alter table public.songs enable row level security;
drop policy if exists songs_all on public.songs;
create policy songs_all on public.songs
  for all using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id());

do $$ begin alter publication supabase_realtime add table public.songs; exception when others then null; end $$;

-- =========================================================
-- 선곡 게시 · 이미 위를 실행했다면 이 아래만 실행해도 돼요
--   플리에서 '게시'를 누른 곡이 지도 위 '오늘의 선곡'에. 고른 시각(posted_at)과 넣은 시각 중 늦은 쪽이 제일 최근인 곡을 띄움
-- =========================================================
alter table public.songs add column if not exists posted_at timestamptz;
