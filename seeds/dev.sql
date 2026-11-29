-- Sample entries for the LOCAL database only (not a migration):
--   npx wrangler d1 execute DB --local --file seeds/dev.sql
-- Starts by clearing the table, so it can be run again. Never run it with --remote.
-- line_count is the note's lines (wrapped at 44 characters) plus the signature line.
DELETE FROM guestbook_entry;

INSERT INTO guestbook_entry (page, line, line_count, ink, name, note, status, created_at) VALUES
  (1, 0,  3, 'black', 'Lorem',       'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor.', 'approved', '2026-11-18 09:12:00'),
  (1, 5,  3, 'blue',  'Ipsum',       'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi.', 'approved', '2026-11-15 22:40:00'),
  (1, 10, 2, 'green', 'Dolor',       'Lorem ipsum dolor sit amet.', 'approved', '2026-11-09 17:05:00'),
  (1, 16, 3, 'red',   'Sit Amet',    'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi.', 'approved', '2026-11-02 06:30:00'),
  (2, 2,  4, 'black', 'Consectetur', 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.', 'approved', '2026-10-27 13:20:00'),
  (2, 11, 3, 'red',   'Adipiscing',  'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi.', 'pending', '2026-11-20 20:00:00'),
  (2, 19, 2, 'blue',  'Elit',        'Ut enim ad minim veniam.', 'approved', '2026-10-20 03:15:00'),
  (3, 6,  2, 'red',   'Sed',         'Duis aute irure dolor.', 'approved', '2026-10-14 11:45:00'),
  (3, 14, 3, 'black', 'Eiusmod',     'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor.', 'approved', '2026-10-03 05:50:00'),
  (4, 1,  2, 'blue',  'Tempor',      'Excepteur sint occaecat cupidatat.', 'pending', '2026-11-21 08:10:00'),
  (5, 3,  3, 'black', 'Incididunt',  'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi.', 'rejected', '2026-11-19 14:00:00'),
  (8, 22, 2, 'green', 'Magna',       'Lorem ipsum dolor sit amet.', 'approved', '2026-09-30 19:25:00');
