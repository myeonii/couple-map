-- =========================================================
-- 우리 갈 곳 · 1단계 스키마
-- Supabase 대시보드 > SQL Editor 에 통째로 붙여넣고 Run
-- =========================================================

create extension if not exists pgcrypto;

-- 커플 공간 ------------------------------------------------
create table if not exists public.couples (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default '우리',
  invite_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 6)),
  created_at  timestamptz not null default now()
);

-- 회원 ↔ 커플 (한 사람은 한 커플에만) -------------------------
create table if not exists public.members (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  couple_id  uuid not null references public.couples(id) on delete cascade,
  nickname   text,
  created_at timestamptz not null default now()
);

-- 장소 ------------------------------------------------------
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
  theme          text not null default 'etc'
                 check (theme in ('food','cafe','stay','fun','etc')),
  region_sido    text,
  region_sigungu text,
  status         text not null default 'want' check (status in ('want','visited')),
  memo           text,
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now()
);

create index if not exists places_couple_idx on public.places(couple_id, created_at desc);
create unique index if not exists places_dedupe_idx
  on public.places(couple_id, external_id) where external_id is not null;

-- 내 커플 ID (RLS에서 사용) ----------------------------------
create or replace function public.my_couple_id()
returns uuid language sql stable security definer set search_path = public as $$
  select couple_id from public.members where user_id = auth.uid()
$$;

-- 커플 만들기 -----------------------------------------------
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

-- 초대코드로 들어가기 (최대 2명) ------------------------------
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

-- RLS: 내 커플 데이터만 보이게 ---------------------------------
alter table public.couples enable row level security;
alter table public.members enable row level security;
alter table public.places  enable row level security;

drop policy if exists couples_select on public.couples;
create policy couples_select on public.couples
  for select using (id = public.my_couple_id());

drop policy if exists couples_update on public.couples;
create policy couples_update on public.couples
  for update using (id = public.my_couple_id());

drop policy if exists members_select on public.members;
create policy members_select on public.members
  for select using (couple_id = public.my_couple_id());

drop policy if exists members_update_self on public.members;
create policy members_update_self on public.members
  for update using (user_id = auth.uid());

drop policy if exists places_all on public.places;
create policy places_all on public.places
  for all using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id());

-- 실시간 동기화 (상대가 추가하면 바로 보이게) ---------------------
do $$ begin
  alter publication supabase_realtime add table public.places;
exception when others then null; end $$;

-- =========================================================
-- 위시리스트 (줄글 메모) · 이미 위 스키마를 실행했다면 이 아래만 실행해도 돼요
-- =========================================================
create table if not exists public.wishes (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null references public.couples(id) on delete cascade,
  content     text not null check (length(btrim(content)) > 0),
  done        boolean not null default false,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists wishes_couple_idx on public.wishes(couple_id, created_at desc);

alter table public.wishes enable row level security;

drop policy if exists wishes_all on public.wishes;
create policy wishes_all on public.wishes
  for all using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id());

do $$ begin
  alter publication supabase_realtime add table public.wishes;
exception when others then null; end $$;

-- =========================================================
-- 2단계 · 위시 ↔ 장소 연결, 인스타 링크 · 이미 위를 실행했다면 이 아래만 실행해도 돼요
-- =========================================================
alter table public.places add column if not exists insta_urls text[] not null default '{}';
alter table public.wishes add column if not exists insta_urls text[] not null default '{}';
alter table public.wishes add column if not exists place_id uuid references public.places(id) on delete set null;

create index if not exists wishes_place_idx on public.wishes(place_id) where place_id is not null;

-- 다른 커플의 장소에는 연결 못 하게
drop policy if exists wishes_all on public.wishes;
create policy wishes_all on public.wishes
  for all using (couple_id = public.my_couple_id())
  with check (
    couple_id = public.my_couple_id()
    and (place_id is null or exists (
      select 1 from public.places p where p.id = place_id and p.couple_id = public.my_couple_id()))
  );

-- =========================================================
-- 홈 헤더 · 우리 시작한 날 (디데이) · 이미 위를 실행했다면 이 아래만 실행해도 돼요
-- =========================================================
alter table public.couples add column if not exists started_on date;

-- =========================================================
-- 위시 하나에 장소 여러 개 (place_id → place_ids) · 이미 위를 실행했다면 이 아래만 실행해도 돼요
-- =========================================================
alter table public.wishes add column if not exists place_ids uuid[] not null default '{}';

-- 기존 연결 옮기기 (place_id 칼럼이 남아 있을 때만)
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'wishes' and column_name = 'place_id') then
    update public.wishes set place_ids = array[place_id]
      where place_id is not null and not (place_id = any(place_ids));
  end if;
end $$;

-- 내 커플 장소만 연결 가능
drop policy if exists wishes_all on public.wishes;
create policy wishes_all on public.wishes
  for all using (couple_id = public.my_couple_id())
  with check (
    couple_id = public.my_couple_id()
    and not exists (
      select 1 from unnest(place_ids) as pid
      where not exists (select 1 from public.places p where p.id = pid and p.couple_id = public.my_couple_id()))
  );

alter table public.wishes drop column if exists place_id;
create index if not exists wishes_place_ids_idx on public.wishes using gin (place_ids);

-- 장소를 지우면 위시에서도 빼기
create or replace function public.unlink_deleted_place()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update wishes set place_ids = array_remove(place_ids, old.id) where old.id = any(place_ids);
  return old;
end $$;

drop trigger if exists places_unlink_wishes on public.places;
create trigger places_unlink_wishes after delete on public.places
  for each row execute function public.unlink_deleted_place();

-- =========================================================
-- 공간에서 나가기 · 이미 위를 실행했다면 이 아래만 실행해도 돼요
-- 상대가 남아 있으면 나만 빠지고 데이터는 그대로.
-- 혼자 남은 공간이면 p_delete_space = true 일 때만 공간(장소·위시 포함)을 지우고 나가요.
-- =========================================================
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

-- =========================================================
-- 예약 (티켓·숙소·공연 등, 기간 지정) · 이미 위를 실행했다면 이 아래만 실행해도 돼요
-- =========================================================
create table if not exists public.bookings (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null references public.couples(id) on delete cascade,
  kind        text not null default 'etc' check (kind in ('show','travel','stay','transport','food','etc')),
  title       text not null check (length(btrim(title)) > 0),
  starts_on   date not null,
  ends_on     date check (ends_on is null or ends_on >= starts_on),
  start_time  time,
  code        text,              -- 예약번호
  url         text,              -- 예약 확인 링크
  memo        text,
  place_ids   uuid[] not null default '{}',
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);

create index if not exists bookings_couple_idx on public.bookings(couple_id, starts_on);

alter table public.bookings enable row level security;

drop policy if exists bookings_all on public.bookings;
create policy bookings_all on public.bookings
  for all using (couple_id = public.my_couple_id())
  with check (
    couple_id = public.my_couple_id()
    and not exists (
      select 1 from unnest(place_ids) as pid
      where not exists (select 1 from public.places p where p.id = pid and p.couple_id = public.my_couple_id()))
  );

-- 장소를 지우면 예약에서도 빼기 (위시와 같은 트리거 함수에 추가)
create or replace function public.unlink_deleted_place()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update wishes   set place_ids = array_remove(place_ids, old.id) where old.id = any(place_ids);
  update bookings set place_ids = array_remove(place_ids, old.id) where old.id = any(place_ids);
  return old;
end $$;

do $$ begin
  alter publication supabase_realtime add table public.bookings;
exception when others then null; end $$;

-- =========================================================
-- 예약 ↔ 위시 연결 (위시 하나에 예약 여러 개) · 이미 위를 실행했다면 이 아래만 실행해도 돼요
-- =========================================================
alter table public.bookings add column if not exists wish_id uuid references public.wishes(id) on delete set null;
create index if not exists bookings_wish_idx on public.bookings(wish_id) where wish_id is not null;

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

-- =========================================================
-- 티켓: 유효기간 / 날짜 지정, 사용 완료 · 이미 위를 실행했다면 이 아래만 실행해도 돼요
--   mode 'until' = 유효기간 (ends_on 만료일 필수, starts_on 사용 시작일 선택)
--   mode 'date'  = 날짜 지정 (starts_on 필수, ends_on 선택)
-- =========================================================
alter table public.bookings add column if not exists mode text;
update public.bookings set mode = 'date' where mode is null;          -- 이미 등록한 건 날짜 지정으로
alter table public.bookings alter column mode set default 'until';
alter table public.bookings alter column mode set not null;
alter table public.bookings alter column starts_on drop not null;
alter table public.bookings add column if not exists used boolean not null default false;

alter table public.bookings drop constraint if exists bookings_mode_check;
alter table public.bookings add constraint bookings_mode_check check (
  (mode = 'until' and ends_on is not null) or (mode = 'date' and starts_on is not null));

alter table public.bookings drop constraint if exists bookings_kind_check;
alter table public.bookings add constraint bookings_kind_check
  check (kind in ('voucher','show','transport','stay','food','travel','etc'));

-- =========================================================
-- 다녀온 기록: 다녀온 날짜, 별점, 한줄평 · 이미 위를 실행했다면 이 아래만 실행해도 돼요
-- =========================================================
alter table public.places add column if not exists visited_on date;
alter table public.places add column if not exists rating smallint check (rating between 1 and 5);
alter table public.places add column if not exists review text check (char_length(review) <= 100);

-- =========================================================
-- 별점 0.5점 단위 (0.5 ~ 5.0) · 이미 위를 실행했다면 이 아래만 실행해도 돼요
-- =========================================================
alter table public.places drop constraint if exists places_rating_check;
alter table public.places alter column rating type numeric(2,1) using rating::numeric;
alter table public.places add constraint places_rating_check
  check (rating between 0.5 and 5 and rating * 2 = floor(rating * 2));

-- =========================================================
-- 오늘의 한마디 (헤더 포스트잇) · 이미 위를 실행했다면 이 아래만 실행해도 돼요
-- =========================================================
alter table public.couples add column if not exists note text check (char_length(note) <= 60);
alter table public.couples add column if not exists note_by uuid references auth.users(id) on delete set null;
alter table public.couples add column if not exists note_at timestamptz;

-- 상대가 바꾸면 바로 보이게
do $$ begin
  alter publication supabase_realtime add table public.couples;
exception when others then null; end $$;

-- =========================================================
-- 다음 데이트 날짜 (타이틀 밑 한 줄) · 이미 위를 실행했다면 이 아래만 실행해도 돼요
-- =========================================================
alter table public.couples add column if not exists next_date date;

-- =========================================================
-- 포스트잇 답글 · 이미 위를 실행했다면 이 아래만 실행해도 돼요
--   note_at: 어느 한마디에 단 답글인지 (새 한마디를 붙이면 답글도 새로 시작)
-- =========================================================
create table if not exists public.note_replies (
  id         uuid primary key default gen_random_uuid(),
  couple_id  uuid not null references public.couples(id) on delete cascade,
  note_at    timestamptz not null,
  body       text not null check (char_length(body) between 1 and 60),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists note_replies_note_idx on public.note_replies(couple_id, note_at);

alter table public.note_replies enable row level security;
drop policy if exists note_replies_all on public.note_replies;
create policy note_replies_all on public.note_replies
  for all using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id());

-- 상대가 답글 달면 바로 보이게
do $$ begin
  alter publication supabase_realtime add table public.note_replies;
exception when others then null; end $$;

-- =========================================================
-- 캘린더 · 근무표와 그날 할 일 · 이미 위를 실행했다면 이 아래만 실행해도 돼요
--   shifts: 사람별 하루 근무 (kind 예: morning 모닝 / night 야간 / off 비). 하루에 한 칸
--   plans : 그날 하기로 한 것 ("이때 이거 하자"), 장소·위시를 붙일 수 있음
-- =========================================================
create table if not exists public.shifts (
  couple_id  uuid not null references public.couples(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  day        date not null,
  kind       text not null check (char_length(kind) between 1 and 12),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);
create index if not exists shifts_couple_day_idx on public.shifts(couple_id, day);

create table if not exists public.plans (
  id         uuid primary key default gen_random_uuid(),
  couple_id  uuid not null references public.couples(id) on delete cascade,
  day        date not null,
  title      text not null check (char_length(title) between 1 and 60),
  place_id   uuid references public.places(id) on delete set null,
  wish_id    uuid references public.wishes(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists plans_couple_day_idx on public.plans(couple_id, day);

alter table public.shifts enable row level security;
alter table public.plans  enable row level security;

-- 근무표: 우리 커플 것만, 그리고 우리 커플 멤버의 근무만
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

-- 상대가 바꾸면 바로 보이게
do $$ begin
  alter publication supabase_realtime add table public.shifts;
exception when others then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.plans;
exception when others then null; end $$;

-- =========================================================
-- 캘린더 개인 일정 · 이미 위를 실행했다면 이 아래만 실행해도 돼요
--   plans.for_user: 비어 있으면 '같이 할 일', 사람이 정해져 있으면 그 사람 개인 일정 (둘 다 볼 수 있음)
-- =========================================================
alter table public.plans add column if not exists for_user uuid references auth.users(id) on delete cascade;

-- =========================================================
-- 캘린더 데이트 날 · 이미 위를 실행했다면 이 아래만 실행해도 돼요
--   plans.is_date: 그날을 데이트 날로 표시 (달력에 분홍 💕). 홈 '다음 데이트'는 이 중 가장 가까운 날로 맞춤
-- =========================================================
alter table public.plans add column if not exists is_date boolean not null default false;

-- =========================================================
-- 위시 해본 날 · 이미 위를 실행했다면 이 아래만 실행해도 돼요
--   wishes.done_on: '해봤어요'를 누른 날(바꿀 수 있음). 되돌리면 비움
-- =========================================================
alter table public.wishes add column if not exists done_on date;
update public.wishes set done_on = (updated_at at time zone 'Asia/Seoul')::date where done and done_on is null;

-- =========================================================
-- 티켓 만료 없음 · 이미 위를 실행했다면 이 아래만 실행해도 돼요
--   유효기간 티켓(mode 'until')도 만료일(ends_on)을 비울 수 있게 (멤버십·평생 이용권 등)
-- =========================================================
alter table public.bookings drop constraint if exists bookings_mode_check;
alter table public.bookings add constraint bookings_mode_check check (
  mode = 'until' or (mode = 'date' and starts_on is not null));

-- =========================================================
-- 우리 일정 여러 개 붙이기 · 이미 위를 실행했다면 이 아래만 실행해도 돼요
--   plans.place_ids / wish_ids: 우리 일정 하나에 장소·위시를 여러 개 붙임
--   (예전 place_id·wish_id는 첫 번째 것으로 같이 채워 둠)
-- =========================================================
alter table public.plans add column if not exists place_ids uuid[] not null default '{}';
alter table public.plans add column if not exists wish_ids  uuid[] not null default '{}';

-- =========================================================
-- 생일 · 이미 위를 실행했다면 이 아래만 실행해도 돼요
--   couples.birthdays: 설정 '우리 공간 꾸미기'에서 넣는 각자 생일(양력) { user_id: 'YYYY-MM-DD' }
--   캘린더에 매년 🎂로 표시
-- =========================================================
alter table public.couples add column if not exists birthdays jsonb not null default '{}'::jsonb;
