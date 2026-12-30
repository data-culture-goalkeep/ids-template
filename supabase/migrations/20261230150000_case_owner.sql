-- Case owner (Dec 2026): the staff member responsible for a case is one of the client's app users.
-- case.owner_id (a person) stays for owners who don't sign in, such as a teacher; the app uses owner_user_id.
alter table ids."case" add column if not exists owner_user_id uuid references ids.app_user (id);
create index if not exists case_owner_user_id_idx on ids."case" (owner_user_id);
comment on column ids."case".owner_user_id is 'Staff member (app user) responsible for the case';
