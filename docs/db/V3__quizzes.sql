begin;

create table quizzes(
    id uuid primary key default gen_random_uuid(),
    note_id uuid not null references notes(id) on delete cascade,
    question_count integer not null check(question_count > 0),
    difficulty varchar(16) not null check(difficulty in ('easy', 'medium', 'hard')),
    questions jsonb not null,
    created_at timestamptz not null default now()
);

create index idx_quizzes_note_id on quizzes(note_id);

commit;
