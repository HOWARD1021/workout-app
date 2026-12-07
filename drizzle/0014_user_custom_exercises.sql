-- Let users own custom exercises. NULL user_id = built-in catalog exercise.
ALTER TABLE exercises ADD COLUMN user_id text REFERENCES "user"(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_exercises_user_id ON exercises (user_id);
