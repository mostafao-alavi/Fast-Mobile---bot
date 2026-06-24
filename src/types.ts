/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  photo_url?: string;
}

export interface ClashCard {
  name: string;
  level: number;
  maxLevel: number;
  iconUrl: string;
}

export interface ClashClan {
  tag: string;
  name: string;
  badgeId: number;
  badgeUrl?: string;
}

export interface ClashPlayer {
  tag: string;
  name: string;
  trophies: number;
  bestTrophies: number;
  arenaName: string;
  clan?: ClashClan;
  role?: string;
  wins: number;
  losses: number;
  currentDeck: ClashCard[];
}

export interface MatchmakingUser {
  telegramId: number;
  tgUser: TelegramUser;
  playerTag: string;
  playerProfile: ClashPlayer;
  joinedAt: number;
}

export type MatchStatus = 'searching' | 'matched' | 'playing' | 'completed';

export interface Match {
  id: string;
  player1: {
    telegramId: number;
    tgUser: TelegramUser;
    player: ClashPlayer;
  };
  player2?: {
    telegramId: number;
    tgUser: TelegramUser;
    player: ClashPlayer;
  };
  status: MatchStatus;
  battleRoomUrl?: string;
  winnerTag?: string;
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
}

export interface BotMessage {
  id: string;
  chatId: number;
  sender: 'bot' | 'user';
  text: string;
  timestamp: number;
  inlineButtons?: { text: string; url?: string; callbackData?: string }[];
}

export interface DatabaseSchema {
  // SQL Schema reference (in Persian & English comments)
  usersSql: string;
  profilesSql: string;
  poolSql: string;
  historySql: string;
}

export interface ToastAlert {
  id: string;
  type: "success" | "info" | "warning" | "error" | "match_found";
  title: string;
  message: string;
  duration?: number;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: any;
    };
  }
}

