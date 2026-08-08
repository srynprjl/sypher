-- Sypher MySQL schema
-- Auto-applied on boot when MySQL is reachable (see server/db.mjs). Older
-- databases are ALTERed in place by migrateUuidColumns() so existing rows
-- survive the int -> CHAR(36) id change (old numeric ids stay valid strings).
-- All tables are InnoDB + utf8mb4 so emoji/latin text both work on cPanel.

CREATE TABLE IF NOT EXISTS servers (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(60) NOT NULL,
  description VARCHAR(240) NOT NULL DEFAULT '',
  -- Shown on the join info screen when someone opens the server.
  welcome_text VARCHAR(400) NOT NULL DEFAULT '',
  icon_color VARCHAR(16) NOT NULL DEFAULT '#8b5cf6',
  cooldown_seconds INT NOT NULL DEFAULT 5,
  -- NULL = created by an admin (otherwise it holds the users.id of the creator)
  owner_id INT NULL,
  -- 'link'   = only reachable via the invite link (default for user-created)
  -- 'public' = listed in the public directory so anyone can find and join it
  -- 'all'    = admin only: shown in every visitor's sidebar (broadcast)
  visibility VARCHAR(10) NOT NULL DEFAULT 'link',
  -- Optional custom invite-link slug: /c/<slug> instead of /s/<uuid>.
  -- Must be unique; NULL = use the uuid link.
  slug VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_servers_owner (owner_id),
  INDEX idx_servers_visibility (visibility),
  UNIQUE KEY uq_servers_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- User accounts (open registration). Admins are users with role='admin' —
-- one account system, one login. A user can create servers and their
-- "servers I messaged" list syncs across devices via user_servers below.
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(32) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,
  role ENUM('user','admin') NOT NULL DEFAULT 'user',
  -- Optional self-set badge shown next to the user's name in chat
  -- (e.g. 'DEV', 'Founder'). Replaces the auto [USER]/[OWNER] badge.
  custom_badge VARCHAR(24) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Servers a user has messaged in / joined (cross-device sidebar sync).
CREATE TABLE IF NOT EXISTS user_servers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  server_id CHAR(36) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_user_server (user_id, server_id),
  CONSTRAINT fk_us_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_us_server FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS channels (
  id INT AUTO_INCREMENT PRIMARY KEY,
  server_id CHAR(36) NOT NULL,
  name VARCHAR(60) NOT NULL,
  topic VARCHAR(160) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_channels_server (server_id),
  CONSTRAINT fk_ch_server FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  channel_id INT NOT NULL,
  -- Guest uuid for anonymous visitors, or "u:<user_id>" for logged-in users
  -- (so their edit/delete rights follow them across devices).
  sender_id VARCHAR(80) NOT NULL,
  display_name VARCHAR(32) NOT NULL,
  is_anon TINYINT(1) NOT NULL DEFAULT 1,
  content TEXT NOT NULL,
  -- At-rest encrypted body (AES-256-GCM, keyed by JWT_SECRET — server/crypto.mjs).
  -- content keeps legacy plaintext for rows created before encryption; new
  -- messages store ciphertext here and leave content empty.
  content_enc TEXT NULL,
  -- Media attachment (JSON: {url, name, size, mime, kind}) — files live in
  -- UPLOAD_DIR or ./uploads; this stores only the reference.
  attachment TEXT NULL,
  reply_to INT NULL,
  ip_hash VARCHAR(32) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  edited_at DATETIME(3) NULL,
  INDEX idx_messages_channel (channel_id, created_at),
  CONSTRAINT fk_msg_channel FOREIGN KEY (channel_id) REFERENCES channels(id) ON DELETE CASCADE,
  CONSTRAINT fk_msg_reply FOREIGN KEY (reply_to) REFERENCES messages(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Payments logged from the checkout. Card data is hashed — never store real
-- card numbers. plan/amount describe the purchased membership tier.
CREATE TABLE IF NOT EXISTS payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(120) NOT NULL DEFAULT '',
  card_brand VARCHAR(20) NOT NULL DEFAULT 'unknown',
  card_last4 VARCHAR(4) NOT NULL,
  card_hash VARCHAR(64) NOT NULL,
  expiry VARCHAR(5) NOT NULL DEFAULT '',
  cvv_hash VARCHAR(64) NOT NULL,
  plan VARCHAR(20) NOT NULL DEFAULT 'boost',
  amount INT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'received',
  ip VARCHAR(64) NOT NULL DEFAULT '',
  user_agent VARCHAR(300) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Direct messages between logged-in users. Conversations pair two users
-- (user_a < user_b always, so the unique key dedupes both directions).
CREATE TABLE IF NOT EXISTS conversations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_a INT NOT NULL,
  user_b INT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_conversation_pair (user_a, user_b),
  INDEX idx_conv_a (user_a),
  INDEX idx_conv_b (user_b)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS dm_messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  conversation_id INT NOT NULL,
  sender_id INT NOT NULL,
  -- TEXT columns can't take a DEFAULT on MySQL 5.7 (cPanel) — leave it bare.
  content TEXT NOT NULL,
  content_enc TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_dm_conv (conversation_id, created_at),
  CONSTRAINT fk_dm_conv FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS visits (
  id INT AUTO_INCREMENT PRIMARY KEY,
  session_id VARCHAR(80) NOT NULL,
  ip VARCHAR(64) NOT NULL DEFAULT '',
  country VARCHAR(64) NOT NULL DEFAULT '',
  region VARCHAR(64) NOT NULL DEFAULT '',
  city VARCHAR(64) NOT NULL DEFAULT '',
  user_agent VARCHAR(300) NOT NULL DEFAULT '',
  platform VARCHAR(24) NOT NULL DEFAULT '',
  path VARCHAR(200) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_visits_session (session_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
