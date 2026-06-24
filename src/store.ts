/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { create } from "zustand";
import { TelegramUser, ClashPlayer, Match, BotMessage, ToastAlert } from "./types";

interface AppState {
  telegramUser: TelegramUser | null;
  clashPlayer: ClashPlayer | null;
  matchStatus: "idle" | "searching" | "matched" | "playing" | "completed";
  queueTime: number;
  activeMatch: Match | null;
  botMessages: BotMessage[];
  isLoading: boolean;
  isBotOpen: boolean;
  activeToast: ToastAlert | null;
  language: "fa" | "en" | "ar";
  
  // Actions
  setTelegramUser: (user: TelegramUser) => void;
  setClashPlayer: (player: ClashPlayer | null) => void;
  setLanguage: (lang: "fa" | "en" | "ar") => void;
  initializeUser: (user: TelegramUser) => Promise<void>;
  setLoading: (loading: boolean) => void;
  toggleBot: (isOpen?: boolean) => void;
  showToast: (title: string, message: string, type?: ToastAlert["type"], duration?: number) => void;
  dismissToast: () => void;
  
  // Async Matchmaking Functions
  lookupPlayer: (tag: string) => Promise<ClashPlayer | null>;
  verifyAndConnectPlayer: (tag: string, token: string) => Promise<ClashPlayer | null>;
  startQueue: () => Promise<boolean>;
  cancelQueue: () => Promise<boolean>;
  pollStatus: () => Promise<void>;
  reportOutcome: (winnerTag: string) => Promise<void>;
  
  // Bot Simulator Functions
  loadBotMessages: () => Promise<void>;
  sendMessageToBot: (text: string) => Promise<void>;
}

// Default simulated Telegram user for desktop preview in AI Studio
const DEFAULT_TG_USER: TelegramUser = {
  id: 104859620,
  first_name: "سامان",
  last_name: "کریمی",
  username: "Saman_CR",
  photo_url: "https://api.dicebear.com/7.x/pixel-art/svg?seed=ClashRoyale"
};

// Helper to retrieve auth headers with the Telegram initData hash for server-side verification
const getAuthHeaders = (additionalHeaders: Record<string, string> = {}): Record<string, string> => {
  const headers: Record<string, string> = {
    ...additionalHeaders,
  };
  if (typeof window !== "undefined" && window.Telegram?.WebApp?.initData) {
    headers["X-Telegram-Init-Data"] = window.Telegram.WebApp.initData;
  }
  return headers;
};

// Check if running inside a real Telegram WebApp and extract user dynamically
const getInitialTelegramUser = (): TelegramUser => {
  if (typeof window !== "undefined" && window.Telegram?.WebApp) {
    const webApp = window.Telegram.WebApp;
    try {
      webApp.ready();
      webApp.expand(); // Expand the WebApp screen inside Telegram automatically
    } catch (e) {
      console.warn("Telegram WebApp initialization failed:", e);
    }
    
    const initDataUnsafe = webApp.initDataUnsafe;
    if (initDataUnsafe && initDataUnsafe.user) {
      console.log("Found real Telegram WebApp context:", initDataUnsafe.user);
      return {
        id: initDataUnsafe.user.id,
        first_name: initDataUnsafe.user.first_name || "",
        last_name: initDataUnsafe.user.last_name || "",
        username: initDataUnsafe.user.username || "",
        photo_url: initDataUnsafe.user.photo_url || `https://api.dicebear.com/7.x/pixel-art/svg?seed=${initDataUnsafe.user.id}`
      };
    }
  }
  return DEFAULT_TG_USER;
};

export const useAppStore = create<AppState>((set, get) => ({
  telegramUser: getInitialTelegramUser(),
  clashPlayer: null,
  matchStatus: "idle",
  queueTime: 0,
  activeMatch: null,
  botMessages: [],
  isLoading: false,
  isBotOpen: false,
  activeToast: null,
  language: "en",

  setTelegramUser: (user) => set({ telegramUser: user }),
  setLanguage: (lang) => {
    set({ language: lang });
    const { telegramUser } = get();
    if (telegramUser) {
      fetch("/api/user/language", {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          telegramId: telegramUser.id,
          language: lang
        })
      }).catch(err => console.error("Failed to sync language preference to server:", err));
    }
  },
  
  showToast: (title, message, type = "info", duration = 4000) => {
    const id = Math.random().toString(36).substring(2, 9);
    set({ activeToast: { id, title, message, type, duration } });
  },

  dismissToast: () => set({ activeToast: null }),
  
  setClashPlayer: (player) => {
    set({ clashPlayer: player });
    const { telegramUser } = get();
    if (telegramUser) {
      if (player) {
        localStorage.setItem(`clash_player_${telegramUser.id}`, JSON.stringify(player));
        fetch("/api/user/link", {
          method: "POST",
          headers: getAuthHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            telegramId: telegramUser.id,
            playerTag: player.tag,
            playerProfile: player
          })
        }).catch(err => console.error("Failed to sync link with server:", err));
      } else {
        localStorage.removeItem(`clash_player_${telegramUser.id}`);
        fetch("/api/user/unlink", {
          method: "POST",
          headers: getAuthHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ telegramId: telegramUser.id })
        }).catch(err => console.error("Failed to sync unlink with server:", err));
      }
    }
  },

  initializeUser: async (user: TelegramUser) => {
    set({ telegramUser: user });
    
    // 1. Try loading from localStorage first (for instant feedback)
    const cached = localStorage.getItem(`clash_player_${user.id}`);
    if (cached) {
      try {
        const player = JSON.parse(cached);
        set({ clashPlayer: player });
        console.log("Loaded cached player profile optimistically:", player);
      } catch (e) {
        console.warn("Could not parse cached player profile:", e);
      }
    }

    // 2. Query the server for the official linked player
    try {
      const res = await fetch(`/api/user/linked-player/${user.id}`, {
        headers: getAuthHeaders()
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          if (data.language) {
            set({ language: data.language });
          }
          if (data.found) {
            set({ clashPlayer: data.playerProfile });
            localStorage.setItem(`clash_player_${user.id}`, JSON.stringify(data.playerProfile));
            console.log("Restored linked player profile and language from server:", data.playerProfile, data.language);
          } else if (cached) {
            // If server doesn't have it but client does, sync to server
            const player = JSON.parse(cached);
            await fetch("/api/user/link", {
              method: "POST",
              headers: getAuthHeaders({ "Content-Type": "application/json" }),
              body: JSON.stringify({
                telegramId: user.id,
                playerTag: player.tag,
                playerProfile: player
              })
            });
          }
        }
      }
    } catch (e) {
      console.warn("Could not restore linked player profile from server:", e);
    }
  },

  setLoading: (loading) => set({ isLoading: loading }),
  toggleBot: (isOpen) => set((state) => ({ isBotOpen: isOpen !== undefined ? isOpen : !state.isBotOpen })),

  lookupPlayer: async (tag: string) => {
    set({ isLoading: true });
    try {
      // Supercell tags do not contain the letters O, I, S, Z. They are replaced by 0, 1, 5, 2.
      const sanitized = tag
        .toUpperCase()
        .replace("#", "")
        .replace(/O/g, "0")
        .replace(/I/g, "1")
        .replace(/S/g, "5")
        .replace(/Z/g, "2")
        .trim();
      const res = await fetch(`/api/clash/player/${sanitized}`);
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.message || "بازیکن یافت نشد. لطفاً مجدداً تلاش کنید.");
      }
      const data = await res.json();
      set({ clashPlayer: data.player, isLoading: false });
      return data.player;
    } catch (e: any) {
      console.error("خطا در یافتن بازیکن:", e);
      set({ isLoading: false });
      throw e; // Propagate the error so calling components can catch and display it
    }
  },

  verifyAndConnectPlayer: async (tag: string, token: string) => {
    set({ isLoading: true });
    try {
      const sanitized = tag
        .toUpperCase()
        .replace("#", "")
        .replace(/O/g, "0")
        .replace(/I/g, "1")
        .replace(/S/g, "5")
        .replace(/Z/g, "2")
        .trim();

      // 1. Fetch player profile to verify the player exists and map details
      const playerRes = await fetch(`/api/clash/player/${sanitized}`);
      if (!playerRes.ok) {
        const errJson = await playerRes.json().catch(() => ({}));
        throw new Error(errJson.message || "بازیکن با این تگ یافت نشد.");
      }
      const playerData = await playerRes.json();

      // 2. Verify token on Supercell API (or proxy / simulated environment)
      const verifyRes = await fetch("/api/clash/verify-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tag: sanitized, token: token.trim() })
      });

      if (!verifyRes.ok) {
        const errJson = await verifyRes.json().catch(() => ({}));
        throw new Error(errJson.message || "توکن وارد شده نامعتبر است.");
      }

      const verifyData = await verifyRes.json();
      if (verifyData.success) {
        set({ clashPlayer: playerData.player, isLoading: false });
        get().showToast(
          "اتصال موفقیت‌آمیز اکانت 🎮",
          `پروفایل کلش رویال ${playerData.player.name} با موفقیت به اکانت تلگرام شما متصل شد.`,
          "success",
          4000
        );
        return playerData.player;
      } else {
        throw new Error(verifyData.message || "تایید هویت توکن ناموفق بود.");
      }
    } catch (e: any) {
      console.error("خطا در تایید هویت و اتصال اکانت:", e);
      set({ isLoading: false });
      get().showToast(
        "خطا در اتصال اکانت ❌",
        e.message || "امکان برقراری ارتباط با سرور کلش رویال وجود ندارد.",
        "error",
        5000
      );
      throw e;
    }
  },

  startQueue: async () => {
    const { telegramUser, clashPlayer } = get();
    if (!telegramUser || !clashPlayer) return false;

    set({ isLoading: true });
    try {
      const res = await fetch("/api/matchmaking/join", {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          telegramId: telegramUser.id,
          tgUser: telegramUser,
          playerTag: clashPlayer.tag,
          playerProfile: clashPlayer
        })
      });
      if (!res.ok) throw new Error("اتصال به سرور مچمیکینگ برقرار نشد");
      set({ matchStatus: "searching", queueTime: 0, isLoading: false });
      get().loadBotMessages(); // Reload simulated chat messages
      get().showToast(
        "جستجوی حریف آغاز شد 🔍",
        "سیستم در حال اسکن کلش رویال برای یافتن حریف هم‌سطح شماست...",
        "info",
        4000
      );
      return true;
    } catch (e: any) {
      console.error(e);
      set({ isLoading: false });
      get().showToast(
        "خطای ارتباط با مچمیکینگ ❌",
        e.message || "شروع نوبت مچمیکینگ با شکست مواجه شد.",
        "error",
        4000
      );
      return false;
    }
  },

  cancelQueue: async () => {
    const { telegramUser } = get();
    if (!telegramUser) return false;

    set({ isLoading: true });
    try {
      const res = await fetch("/api/matchmaking/cancel", {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ telegramId: telegramUser.id })
      });
      if (!res.ok) throw new Error("لغو جستجو انجام نشد");
      set({ matchStatus: "idle", queueTime: 0, activeMatch: null, isLoading: false });
      get().loadBotMessages();
      get().showToast(
        "مچمیکینگ لغو شد ❌",
        "جستجوی حریف با موفقیت لغو شد.",
        "warning",
        3000
      );
      return true;
    } catch (e: any) {
      console.error(e);
      set({ isLoading: false });
      get().showToast(
        "خطا در لغو جستجو ❌",
        e.message || "توقف جستجو با خطا مواجه شد.",
        "error",
        3000
      );
      return false;
    }
  },

  pollStatus: async () => {
    const { telegramUser, matchStatus } = get();
    if (!telegramUser || matchStatus === "idle") return;

    try {
      const res = await fetch(`/api/matchmaking/status/${telegramUser.id}`, {
        headers: getAuthHeaders()
      });
      if (!res.ok) return;
      const data = await res.json();

      if (data.status === "matched") {
        const previousStatus = get().matchStatus;
        set({ 
          matchStatus: "matched", 
          activeMatch: data.match,
          queueTime: 0 
        });
        get().loadBotMessages();
        
        // Show Bottom-Sheet Toast only on the moment of match detection transition
        if (previousStatus === "searching") {
          const opponentName = data.match.player2?.player.name || "یک حریف پرقدرت";
          get().showToast(
            "حریف پیدا شد! ⚔️",
            `شما با موفقیت به رقیب هم‌سطح خود، ${opponentName}، متصل شدید!`,
            "match_found",
            6000
          );
        }
      } else if (data.status === "searching") {
        set({ 
          matchStatus: "searching", 
          queueTime: data.queueTime || get().queueTime + 1 
        });
      } else if (data.status === "idle" && matchStatus !== "completed") {
        set({ matchStatus: "idle", activeMatch: null, queueTime: 0 });
      }
    } catch (e) {
      console.warn("Error polling matchmaking status:", e);
    }
  },

  reportOutcome: async (winnerTag: string) => {
    const { activeMatch, telegramUser } = get();
    if (!activeMatch || !telegramUser) return;

    set({ isLoading: true });
    try {
      const res = await fetch("/api/matchmaking/report-outcome", {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          matchId: activeMatch.id,
          telegramId: telegramUser.id,
          winnerTag
        })
      });
      if (!res.ok) throw new Error("ثبت نتیجه با خطا مواجه شد");
      const data = await res.json();
      set({ matchStatus: "completed", activeMatch: data.match, isLoading: false });
      get().loadBotMessages();
      get().showToast(
        "ثبت نتیجه مسابقه 🏆",
        "نتیجه نبرد با موفقیت در جدول امتیازات کلش رویال ثبت و کاپ‌های شما به‌روز شد.",
        "success",
        5000
      );
    } catch (e: any) {
      console.error(e);
      set({ isLoading: false });
      get().showToast(
        "خطا در ثبت نتیجه ❌",
        e.message || "خطایی در ثبت و گزارش نتیجه رخ داد.",
        "error",
        4000
      );
    }
  },

  loadBotMessages: async () => {
    const { telegramUser } = get();
    if (!telegramUser) return;
    try {
      const res = await fetch(`/api/bot/messages/${telegramUser.id}`, {
        headers: getAuthHeaders()
      });
      if (res.ok) {
        const messages = await res.json();
        set({ botMessages: messages });
      }
    } catch (e) {
      console.warn("Could not load bot messages", e);
    }
  },

  sendMessageToBot: async (text: string) => {
    const { telegramUser } = get();
    if (!telegramUser || !text.trim()) return;

    try {
      // Optimistically append user message
      const optimMessage: BotMessage = {
        id: `optim-${Date.now()}`,
        chatId: telegramUser.id,
        sender: "user",
        text,
        timestamp: Date.now()
      };
      set((state) => ({ botMessages: [...state.botMessages, optimMessage] }));

      const res = await fetch("/api/bot/simulate-message", {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          telegramId: telegramUser.id,
          tgUser: telegramUser,
          text
        })
      });

      if (res.ok) {
        // Poll messages after a short delay for bot's response
        setTimeout(() => {
          get().loadBotMessages();
        }, 700);
      }
    } catch (e) {
      console.warn("Could not send message to bot", e);
    }
  }
}));
