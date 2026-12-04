-- Aumenta o limite de cada arquivo de 5 MB para 10 MB (04/12/2026)
update storage.buckets set file_size_limit = 10485760 where id = 'documentos';
