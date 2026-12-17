-- Standard HTTP Idempotency-Key storage for booking write operations.
-- Single-transaction READ COMMITTED model: committed rows always hold the final response snapshot;
-- rolled-back attempts leave no orphaned rows.

create table idempotency_keys (
    id uuid primary key,
    actor_id uuid not null,
    operation varchar(64) not null,
    idempotency_key varchar(128) not null,
    request_hash varchar(64) not null,
    response_status integer,
    response_location varchar(255),
    response_body text,
    created_at timestamptz not null default current_timestamp,
    completed_at timestamptz,
    expires_at timestamptz not null,
    constraint uq_idempotency_actor_op_key unique (actor_id, operation, idempotency_key),
    constraint chk_idempotency_response_status check (
        response_status is null or response_status between 200 and 299
    ),
    constraint fk_idempotency_keys_actor foreign key (actor_id)
        references users (id) on delete cascade
);

create index idx_idempotency_keys_expires_at on idempotency_keys (expires_at);
