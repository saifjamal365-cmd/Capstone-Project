-- Embeddings upgrade: the AI service keeps one all-MiniLM-L6-v2 vector per profile in profile_embeddings.
-- text_hash says which profile text (and model) a vector was made from, so it is only made again after the
-- profile changes. The index makes "search by meaning" (cosine distance) fast as the number of profiles grows.
-- The table still has no policies: only the AI service (direct database connection) can read or write it.
alter table profile_embeddings add column text_hash text;
create index profile_embeddings_cosine on profile_embeddings using hnsw (embedding vector_cosine_ops);
