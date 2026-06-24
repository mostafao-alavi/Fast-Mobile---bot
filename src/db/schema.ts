import { pgTable, text, integer, bigint, timestamp, uuid, jsonb } from "drizzle-orm/pg-core";

// 1. Users table
export const users = pgTable("users", {
  telegramId: bigint("telegram_id", { mode: "number" }).primaryKey(),
  username: text("username"),
  firstName: text("first_name").notNull(),
  playerTag: text("player_tag").unique(),
  authStatus: text("auth_status").default("connected"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  lastLogin: timestamp("last_login", { withTimezone: true }).defaultNow(),
});

// 2. Player Profiles table
export const playerProfiles = pgTable("player_profiles", {
  playerTag: text("player_tag").primaryKey(),
  name: text("name").notNull(),
  trophies: integer("trophies").default(0).notNull(),
  bestTrophies: integer("best_trophies").default(0).notNull(),
  arenaName: text("arena_name"),
  clanName: text("clan_name"),
  clanTag: text("clan_tag"),
  clanBadgeUrl: text("clan_badge_url"),
  wins: integer("wins").default(0),
  losses: integer("losses").default(0),
  currentDeck: jsonb("current_deck"),
  lastUpdated: timestamp("last_updated", { withTimezone: true }).defaultNow(),
});

// 3. Matchmaking Pool table
export const matchmakingPoolTable = pgTable("matchmaking_pool", {
  telegramId: bigint("telegram_id", { mode: "number" }).primaryKey().references(() => users.telegramId, { onDelete: "cascade" }),
  playerTag: text("player_tag").notNull(),
  trophies: integer("trophies").notNull(),
  joinedAt: timestamp("joined_at", { withTimezone: true }).defaultNow(),
});

// 4. Match History table
export const matchHistoryTable = pgTable("match_history", {
  matchId: uuid("match_id").defaultRandom().primaryKey(),
  player1Tag: text("player_1_tag").notNull(),
  player1Tg: bigint("player_1_tg", { mode: "number" }).notNull(),
  player2Tag: text("player_2_tag").notNull(),
  player2Tg: bigint("player_2_tg", { mode: "number" }).notNull(),
  trophyAvg: integer("trophy_avg").notNull(),
  status: text("status").default("matched"), // 'matched', 'playing', 'completed', 'disputed'
  winnerTag: text("winner_tag"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});
