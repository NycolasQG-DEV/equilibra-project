-- Remove contact identifier no longer collected or used by the application.
alter table if exists workers drop column if exists phone_hash;
