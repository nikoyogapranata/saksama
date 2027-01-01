-- 4 MB for each image, the same as MAX_IMAGE_BYTES in src/lib/image.ts.
-- Vercel refuses a request above about 4.5 MB before our code can answer.
update storage.buckets set file_size_limit = 4194304 where id = 'evidence';
