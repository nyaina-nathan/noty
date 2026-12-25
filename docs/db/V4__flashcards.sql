begin;

create table flashcards(
    id uuid primary key default gen_random_uuid(),
    note_id uuid not null references notes(id) on delete cascade,
    front text not null,
    back text not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index idx_flashcards_note_id on flashcards(note_id);

commit;
