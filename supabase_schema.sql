-- ==========================================
-- Fast Mobile (Clash Royale P2P Matchmaking)
-- Supabase PostgreSQL Schema Definition
-- ==========================================

-- ۱. جدول کاربران (Users)
-- برای ذخیره آیدی تلگرام و وضعیت کلی احراز هویت بازیکن
CREATE TABLE IF NOT EXISTS users (
    telegram_id BIGINT PRIMARY KEY,
    username VARCHAR(100),
    first_name VARCHAR(100) NOT NULL,
    player_tag VARCHAR(20) UNIQUE, -- تگ متصل شده بازیکن
    auth_status VARCHAR(20) DEFAULT 'connected', -- 'connected', 'banned'
    created_at TIMESTAMPTZ DEFAULT NOW(),
    last_login TIMESTAMPTZ DEFAULT NOW()
);

-- ۲. پروفایل‌های کلش رویال بازیکنان (PlayerProfiles)
-- ذخیره اطلاعات خوانده شده از Clash Royale API جهت مچمیکینگ سریع‌تر و آفلاین
CREATE TABLE IF NOT EXISTS player_profiles (
    player_tag VARCHAR(20) PRIMARY KEY REFERENCES users(player_tag) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    trophies INTEGER NOT NULL DEFAULT 0,
    best_trophies INTEGER NOT NULL DEFAULT 0,
    arena_name VARCHAR(100),
    clan_name VARCHAR(100),
    clan_tag VARCHAR(20),
    clan_badge_url TEXT,
    wins INTEGER DEFAULT 0,
    losses INTEGER DEFAULT 0,
    current_deck JSONB, -- ذخیره کارت‌های دک به صورت آرایه‌ای از JSON
    last_updated TIMESTAMPTZ DEFAULT NOW()
);

-- ۳. استخر مچمیکینگ فعال (MatchmakingPool)
-- ذخیره بازیکنانی که به صورت فعال به دنبال بازی هستند
CREATE TABLE IF NOT EXISTS matchmaking_pool (
    telegram_id BIGINT PRIMARY KEY REFERENCES users(telegram_id) ON DELETE CASCADE,
    player_tag VARCHAR(20) NOT NULL,
    trophies INTEGER NOT NULL,
    joined_at TIMESTAMPTZ DEFAULT NOW()
);

-- ۴. تاریخچه بازی‌ها (MatchHistory)
-- ثبت اطلاعات بازی‌های مچ شده و برنده بازی
CREATE TABLE IF NOT EXISTS match_history (
    match_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    player_1_tag VARCHAR(20) NOT NULL,
    player_1_tg BIGINT NOT NULL,
    player_2_tag VARCHAR(20) NOT NULL,
    player_2_tg BIGINT NOT NULL,
    trophy_avg INTEGER NOT NULL,
    status VARCHAR(20) DEFAULT 'matched', -- 'matched', 'playing', 'completed', 'disputed'
    winner_tag VARCHAR(20),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

-- ۵. ایجاد ایندکس‌ها برای کوئری‌های سریع و مچمیکینگ برق‌آسا
CREATE INDEX IF NOT EXISTS idx_pool_trophies ON matchmaking_pool(trophies);
CREATE INDEX IF NOT EXISTS idx_history_players ON match_history(player_1_tag, player_2_tag);

-- ۶. سکشن فانکشن خودکار پاکسازی (جلوگیری از ماندن کاربر در استخر پس از ۱۵ دقیقه)
CREATE OR REPLACE FUNCTION clean_old_matchmaking_pool()
RETURNS trigger AS $$
BEGIN
  DELETE FROM matchmaking_pool WHERE joined_at < NOW() - INTERVAL '15 minutes';
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
