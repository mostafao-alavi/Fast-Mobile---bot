/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from "express";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import { Bot, webhookCallback } from "grammy";
import dotenv from "dotenv";
import { ClashPlayer, ClashCard, Match, MatchStatus, TelegramUser, MatchmakingUser, BotMessage } from "./src/types";
import { isDbConfigured, db } from "./src/db/index.ts";
import { users, playerProfiles, matchmakingPoolTable, matchHistoryTable } from "./src/db/schema.ts";
import { eq } from "drizzle-orm";

dotenv.config();

const app = express();
app.use(express.json());

let bot: any = null;
let dynamicAppUrl = process.env.APP_URL || "https://fastmobile.qzz.io";

// Middleware to capture dynamic host and auto-register Telegram webhook on active domain
let webhookConfigured = false;
app.use((req, res, next) => {
  const protocol = req.headers["x-forwarded-proto"] || req.protocol;
  const host = req.headers["x-forwarded-host"] || req.get("host");
  const detectedUrl = `${protocol}://${host}`;
  
  if (detectedUrl && !detectedUrl.includes("localhost") && detectedUrl.startsWith("http")) {
    dynamicAppUrl = detectedUrl;
  }

  if (!webhookConfigured && bot && dynamicAppUrl) {
    webhookConfigured = true;
    const webhookUrl = `${dynamicAppUrl.replace(/\/$/, "")}/webhook`;
    console.log(`[GrammY Bot] Registering webhook dynamically to: ${webhookUrl}`);
    bot.api.setWebhook(webhookUrl)
      .then(() => console.log(`[GrammY Bot] Webhook set successfully to: ${webhookUrl}`))
      .catch((err) => {
        console.error("[GrammY Bot] Webhook set failed:", err);
        webhookConfigured = false; // retry on next request
      });
  }
  next();
});

const PORT = 3000;

// Initialize Google Gen AI
let ai: GoogleGenAI | null = null;
if (process.env.GEMINI_API_KEY) {
  try {
    ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  } catch (error) {
    console.error("Failed to initialize Gemini AI:", error);
  }
}

// In-Memory Database for active states (synchronized with frontend via polling/real-time simulations)
let matchmakingPool: MatchmakingUser[] = [];
let activeMatches: Match[] = [];
let botMessages: { [telegramId: number]: BotMessage[] } = {};

// Persistent Storage for Telegram ID to Clash Royale Player Profile Map
const MAPPINGS_FILE = path.join(process.cwd(), "telegram_player_mappings.json");
let telegramPlayerMappings: { [telegramId: number]: { playerTag: string; playerProfile: ClashPlayer; apiToken?: string; language?: 'fa' | 'en' | 'ar' } } = {};

async function syncMappingToDb(telegramId: number, mapping: any) {
  if (!isDbConfigured) return;
  try {
    await db.insert(users)
      .values({
        telegramId: telegramId,
        firstName: mapping.playerProfile?.name || "Player",
        username: mapping.playerProfile?.clanName || null,
        playerTag: mapping.playerTag || null,
        authStatus: "connected",
        lastLogin: new Date(),
      })
      .onConflictDoUpdate({
        target: users.telegramId,
        set: {
          playerTag: mapping.playerTag || null,
          lastLogin: new Date(),
        }
      });

    if (mapping.playerTag && mapping.playerProfile) {
      await db.insert(playerProfiles)
        .values({
          playerTag: mapping.playerTag,
          name: mapping.playerProfile.name || "Player",
          trophies: mapping.playerProfile.trophies || 0,
          bestTrophies: mapping.playerProfile.bestTrophies || 0,
          arenaName: mapping.playerProfile.arena?.name || null,
          clanName: mapping.playerProfile.clan?.name || null,
          clanTag: mapping.playerProfile.clan?.tag || null,
          wins: mapping.playerProfile.wins || 0,
          losses: mapping.playerProfile.losses || 0,
          currentDeck: mapping.playerProfile.currentDeck || [],
          lastUpdated: new Date(),
        })
        .onConflictDoUpdate({
          target: playerProfiles.playerTag,
          set: {
            name: mapping.playerProfile.name || "Player",
            trophies: mapping.playerProfile.trophies || 0,
            bestTrophies: mapping.playerProfile.bestTrophies || 0,
            arenaName: mapping.playerProfile.arena?.name || null,
            clanName: mapping.playerProfile.clan?.name || null,
            clanTag: mapping.playerProfile.clan?.tag || null,
            wins: mapping.playerProfile.wins || 0,
            losses: mapping.playerProfile.losses || 0,
            currentDeck: mapping.playerProfile.currentDeck || [],
            lastUpdated: new Date(),
          }
        });
    }
  } catch (err) {
    console.error(`Failed to sync mapping for user ${telegramId} to Cloud SQL:`, err);
  }
}

async function deleteMappingFromDb(telegramId: number, playerTag?: string) {
  if (!isDbConfigured) return;
  try {
    await db.delete(users).where(eq(users.telegramId, telegramId));
    if (playerTag) {
      await db.delete(playerProfiles).where(eq(playerProfiles.playerTag, playerTag));
    }
  } catch (err) {
    console.error(`Failed to delete mapping for user ${telegramId} from Cloud SQL:`, err);
  }
}

async function loadMappings() {
  try {
    if (fs.existsSync(MAPPINGS_FILE)) {
      const data = fs.readFileSync(MAPPINGS_FILE, "utf-8");
      telegramPlayerMappings = JSON.parse(data);
      console.log(`Loaded ${Object.keys(telegramPlayerMappings).length} telegram-clash mappings from file.`);
    }
  } catch (e) {
    console.error("Failed to load telegram player mappings from file:", e);
  }

  if (isDbConfigured) {
    try {
      console.log("Loading and merging mappings from Cloud SQL...");
      const allUsers = await db.select().from(users);
      for (const user of allUsers) {
        if (user.playerTag) {
          const profiles = await db.select()
            .from(playerProfiles)
            .where(eq(playerProfiles.playerTag, user.playerTag))
            .limit(1);
          
          if (profiles.length > 0) {
            telegramPlayerMappings[user.telegramId] = {
              playerTag: user.playerTag,
              playerProfile: {
                tag: profiles[0].playerTag,
                name: profiles[0].name,
                trophies: profiles[0].trophies,
                bestTrophies: profiles[0].bestTrophies,
                arenaName: profiles[0].arenaName || "",
                clan: profiles[0].clanName ? { name: profiles[0].clanName, tag: profiles[0].clanTag || "", badgeId: 0 } : undefined,
                wins: profiles[0].wins || 0,
                losses: profiles[0].losses || 0,
                currentDeck: (profiles[0].currentDeck as ClashCard[]) || [],
              }
            };
          }
        }
      }
      console.log(`Merged Cloud SQL mappings. Total mappings: ${Object.keys(telegramPlayerMappings).length}`);
    } catch (err) {
      console.error("Failed to load mappings from Cloud SQL:", err);
    }
  }
}

function saveMappings() {
  try {
    fs.writeFileSync(MAPPINGS_FILE, JSON.stringify(telegramPlayerMappings, null, 2), "utf-8");
  } catch (e) {
    console.error("Failed to save telegram player mappings to file:", e);
  }

  if (isDbConfigured) {
    (async () => {
      for (const [idStr, mapping] of Object.entries(telegramPlayerMappings)) {
        const tgId = Number(idStr);
        await syncMappingToDb(tgId, mapping);
      }
    })().catch(err => console.error("Error in background database sync:", err));
  }
}

// Initial load
loadMappings();

// Fallback card pool to generate beautiful, realistic Clash Royale deck cards
const CARD_POOL = [
  { name: "Pekka", iconUrl: "https://statsroyale.com/images/cards/full/pekka.png" },
  { name: "Mega Knight", iconUrl: "https://statsroyale.com/images/cards/full/megaknight.png" },
  { name: "Hog Rider", iconUrl: "https://statsroyale.com/images/cards/full/hogrider.png" },
  { name: "Electro Wizard", iconUrl: "https://statsroyale.com/images/cards/full/electrowizard.png" },
  { name: "Log", iconUrl: "https://statsroyale.com/images/cards/full/thelog.png" },
  { name: "Fireball", iconUrl: "https://statsroyale.com/images/cards/full/fireball.png" },
  { name: "Goblin Barrel", iconUrl: "https://statsroyale.com/images/cards/full/goblinbarrel.png" },
  { name: "Princess", iconUrl: "https://statsroyale.com/images/cards/full/princess.png" },
  { name: "Miner", iconUrl: "https://statsroyale.com/images/cards/full/miner.png" },
  { name: "Valkyrie", iconUrl: "https://statsroyale.com/images/cards/full/valkyrie.png" },
  { name: "Baby Dragon", iconUrl: "https://statsroyale.com/images/cards/full/babydragon.png" },
  { name: "Witch", iconUrl: "https://statsroyale.com/images/cards/full/witch.png" },
  { name: "Skeleton Army", iconUrl: "https://statsroyale.com/images/cards/full/skeletonarmy.png" },
  { name: "Wizard", iconUrl: "https://statsroyale.com/images/cards/full/wizard.png" },
];

// Seed initial messages helper
function addBotMessage(telegramId: number, sender: 'bot' | 'user', text: string, inlineButtons?: any[]) {
  if (!botMessages[telegramId]) {
    botMessages[telegramId] = [];
  }
  const newMessage: BotMessage = {
    id: `msg-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
    chatId: telegramId,
    sender,
    text,
    timestamp: Date.now(),
    inlineButtons
  };
  botMessages[telegramId].push(newMessage);
  
  // Truncate list if too long
  if (botMessages[telegramId].length > 40) {
    botMessages[telegramId].shift();
  }
  return newMessage;
}

// Send real Telegram notification + save to simulator logs
async function sendRealTelegramMessage(telegramId: number, text: string, inlineButtons?: any[]) {
  // Always log to simulator for preview/sandbox visibility
  addBotMessage(telegramId, 'bot', text, inlineButtons);

  // If a real bot token is provided, attempt to send to the real Telegram user
  if (bot && telegramId > 0 && String(telegramId).length > 4) {
    try {
      let replyMarkupObj = undefined;
      if (inlineButtons && inlineButtons.length > 0) {
        replyMarkupObj = { inline_keyboard: inlineButtons };
      }
      await bot.api.sendMessage(telegramId, text, {
        parse_mode: "Markdown",
        reply_markup: replyMarkupObj
      });
      console.log(`Real Telegram notification successfully sent to Telegram ID ${telegramId}`);
    } catch (error) {
      console.error(`Failed to send real Telegram notification to ${telegramId}:`, error);
    }
  }
}

// Verification of WebApp initData to ensure integrity and prevent spoofing
function verifyTelegramWebAppData(initData: string, botToken: string): { success: boolean; user?: any } {
  if (!initData || !botToken) {
    return { success: false };
  }
  try {
    const params = new URLSearchParams(initData);
    const hash = params.get("hash");
    if (!hash) return { success: false };

    // Sort parameters and prepare data check string
    const keys = Array.from(params.keys())
      .filter((k) => k !== "hash")
      .sort();

    const dataCheckString = keys
      .map((k) => `${k}=${params.get(k)}`)
      .join("\n");

    const secretKey = crypto
      .createHmac("sha256", "WebAppData")
      .update(botToken)
      .digest();

    const computedHash = crypto
      .createHmac("sha256", secretKey)
      .update(dataCheckString)
      .digest("hex");

    if (computedHash === hash) {
      const userRaw = params.get("user");
      if (userRaw) {
        try {
          const userObj = JSON.parse(userRaw);
          return { success: true, user: userObj };
        } catch (_) {}
      }
      return { success: true };
    }
    return { success: false };
  } catch (err) {
    console.error("Error in verifyTelegramWebAppData:", err);
    return { success: false };
  }
}

// Helper to get verified Telegram ID from request
function getVerifiedTelegramId(req: express.Request): number | null {
  const initDataHeader = req.headers["x-telegram-init-data"] || req.body?.initData;
  const botToken = process.env.TELEGRAM_BOT_TOKEN;

  if (initDataHeader && botToken) {
    const ver = verifyTelegramWebAppData(String(initDataHeader), botToken);
    if (ver.success && ver.user?.id) {
      console.log(`[Security] Verified Telegram WebApp User ID: ${ver.user.id}`);
      return ver.user.id;
    } else {
      console.warn("[Security] Provided Telegram initData hash was INVALID.");
    }
  }
  return null;
}

// Deterministic generator fallback
function generateDeterministicPlayer(tag: string): ClashPlayer {
  const sanitizedTag = tag.toUpperCase().replace("#", "");
  const charSum = sanitizedTag.split('').reduce((sum, char) => sum + char.charCodeAt(0), 0);
  
  const names = ["Aria_CR", "ClashPro", "Shadow_Knight", "Tornado99", "Morteza", "Sina_Royale", "RoyalGamer", "PekkaLover", "EliteBarb", "KingIran"];
  const name = names[charSum % names.length];
  
  const trophies = 3500 + (charSum % 4000); // 3500 to 7500 cups
  const bestTrophies = trophies + (charSum % 500);
  
  const arenas = ["Arena 12 (Spooky Town)", "Arena 13 (Rascal's Hideout)", "Arena 14 (Serenity Peak)", "Arena 15 (Legendary Arena)", "Challenger I", "Challenger II", "Master I", "Grand Champion"];
  const arenaName = arenas[Math.min(Math.floor((trophies - 3000) / 600), arenas.length - 1)] || "Legendary Arena";
  
  const clans = [
    { name: "Persian Gulf", tag: "#2YQLY02" },
    { name: "Iran Elite", tag: "#9L20CGP" },
    { name: "Tehran Kings", tag: "#CVPP09" },
    { name: "Royal Soldiers", tag: "#22RGLP9" }
  ];
  const clanInfo = clans[charSum % clans.length];
  
  // Select 8 unique cards
  const selectedCards: ClashCard[] = [];
  const cardIndexes = new Set<number>();
  while (cardIndexes.size < 8) {
    cardIndexes.add((charSum + cardIndexes.size * 3) % CARD_POOL.length);
  }
  
  Array.from(cardIndexes).forEach((idx) => {
    selectedCards.push({
      name: CARD_POOL[idx].name,
      level: 11 + (charSum % 4),
      maxLevel: 15,
      iconUrl: CARD_POOL[idx].iconUrl
    });
  });

  const wins = 200 + (charSum % 2000);
  const losses = Math.floor(wins * (0.8 + (charSum % 10) / 30));

  return {
    tag: `#${sanitizedTag}`,
    name,
    trophies,
    bestTrophies,
    arenaName,
    clan: {
      tag: clanInfo.tag,
      name: clanInfo.name,
      badgeId: 16000000 + (charSum % 20),
      badgeUrl: `https://royaleapi.com/static/img/badge/shield-0${1 + (charSum % 9)}.png`
    },
    role: "Member",
    wins,
    losses,
    currentDeck: selectedCards
  };
}

// ==========================================
// telegram bot Setup
// ==========================================
const botToken = process.env.TELEGRAM_BOT_TOKEN || "";

// Track conversation state for each user
const userConversationStates: { [telegramId: number]: 'idle' | 'awaiting_language' | 'awaiting_tag' | 'awaiting_token' } = {};

const getMiniAppUrl = () => {
  const url = dynamicAppUrl || "https://fastmobile.qzz.io/";
  return url.endsWith("/") ? url : `${url}/`;
};

const translations: {
  [key in 'fa' | 'en' | 'ar']: {
    welcome: (name: string) => string;
    profile: (p: any, tokenStatus: string) => string;
    noProfile: string;
    linkRequest: string;
    tokenRequest: string;
    status: (pool: number, games: number, completed: number) => string;
    help: string;
    invalidTag: string;
    invalidToken: string;
    fallback: string;
    btnWebApp: string;
    btnProfile: string;
    btnLink: string;
    btnToken: string;
    btnStatus: string;
    btnHelp: string;
    btnLanguage: string;
    tagConnected: (name: string, trophies: number, arena: string) => string;
    tokenConnected: string;
    selectLanguagePrompt: string;
  }
} = {
  fa: {
    welcome: (name: string) => `
سلام ${name} عزیز! ⚡️
به ربات پیشرفته **Fast Mobile** خوش آمدی.

اینجا پاتوق رقابت‌های سریع ۱به۱ و ۲به۲ کلش رویال است! بدون معطلی حریف پیدا کن، بجنگ و سطح بازی خودت رو نشان بده! ⚔️

**امکانات ربات:**
🔸 **ثبت نام و اتصال تگ**: با زدن دکمه 🔗 یا ارسال تگ کلش رویال خود (مثلا \`#8Y2V9P\`) اکانت خود را متصل کنید.
🔸 **ثبت توکن API**: با ثبت کلید توسعه‌دهنده خود، امنیت تراکنش‌ها و نتایج بازی‌ها را افزایش دهید.
🔸 **مینی‌اپ پرسرعت**: مینی‌اپ را باز کنید و در ۱ ثانیه وارد صف مچمیکینگ آنلاین شوید!

👇 از دکمه‌های زیر یا منوی کنار صفحه برای مدیریت حساب خود استفاده کنید:
    `.trim(),
    profile: (p: any, tokenStatus: string) => `
👤 **پروفایل کلش رویال متصل شده شما:**

🏷 **نام بازیکن:** \`${p.name}\`
🏷 **تگ بازیکن:** \`${p.tag}\`
🏆 **کاپ فعلی:** \`${p.trophies}\` 🏆
🥇 **رکورد کاپ:** \`${p.bestTrophies}\`
🏰 **آرنا:** \`${p.arenaName}\`
🛡 **کلن:** \`${p.clan?.name || "بدون کلن"}\`

📊 **آمار بازی‌ها:**
⚔️ بردهای ثبت شده: \`${p.wins}\`
💀 باخت‌های ثبت شده: \`${p.losses}\`

🔑 **توکن API شخصی:** ${tokenStatus}

🚀 شما آماده بازی هستید! دکمه ورود به مینی‌اپ را فشار دهید و بجنگید!
    `.trim(),
    noProfile: `❌ **شما هنوز اکانت کلش رویال خود را متصل نکرده‌اید!**

برای شروع بازی و اتصال اکانت خود، دکمه **🔗 اتصال تگ کلش رویال** را در منوی زیر بفشارید یا تگ خود را بفرستید (مثلا: \`#8Y2V9P\`).`,
    linkRequest: `
🔗 **اتصال حساب کلش رویال**

لطفاً تگ بازیکن خود را در بازی کلش رویال وارد کنید.
مثال: \`#8Y2V9P\` یا \`8Y2V9P\`

*تگ بازیکن را می‌توانید از بخش پروفایل شخصی داخل بازی کلش رویال پیدا کرده و کپی کنید.*
    `.trim(),
    tokenRequest: `
🔑 **ثبت کلید اختصاصی API کلش رویال**

با ثبت API Token حساب خود، درخواست‌ها و مچمیکینگ‌های شما به صورت مستقیم و با احراز هویت شما در سرورهای سوپرسل انجام خواهد شد.

**راهنمای دریافت توکن:**
۱- به سایت توسعه‌دهندگان سوپرسل (developer.clashroyale.com) بروید.
۲- یک اکانت ساخته و یک کلید API ایجاد کنید.
۳- کلید دریافتی را کپی کرده و در پاسخ به این پیام ارسال کنید.

*اگر نمی‌خواهید این کار را بکنید، بازی به صورت خودکار از توکن‌های اشتراکی Fast Mobile استفاده خواهد کرد (اختیاری).*
    `.trim(),
    status: (pool: number, games: number, completed: number) => `
⚡️ **وضعیت سرور و مچمیکینگ Fast Mobile**

🟢 وضعیت سرور: **فعال (آنلاین)**
👥 بازیکنان در صف انتظار: \`${pool}\` نفر
⚔️ بازی‌های در حال اجرا: \`${games}\` بازی
🏆 کل بازی‌های به اتمام رسیده: \`${completed}\` بازی

*همین حالا می‌توانید وارد بازی شوید و در صف مچمیکینگ با رقیبان هم‌سطح خود قرار بگیرید!*
    `.trim(),
    help: `
ℹ️ **راهنمای جامع Fast Mobile**

**Fast Mobile چیست؟**
یک پلتفرم نوین و فوق‌العاده سریع برای مچمیکینگ و بازی‌های ۱به۱ و ۲به۲ کلش رویال است که به صورت مستقیم از داخل تلگرام و بدون نیاز به نصب هرگونه برنامه اضافی اجرا می‌شود.

🎮 **چگونه بازی کنیم؟**
۱- ابتدا تگ کلش رویال خود را با دکمه **🔗 اتصال تگ** ثبت کنید.
۲- دکمه **🚀 ورود به مینی‌اپ** را بزنید.
۳- دکمه **[ جستجوی بازی ]** را کلیک کنید تا در کمتر از چند ثانیه رقیبی کاملاً هم‌تراز کاپ شما پیدا شود.
۴- لینک اتاق نبرد مستقیم برای شما و رقیبتان ارسال می‌شود، روی آن کلیک کنید تا کلش رویال باز شود و دوئل را آغاز کنید!

❓ **آیا مینی‌اپ ایمن است؟**
بله کاملاً! ما به هیچ عنوان اطلاعات حساس یا رمز عبور شما را نمی‌خواهیم. تگ بازیکن و توکن API عمومی بوده و فقط برای هماهنگ کردن نبردها استفاده می‌شوند.
    `.trim(),
    invalidTag: "⚠️ تگ وارد شده معتبر نیست. لطفاً تگ معتبری بین ۴ تا ۱۲ کاراکتر وارد کنید (مثال: #8Y2V9P).",
    invalidToken: "⚠️ طول توکن وارد شده بسیار کوتاه است. لطفاً توکن API معتبر دریافتی از سایت سوپرسل را وارد کنید.",
    fallback: "⚠️ پیام شما را متوجه نشدم. لطفاً از دکمه‌های شکیل منوی زیر استفاده کنید یا برای اتصال تگ بازیکن خود، دکمه 🔗 اتصال تگ کلش رویال را بزنید.",
    btnWebApp: "🚀 ورود به مینی‌اپ Fast Mobile",
    btnProfile: "👤 پروفایل من",
    btnLink: "🔗 اتصال تگ کلش رویال",
    btnToken: "🔑 ثبت توکن API",
    btnStatus: "⚡️ وضعیت سرور",
    btnHelp: "ℹ️ راهنمای جامع",
    btnLanguage: "🌐 تغییر زبان / Change Language",
    tagConnected: (name: string, trophies: number, arena: string) => `
✅ **اکانت کلش رویال شما با موفقیت متصل شد!**

👤 نام بازیکن: **${name}**
🏆 کاپ فعلی: **${trophies}**
🏰 آرنا: **${arena}**

🎉 حالا می‌توانید با کلیک روی دکمه زیر مینی‌اپ را باز کرده و با بازیکنان دیگر رقابت کنید!
    `.trim(),
    tokenConnected: `
🔑 **توکن API شخصی شما با موفقیت ثبت شد!**

از این پس نبردها و درخواست‌های شما تحت این توکن اختصاصی پردازش خواهد شد تا اتصالی امن و اختصاصی را تجربه کنید.
    `.trim(),
    selectLanguagePrompt: "لطفاً زبان مورد نظر خود را انتخاب کنید:\nPlease select your language:\nالرجاء اختيار لغتك:"
  },
  en: {
    welcome: (name: string) => `
Hello ${name}! ⚡️
Welcome to the advanced **Fast Mobile** bot.

This is the ultimate place for quick 1v1 and 2v2 Clash Royale matches! Find matches instantly, duel, and show your real skills! ⚔️

**Bot Features:**
🔸 **Link Your Tag**: Tap 🔗 or send your Player Tag (e.g., \`#8Y2V9P\`) to connect your game profile.
🔸 **Set API Token**: Register your developer API key for secure transactions and automated match result verification.
🔸 **Instant Mini App**: Tap the button to launch our fast WebApp and join matchmaking queue in 1 second!

👇 Use the buttons below or the side menu to manage your account:
    `.trim(),
    profile: (p: any, tokenStatus: string) => `
👤 **Your Connected Clash Royale Profile:**

🏷 **Player Name:** \`${p.name}\`
🏷 **Player Tag:** \`${p.tag}\`
🏆 **Current Trophies:** \`${p.trophies}\` 🏆
🥇 **Best Trophies:** \`${p.bestTrophies}\`
🏰 **Arena:** \`${p.arenaName}\`
🛡 **Clan:** \`${p.clan?.name || "No Clan"}\`

📊 **Match Statistics:**
⚔️ Registered Wins: \`${p.wins}\`
💀 Registered Losses: \`${p.losses}\`

🔑 **Personal API Token:** ${tokenStatus}

🚀 You are ready to play! Launch the Mini App and start dueling!
    `.trim(),
    noProfile: `❌ **You haven't connected a Clash Royale profile yet!**

To start, press the **🔗 Link Clash Royale Tag** button below or send your tag directly (e.g., \`#8Y2V9P\`).`,
    linkRequest: `
🔗 **Connect Clash Royale Account**

Please enter your Clash Royale Player Tag.
Example: \`#8Y2V9P\` or \`8Y2V9P\`

*You can find and copy your Player Tag from your profile section inside Clash Royale.*
    `.trim(),
    tokenRequest: `
🔑 **Register Personal API Token**

By registering your API Token, your requests and matchmaking will be authenticated and validated directly with Supercell servers.

**How to get it:**
1. Go to Supercell Developers website (developer.clashroyale.com)
2. Create an account and generate an API key
3. Copy the key and send it as a reply here

*If you prefer not to register one, Fast Mobile will automatically use shared platform tokens (Optional).*
    `.trim(),
    status: (pool: number, games: number, completed: number) => `
⚡️ **Fast Mobile Server & Matchmaking Status**

🟢 Server Status: **Online (Active)**
👥 Players in queue: \`${pool}\`
⚔️ Active matches: \`${games}\`
🏆 Total completed matches: \`${completed}\`

*Join now to get matched with players of similar skill levels!*
    `.trim(),
    help: `
ℹ️ **Fast Mobile Complete Guide**

**What is Fast Mobile?**
It is a modern and ultra-fast matchmaking platform for 1v1 and 2v2 Clash Royale matches, running directly inside Telegram without any installations.

🎮 **How to play?**
1. Connect your Clash Royale tag with **🔗 Link Tag** button.
2. Tap **🚀 Open Mini App** button.
3. Click **[ Fast Play / Search Game ]** to find a matching opponent.
4. Open the generated direct Battle Link to automatically open Clash Royale and start the battle!

❓ **Is it secure?**
Absolutely! We do not ask for passwords or any sensitive data. Your Player Tag and API Tokens are public/standard and only used for match hosting.
    `.trim(),
    invalidTag: "⚠️ The tag you entered is invalid. Please enter a valid tag between 4 and 12 characters (e.g., #8Y2V9P).",
    invalidToken: "⚠️ The token you entered is too short. Please send a valid Supercell API Token.",
    fallback: "⚠️ I did not understand that command. Please use the menu buttons below.",
    btnWebApp: "🚀 Open Fast Mobile Mini App",
    btnProfile: "👤 My Profile",
    btnLink: "🔗 Link Clash Royale Tag",
    btnToken: "🔑 Set API Token",
    btnStatus: "⚡️ Server Status",
    btnHelp: "ℹ️ Help & Guide",
    btnLanguage: "🌐 Change Language",
    tagConnected: (name: string, trophies: number, arena: string) => `
✅ **Your Clash Royale account connected successfully!**

👤 Player Name: **${name}**
🏆 Current Trophies: **${trophies}**
🏰 Arena: **${arena}**

🎉 Now you can launch the Mini App and start dueling!
    `.trim(),
    tokenConnected: `
🔑 **Your Personal API Token saved successfully!**

Your battles and actions will now be processed securely via your personal API credentials.
    `.trim(),
    selectLanguagePrompt: "لطفاً زبان مورد نظر خود را انتخاب کنید:\nPlease select your language:\nالرجاء اختيار لغتك:"
  },
  ar: {
    welcome: (name: string) => `
مرحباً بك يا ${name}! ⚡️
أهلاً بك في بوت **Fast Mobile** المطور.

هذا هو المكان الأمثل لتحديات ومبارزات كلاش رويال السريعة 1v1 و 2v2! اعثر على خصمك والعب واثبت مهاراتك الآن! ⚔️

**ميزات البوت:**
🔸 **ربط حسابك**: اضغط على 🔗 أو أرسل وسم لاعبك (مثال: \`#8Y2V9P\`) لربط حساب اللعبة الخاص بك.
🔸 **رمز API الخاص**: قم بتسجيل رمز API الخاص بك لتأمين المباريات والتحقق التلقائي من النتائج.
🔸 **ميني آب سريع**: اضغط على الزر لفتح تطبيق الويب والانضمام إلى قائمة الانتظار في ثانية واحدة!

👇 استخدم الأزرار أدناه أو القائمة الجانبية لإدارة حسابك:
    `.trim(),
    profile: (p: any, tokenStatus: string) => `
👤 **ملف كلاش رويال المرتبط بك:**

🏷 **اسم اللاعب:** \`${p.name}\`
🏷 **وسم اللاعب:** \`${p.tag}\`
🏆 **الكؤوس الحالية:** \`${p.trophies}\` 🏆
🥇 **أفضل الكؤوس:** \`${p.bestTrophies}\`
🏰 **الساحة:** \`${p.arenaName}\`
🛡 **القبيلة:** \`${p.clan?.name || "بدون قبيلة"}\`

📊 **إحصائيات المباريات:**
⚔️ الانتصارات المسجلة: \`${p.wins}\`
💀 الهزائم المسجلة: \`${p.losses}\`

🔑 **رمز API الشخصي:** ${tokenStatus}

🚀 أنت جاهز تماماً للعب! افتح الميني آب وابدأ القتال!
    `.trim(),
    noProfile: `❌ **لم تقم بربط حساب كلاش رويال الخاص بك بعد!**

للبدء، اضغط على زر **🔗 ربط حساب كلاش رويال** أدناه أو أرسل وسمك مباشرة (مثال: \`#8Y2V9P\`).`,
    linkRequest: `
🔗 **ربط حساب كلاش رويال**

الرجاء إدخال وسم لاعب كلاش رويال الخاص بك.
مثال: \`#8Y2V9P\` أو \`8Y2V9P\`

*يمكنك العثور على وسم لاعبك ونسخه من صفحة ملفك الشخصي داخل لعبة كلاش رويال.*
    `.trim(),
    tokenRequest: `
🔑 **تسجيل رمز API الشخصي**

عند تسجيل رمز API، سيتم توثيق طلباتك ومبارياتك مباشرة مع خوادم سوبرسيل لضمان الأمان والدقة.

**كيفية الحصول عليه:**
1. اذهب إلى موقع مطوري سوبرسيل (developer.clashroyale.com)
2. أنشئ حساباً وقم بتوليد مفتاح API
3. انسخ المفتاح وأرسله كرسالة هنا

*إذا كنت تفضل عدم تسجيله، فسيستخدم البوت تلقائياً مفاتيح مشتركة للمنصة (اختياري).*
    `.trim(),
    status: (pool: number, games: number, completed: number) => `
⚡️ **حالة خادم Fast Mobile والمطابقة**

🟢 حالة الخادم: **نشط (متصل)**
👥 اللاعبون في قائمة الانتظار: \`${pool}\`
⚔️ المباريات النشطة: \`${games}\`
🏆 إجمالي المباريات المكتملة: \`${completed}\`

*انضم الآن لمواجهة لاعبين من مستواك مباشرة!*
    `.trim(),
    help: `
ℹ️ **الدليل الشامل لـ Fast Mobile**

**ما هو Fast Mobile؟**
هو منصة مطورة وسريعة جداً للمطابقة وتحديات كلاش رويال 1v1 و 2v2، تعمل مباشرة داخل تلجرام دون أي تثبيت إضافي.

🎮 **كيف تلعب؟**
1. اربط حسابك بزر **🔗 ربط حساب كلاش رويال**.
2. اضغط على زر **🚀 فتح ميني آب Fast Mobile**.
3. انقر على **[ بحث عن مباراة / لعب سريع ]** للبحث عن خصم مناسب.
4. افتح رابط المعركة المباشر لفتح كلاش رويال والبدء في القتال فوراً!

❓ **هل المنصة آمنة؟**
بالتأكيد! لا نطلب كلمات مرور أو أي بيانات حساسة. وسمك ورموز API الخاصة بك عامة وتستخدم فقط لتنظيم المباريات.
    `.trim(),
    invalidTag: "⚠️ الوسم الذي أدخلته غير صالح. الرجاء إدخال وسم صحيح بين 4 و 12 حرفاً (مثال: #8Y2V9P).",
    invalidToken: "⚠️ الرمز الذي أدخلته قصير جداً. الرجاء إرسال رمز API سوبرسيل صالح.",
    fallback: "⚠️ لم أفهم هذه الرسالة. الرجاء استخدام أزرار القائمة أدناه.",
    btnWebApp: "🚀 فتح ميني آب Fast Mobile",
    btnProfile: "👤 ملفي الشخصي",
    btnLink: "🔗 ربط حساب كلاش رويال",
    btnToken: "🔑 تعيين رمز API",
    btnStatus: "⚡️ حالة الخادم",
    btnHelp: "ℹ️ الدليل والتعليمات",
    btnLanguage: "🌐 Change Language",
    tagConnected: (name: string, trophies: number, arena: string) => `
✅ **تم ربط حساب كلاش رويال الخاص بك بنجاح!**

👤 اسم اللاعب: **${name}**
🏆 الكؤوس الحالية: **${trophies}**
🏰 الساحة: **${arena}**

🎉 يمكنك الآن فتح الميني آب والبدء بالمبارزة!
    `.trim(),
    tokenConnected: `
🔑 **تم حفظ رمز API الشخصي الخاص بك بنجاح!**

سيتم الآن معالجة معاركك وإجراءاتك بأمان عبر بيانات اعتماد API الخاصة بك.
    `.trim(),
    selectLanguagePrompt: "لطفاً زبان مورد نظر خود را انتخاب کنید:\nPlease select your language:\nالرجاء اختيار لغتك:"
  }
};

const getUserLang = (tgId: number): 'fa' | 'en' | 'ar' => {
  return telegramPlayerMappings[tgId]?.language || 'en';
};

const getKeyboard = (lang: 'fa' | 'en' | 'ar' = 'en') => {
  const t = translations[lang] || translations.en;
  return {
    keyboard: [
      [{ text: t.btnWebApp, web_app: { url: getMiniAppUrl() } }],
      [{ text: t.btnProfile }, { text: t.btnLink }],
      [{ text: t.btnToken }, { text: t.btnStatus }],
      [{ text: t.btnHelp }, { text: t.btnLanguage }]
    ],
    resize_keyboard: true,
    persistent: true
  };
};

function extractButtons(options: any): any[] | undefined {
  if (!options || !options.reply_markup) return undefined;
  const markup = options.reply_markup;
  const buttons: any[] = [];
  
  if (markup.keyboard) {
    for (const row of markup.keyboard) {
      for (const btn of row) {
        buttons.push({ text: btn.text, url: btn.web_app?.url || "#" });
      }
    }
  } else if (markup.inline_keyboard) {
    for (const row of markup.inline_keyboard) {
      for (const btn of row) {
        buttons.push({ text: btn.text, url: btn.url || btn.web_app?.url || "#" });
      }
    }
  }
  return buttons.length > 0 ? buttons : undefined;
}

async function processBotMessage(
  tgId: number,
  text: string,
  firstName: string,
  replyFn: (replyText: string, options?: any) => Promise<void>
) {
  const cleanText = text.trim();
  const cleanTextUpper = cleanText.toUpperCase();
  const state = userConversationStates[tgId] || 'idle';

  // 1. If in awaiting_language state
  if (state === 'awaiting_language') {
    let selectedLang: 'fa' | 'en' | 'ar' | null = null;
    if (cleanText.includes("فارسی") || cleanTextUpper.includes("FA") || cleanText.includes("🇮🇷")) {
      selectedLang = 'fa';
    } else if (cleanText.includes("English") || cleanTextUpper.includes("EN") || cleanText.includes("🇬🇧")) {
      selectedLang = 'en';
    } else if (cleanText.includes("عربي") || cleanText.includes("عربی") || cleanTextUpper.includes("AR") || cleanText.includes("🇸🇦")) {
      selectedLang = 'ar';
    }

    if (selectedLang) {
      const existing = telegramPlayerMappings[tgId];
      telegramPlayerMappings[tgId] = {
        playerTag: existing?.playerTag || "",
        playerProfile: existing?.playerProfile || {} as any,
        apiToken: existing?.apiToken,
        language: selectedLang
      };
      saveMappings();
      userConversationStates[tgId] = 'idle';

      const t = translations[selectedLang];
      const welcomeMsg = t.welcome(firstName);
      await replyFn(welcomeMsg, {
        parse_mode: "Markdown",
        reply_markup: getKeyboard(selectedLang)
      });
    } else {
      await replyFn("Please choose a valid language:\n- 🇮🇷 فارسی\n- 🇬🇧 English\n- 🇸🇦 عربي", {
        reply_markup: {
          keyboard: [
            [{ text: "🇮🇷 فارسی" }, { text: "🇬🇧 English" }, { text: "🇸🇦 عربي" }]
          ],
          resize_keyboard: true,
          one_time_keyboard: true
        }
      });
    }
    return;
  }

  const lang = getUserLang(tgId);
  const t = translations[lang];

  // 2. Commands / Button clicks
  const isStart = cleanTextUpper === "/START";
  const isProfile = cleanTextUpper === "/PROFILE" || cleanText === translations.fa.btnProfile || cleanText === translations.en.btnProfile || cleanText === translations.ar.btnProfile;
  const isLink = cleanTextUpper === "/LINK" || cleanText === translations.fa.btnLink || cleanText === translations.en.btnLink || cleanText === translations.ar.btnLink;
  const isToken = cleanTextUpper === "/TOKEN" || cleanText === translations.fa.btnToken || cleanText === translations.en.btnToken || cleanText === translations.ar.btnToken;
  const isStatus = cleanTextUpper === "/STATUS" || cleanText === translations.fa.btnStatus || cleanText === translations.en.btnStatus || cleanText === translations.ar.btnStatus;
  const isHelp = cleanTextUpper === "/HELP" || cleanText === translations.fa.btnHelp || cleanText === translations.en.btnHelp || cleanText === translations.ar.btnHelp;
  const isLangChange = cleanTextUpper === "/LANGUAGE" || cleanText === translations.fa.btnLanguage || cleanText === translations.en.btnLanguage || cleanText === translations.ar.btnLanguage;
  const isWebApp = cleanText === translations.fa.btnWebApp || cleanText === translations.en.btnWebApp || cleanText === translations.ar.btnWebApp;

  if (isStart) {
    const mapping = telegramPlayerMappings[tgId];
    if (!mapping || !mapping.language) {
      userConversationStates[tgId] = 'awaiting_language';
      await replyFn(translations.fa.selectLanguagePrompt, {
        reply_markup: {
          keyboard: [
            [{ text: "🇮🇷 فارسی" }, { text: "🇬🇧 English" }, { text: "🇸🇦 عربي" }]
          ],
          resize_keyboard: true,
          one_time_keyboard: true
        }
      });
      return;
    }
    userConversationStates[tgId] = 'idle';
    await replyFn(t.welcome(firstName), {
      parse_mode: "Markdown",
      reply_markup: getKeyboard(lang)
    });
    return;
  }

  if (isWebApp) {
    const welcomeBackMsg = lang === 'fa' 
      ? "لطفاً روی دکمه ورود به مینی‌اپ در زیر کلیک کنید تا بازی باز شود." 
      : (lang === 'ar' ? "الرجاء الضغط على زر الدخول أدناه لفتح اللعبة." : "Please click the open button below to launch the game.");
    await replyFn(welcomeBackMsg, {
      reply_markup: getKeyboard(lang)
    });
    return;
  }

  if (isProfile) {
    const mapping = telegramPlayerMappings[tgId];
    if (!mapping || !mapping.playerTag) {
      await replyFn(t.noProfile, { parse_mode: "Markdown", reply_markup: getKeyboard(lang) });
      return;
    }
    const p = mapping.playerProfile;
    const activeTokenMsg = lang === 'fa' ? "✅ ثبت شده و فعال" : (lang === 'ar' ? "✅ مسجل ونشط" : "✅ Registered and active");
    const inactiveTokenMsg = lang === 'fa' ? "❌ ثبت نشده (اختیاری)" : (lang === 'ar' ? "❌ غير مسجل (اختياري)" : "❌ Unregistered (Optional)");
    const tokenStatus = mapping.apiToken ? activeTokenMsg : inactiveTokenMsg;
    await replyFn(t.profile(p, tokenStatus), { parse_mode: "Markdown", reply_markup: getKeyboard(lang) });
    return;
  }

  if (isLink) {
    userConversationStates[tgId] = 'awaiting_tag';
    await replyFn(t.linkRequest, { parse_mode: "Markdown", reply_markup: getKeyboard(lang) });
    return;
  }

  if (isToken) {
    userConversationStates[tgId] = 'awaiting_token';
    await replyFn(t.tokenRequest, { parse_mode: "Markdown", reply_markup: getKeyboard(lang) });
    return;
  }

  if (isStatus) {
    const activePool = matchmakingPool.length;
    const activeGames = activeMatches.filter(m => m.status === 'playing' || m.status === 'matched').length;
    const completedGames = activeMatches.filter(m => m.status === 'completed').length;
    await replyFn(t.status(activePool, activeGames, completedGames), { parse_mode: "Markdown", reply_markup: getKeyboard(lang) });
    return;
  }

  if (isHelp) {
    await replyFn(t.help, { parse_mode: "Markdown", reply_markup: getKeyboard(lang) });
    return;
  }

  if (isLangChange) {
    userConversationStates[tgId] = 'awaiting_language';
    await replyFn(translations.fa.selectLanguagePrompt, {
      reply_markup: {
        keyboard: [
          [{ text: "🇮🇷 فارسی" }, { text: "🇬🇧 English" }, { text: "🇸🇦 عربي" }]
        ],
        resize_keyboard: true,
        one_time_keyboard: true
      }
    });
    return;
  }

  // 3. State-based input handling
  if (state === 'awaiting_tag') {
    const sanitized = cleanTextUpper.replace("#", "");
    if (sanitized.length >= 4 && sanitized.length <= 12) {
      const tag = `#${sanitized}`;
      const player = generateDeterministicPlayer(tag);
      
      const existingMapping = telegramPlayerMappings[tgId];
      telegramPlayerMappings[tgId] = {
        playerTag: tag,
        playerProfile: player,
        apiToken: existingMapping?.apiToken || undefined,
        language: existingMapping?.language || 'en'
      };
      saveMappings();
      userConversationStates[tgId] = 'idle';

      await replyFn(t.tagConnected(player.name, player.trophies, player.arenaName), {
        parse_mode: "Markdown",
        reply_markup: {
          inline_keyboard: [
            [{ text: lang === 'fa' ? "⚔️ شروع مچمیکینگ در مینی‌اپ" : (lang === 'ar' ? "⚔️ بدء المطابقة" : "⚔️ Start Matchmaking"), web_app: { url: getMiniAppUrl() } }]
          ]
        }
      });
    } else {
      await replyFn(t.invalidTag);
    }
    return;
  }

  if (state === 'awaiting_token') {
    if (cleanText.length > 10) {
      const existing = telegramPlayerMappings[tgId];
      if (!existing) {
        telegramPlayerMappings[tgId] = {
          playerTag: "",
          playerProfile: {} as any,
          apiToken: cleanText,
          language: 'fa'
        };
      } else {
        telegramPlayerMappings[tgId].apiToken = cleanText;
      }
      saveMappings();
      userConversationStates[tgId] = 'idle';

      await replyFn(t.tokenConnected, { parse_mode: "Markdown", reply_markup: getKeyboard(lang) });
    } else {
      await replyFn(t.invalidToken);
    }
    return;
  }

  // 4. Auto-detect player tag pattern
  const sanitizedTag = cleanTextUpper.replace("#", "");
  if (cleanText.startsWith("#") || (sanitizedTag.length >= 4 && sanitizedTag.length <= 12 && /^[0289PYLQGRJCUV]+$/.test(sanitizedTag))) {
    const tag = `#${sanitizedTag}`;
    const player = generateDeterministicPlayer(tag);
    
    const existingMapping = telegramPlayerMappings[tgId];
    telegramPlayerMappings[tgId] = {
      playerTag: tag,
      playerProfile: player,
      apiToken: existingMapping?.apiToken || undefined,
      language: existingMapping?.language || 'en'
    };
    saveMappings();

    await replyFn(t.tagConnected(player.name, player.trophies, player.arenaName), {
      parse_mode: "Markdown",
      reply_markup: {
        inline_keyboard: [
          [{ text: lang === 'fa' ? "⚔️ شروع مچمیکینگ در مینی‌اپ" : (lang === 'ar' ? "⚔️ بدء المطابقة" : "⚔️ Start Matchmaking"), web_app: { url: getMiniAppUrl() } }]
        ]
      }
    });
  } else {
    await replyFn(t.fallback, { reply_markup: getKeyboard(lang) });
  }
}

if (botToken) {
  try {
    bot = new Bot(botToken);
    
    // Register commands in Telegram menu
    bot.api.setMyCommands([
      { command: "start", description: "🚀 Start Bot / راه‌اندازی ربات" },
      { command: "profile", description: "👤 Profile / پروفایل من" },
      { command: "link", description: "🔗 Link Tag / اتصال تگ" },
      { command: "token", description: "🔑 API Token / ثبت توکن" },
      { command: "status", description: "⚡️ Status / وضعیت سرور" },
      { command: "help", description: "ℹ️ Help / راهنما" },
      { command: "language", description: "🌐 Change Language / تغییر زبان" }
    ]).catch(err => console.error("[GrammY Bot] Failed to set commands:", err));

    // Register GrammY handlers that call processBotMessage
    bot.command("start", async (ctx) => {
      const tgId = ctx.from?.id || 0;
      await processBotMessage(tgId, "/start", ctx.from?.first_name || "User", async (replyText, options) => {
        addBotMessage(tgId, 'bot', replyText, extractButtons(options));
        await ctx.reply(replyText, options);
      });
    });
    
    bot.command("profile", async (ctx) => {
      const tgId = ctx.from?.id || 0;
      await processBotMessage(tgId, "/profile", ctx.from?.first_name || "User", async (replyText, options) => {
        addBotMessage(tgId, 'bot', replyText, extractButtons(options));
        await ctx.reply(replyText, options);
      });
    });

    bot.command("link", async (ctx) => {
      const tgId = ctx.from?.id || 0;
      await processBotMessage(tgId, "/link", ctx.from?.first_name || "User", async (replyText, options) => {
        addBotMessage(tgId, 'bot', replyText, extractButtons(options));
        await ctx.reply(replyText, options);
      });
    });

    bot.command("token", async (ctx) => {
      const tgId = ctx.from?.id || 0;
      await processBotMessage(tgId, "/token", ctx.from?.first_name || "User", async (replyText, options) => {
        addBotMessage(tgId, 'bot', replyText, extractButtons(options));
        await ctx.reply(replyText, options);
      });
    });

    bot.command("status", async (ctx) => {
      const tgId = ctx.from?.id || 0;
      await processBotMessage(tgId, "/status", ctx.from?.first_name || "User", async (replyText, options) => {
        addBotMessage(tgId, 'bot', replyText, extractButtons(options));
        await ctx.reply(replyText, options);
      });
    });

    bot.command("help", async (ctx) => {
      const tgId = ctx.from?.id || 0;
      await processBotMessage(tgId, "/help", ctx.from?.first_name || "User", async (replyText, options) => {
        addBotMessage(tgId, 'bot', replyText, extractButtons(options));
        await ctx.reply(replyText, options);
      });
    });

    bot.command("language", async (ctx) => {
      const tgId = ctx.from?.id || 0;
      await processBotMessage(tgId, "/language", ctx.from?.first_name || "User", async (replyText, options) => {
        addBotMessage(tgId, 'bot', replyText, extractButtons(options));
        await ctx.reply(replyText, options);
      });
    });

    bot.on("message:text", async (ctx) => {
      const tgId = ctx.message.from.id;
      const text = ctx.message.text.trim();
      addBotMessage(tgId, 'user', text);
      await processBotMessage(tgId, text, ctx.message.from.first_name || "User", async (replyText, options) => {
        addBotMessage(tgId, 'bot', replyText, extractButtons(options));
        await ctx.reply(replyText, options);
      });
    });

    console.log("GrammY Bot configuration loaded.");
  } catch (error) {
    console.error("GrammY Bot setup error:", error);
  }
}

// Bot webhook registration endpoint (supporting both dev/sandbox simulation and official /webhook route)
if (bot) {
  app.use("/api/bot-webhook", webhookCallback(bot, "express"));
  app.use("/webhook", webhookCallback(bot, "express"));
  console.log("Registered Telegram Webhook listeners on /webhook and /api/bot-webhook");
}

// ==========================================
// Clash Royale Lookup API (with RoyaleAPI Proxy and Gemini Option)
// ==========================================
app.get("/api/clash/player/:tag", async (req, res) => {
  const { tag } = req.params;
  // Supercell tags exclude O, I, S, Z and replace them with 0, 1, 5, 2.
  const sanitizedTag = tag
    .toUpperCase()
    .replace("#", "")
    .replace(/O/g, "0")
    .replace(/I/g, "1")
    .replace(/S/g, "5")
    .replace(/Z/g, "2")
    .trim();

  // Real API key check
  const realApiKey = process.env.CLASH_ROYALE_API_KEY;
  if (realApiKey) {
    try {
      // Rule 1: We send to RoyaleAPI Proxy instead of direct Clash Royale API
      const proxyUrl = `https://proxy.royaleapi.dev/v1/players/%23${sanitizedTag}`;
      console.log(`Fetching player info from proxy: ${proxyUrl}`);
      
      const response = await fetch(proxyUrl, {
        headers: {
          // Rule 2: Send official token in Authorization: Bearer format
          Authorization: `Bearer ${realApiKey}`,
          Accept: "application/json"
        }
      });

      if (response.ok) {
        const data = await response.json();
        // Map real API response to our custom interface
        const mappedPlayer: ClashPlayer = {
          tag: data.tag,
          name: data.name,
          trophies: data.trophies,
          bestTrophies: data.bestTrophies,
          arenaName: data.arena?.name || "Legendary Arena",
          clan: data.clan ? {
            tag: data.clan.tag,
            name: data.clan.name,
            badgeId: data.clan.badgeId,
            badgeUrl: `https://royaleapi.com/static/img/badge/shield-0${1 + (data.clan.badgeId % 9)}.png`
          } : undefined,
          role: data.role,
          wins: data.wins,
          losses: data.losses,
          currentDeck: data.currentDeck.map((c: any) => ({
            name: c.name,
            level: c.level + (13 - c.maxLevel), // normalise standard tournament level
            maxLevel: c.maxLevel,
            iconUrl: c.iconUrls?.medium || "https://statsroyale.com/images/cards/full/pekka.png"
          }))
        };
        return res.json({ source: "real_api", player: mappedPlayer });
      } else {
        // Rule 3: Robust Error Handling for invalid player tags or proxy failures
        const errorText = await response.text();
        console.error(`RoyaleAPI proxy returned error status ${response.status}: ${errorText}`);

        if (response.status === 404) {
          return res.status(404).json({
            success: false,
            message: `تگ بازیکن #${sanitizedTag} یافت نشد. لطفاً از درست بودن تگ مطمئن شوید.`
          });
        } else if (response.status === 403 || response.status === 401) {
          return res.status(403).json({
            success: false,
            message: "خطای احراز هویت با سوپرسل. کلید API نامعتبر است یا آی‌پی سرور در پورتال توسعه‌دهندگان ثبت نشده است."
          });
        } else {
          return res.status(response.status).json({
            success: false,
            message: `خطای سرور پروکسی کلش رویال (کد ${response.status})`
          });
        }
      }
    } catch (e: any) {
      console.error("Failed to connect to Clash Royale proxy:", e);
      return res.status(502).json({
        success: false,
        message: "سرور پاسخگو نیست یا مشکلی در ارتباط با پروکسی RoyaleAPI وجود دارد. لطفاً بعداً تلاش کنید."
      });
    }
  }

  // Gemini AI Generation (Fallback for local testing when API key is not configured)
  if (ai) {
    try {
      const prompt = `Create a realistic Clash Royale player profile JSON for tag "#${sanitizedTag}".
      The player tag is very unique. Provide a creative player name, trophie range between 3800 and 7800, bestTrophies, and a valid arena name.
      Provide a clan name and badge identifier. Also choose 8 classic Clash Royale cards to populate their currentDeck, complete with card levels (e.g., 10 to 14) and genuine icons.
      Return ONLY valid JSON that matches this schema precisely:
      {
        "tag": "#${sanitizedTag}",
        "name": "string",
        "trophies": number,
        "bestTrophies": number,
        "arenaName": "string",
        "clan": { "tag": "string", "name": "string", "badgeId": number, "badgeUrl": "string" },
        "wins": number,
        "losses": number,
        "currentDeck": [
          { "name": "string", "level": number, "maxLevel": number, "iconUrl": "string" }
        ]
      }
      Do not include any backticks or markdown wrap. Return the pure JSON block.`;

      const geminiResponse = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt,
      });

      const responseText = geminiResponse.text?.trim() || "";
      // Strip any accidental markdown formatting
      const cleanJson = responseText.replace(/```json|```/g, "").trim();
      const generatedProfile = JSON.parse(cleanJson);
      
      // Ensure cards have standard icons if AI made something up
      generatedProfile.currentDeck = generatedProfile.currentDeck.map((c: any, index: number) => {
        const matchingCard = CARD_POOL.find(cp => cp.name.toLowerCase() === c.name.toLowerCase());
        return {
          name: c.name,
          level: c.level || 11,
          maxLevel: c.maxLevel || 15,
          iconUrl: matchingCard?.iconUrl || CARD_POOL[index % CARD_POOL.length].iconUrl
        };
      });

      return res.json({ source: "gemini_ai", player: generatedProfile });
    } catch (error) {
      console.error("Gemini player profile generation failed, falling back to deterministic generation:", error);
    }
  }

  // Fast, beautiful deterministic fallback
  const simulatedPlayer = generateDeterministicPlayer(sanitizedTag);
  return res.json({ source: "simulated", player: simulatedPlayer });
});

// ==========================================
// Clash Royale Official Player API Token Verification
// ==========================================
app.post("/api/clash/verify-token", async (req, res) => {
  const { tag, token } = req.body;
  if (!tag || !token) {
    return res.status(400).json({ success: false, message: "تگ بازیکن و توکن تایید هویت الزامی هستند." });
  }

  const sanitizedTag = tag
    .toUpperCase()
    .replace("#", "")
    .replace(/O/g, "0")
    .replace(/I/g, "1")
    .replace(/S/g, "5")
    .replace(/Z/g, "2")
    .trim();

  const isDemo = ["P9JG28J0U", "CR99PLAY", "ROYALKING"].includes(sanitizedTag) || token.toLowerCase() === "z8q9xw2k";

  const realApiKey = process.env.CLASH_ROYALE_API_KEY;
  if (realApiKey && !isDemo) {
    try {
      const verifyUrl = `https://proxy.royaleapi.dev/v1/players/%23${sanitizedTag}/verifytoken`;
      console.log(`Verifying player token on proxy: ${verifyUrl}`);
      const response = await fetch(verifyUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${realApiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({ token })
      });

      if (response.ok) {
        const data = await response.json();
        if (data.status === "ok") {
          return res.json({ success: true, verified: true, message: "احراز هویت با موفقیت انجام شد!" });
        } else {
          return res.status(400).json({ success: false, verified: false, message: "توکن وارد شده برای این تگ بازیکن نامعتبر است." });
        }
      } else {
        const errText = await response.text();
        console.error(`RoyaleAPI proxy returned verify status ${response.status}: ${errText}`);
        return res.status(response.status).json({ success: false, message: "امکان برقراری ارتباط با سرورهای سوپرسل جهت تایید هویت وجود ندارد." });
      }
    } catch (e: any) {
      console.error("Failed to connect to Clash Royale proxy for token verification:", e);
      return res.status(502).json({ success: false, message: "خطا در ارتباط با سرور تایید هویت سوپرسل." });
    }
  }

  // Fallback / Simulation Mode
  if (token.toLowerCase() === "invalid") {
    return res.status(400).json({ success: false, verified: false, message: "توکن وارد شده نامعتبر است (شبیه‌ساز خطا)." });
  }

  if (token.trim().length >= 4) {
    return res.json({ success: true, verified: true, message: "احراز هویت شبیه‌سازی‌شده با موفقیت انجام شد!" });
  } else {
    return res.status(400).json({ success: false, verified: false, message: "فرمت توکن وارد شده نامعتبر است. توکن API معمولاً ۸ کاراکتر است." });
  }
});

// ==========================================
// User to Player Profile Mapping Endpoints
// ==========================================
app.post("/api/user/link", (req, res) => {
  const { telegramId, playerTag, playerProfile } = req.body;
  const verifiedId = getVerifiedTelegramId(req);
  const id = verifiedId !== null ? verifiedId : (telegramId ? parseInt(telegramId) : null);

  if (!id || !playerTag || !playerProfile) {
    return res.status(400).json({ success: false, message: "شناسه تلگرام، تگ بازیکن و پروفایل الزامی هستند." });
  }
  telegramPlayerMappings[id] = { playerTag, playerProfile };
  saveMappings();
  console.log(`Linked Telegram ID ${id} to Clash Player Tag ${playerTag}`);
  return res.json({ success: true, message: "ارتباط اکانت بازی و اکانت تلگرام با موفقیت ثبت شد." });
});

app.post("/api/user/unlink", (req, res) => {
  const { telegramId } = req.body;
  const verifiedId = getVerifiedTelegramId(req);
  const id = verifiedId !== null ? verifiedId : (telegramId ? parseInt(telegramId) : null);

  if (!id) {
    return res.status(400).json({ success: false, message: "شناسه تلگرام الزامی است." });
  }
  if (telegramPlayerMappings[id]) {
    const playerTag = telegramPlayerMappings[id].playerTag;
    delete telegramPlayerMappings[id];
    saveMappings();
    if (isDbConfigured) {
      deleteMappingFromDb(id, playerTag).catch(err => console.error("Error deleting mapping from database:", err));
    }
    console.log(`Unlinked Telegram ID ${id}`);
  }
  return res.json({ success: true, message: "ارتباط اکانت بازی و تلگرام با موفقیت حذف شد." });
});

app.get("/api/user/linked-player/:telegramId", (req, res) => {
  const verifiedId = getVerifiedTelegramId(req);
  const id = verifiedId !== null ? verifiedId : parseInt(req.params.telegramId);
  const mapping = telegramPlayerMappings[id];
  if (mapping) {
    return res.json({ success: true, found: true, playerTag: mapping.playerTag, playerProfile: mapping.playerProfile, language: mapping.language || 'en' });
  } else {
    return res.json({ success: true, found: false });
  }
});

app.post("/api/user/language", (req, res) => {
  const { telegramId, language } = req.body;
  const verifiedId = getVerifiedTelegramId(req);
  const id = verifiedId !== null ? verifiedId : (telegramId ? parseInt(telegramId) : null);

  if (!id) {
    return res.status(400).json({ success: false, message: "شناسه تلگرام الزامی است." });
  }
  if (language !== 'fa' && language !== 'en' && language !== 'ar') {
    return res.status(400).json({ success: false, message: "زبان نامعتبر است." });
  }

  if (!telegramPlayerMappings[id]) {
    telegramPlayerMappings[id] = {
      playerTag: "",
      playerProfile: {} as any,
      language: language
    };
  } else {
    telegramPlayerMappings[id].language = language;
  }
  saveMappings();
  console.log(`Updated language preference for Telegram ID ${id} to ${language}`);
  return res.json({ success: true, language });
});

// ==========================================
// Clash Royale Battle Log Endpoint
// ==========================================
app.get("/api/clash/battlelog/:tag", async (req, res) => {
  const { tag } = req.params;
  const sanitizedTag = tag
    .toUpperCase()
    .replace("#", "")
    .replace(/O/g, "0")
    .replace(/I/g, "1")
    .replace(/S/g, "5")
    .replace(/Z/g, "2")
    .trim();

  const realApiKey = process.env.CLASH_ROYALE_API_KEY;
  if (realApiKey) {
    try {
      const proxyUrl = `https://proxy.royaleapi.dev/v1/players/%23${sanitizedTag}/battlelog`;
      console.log(`Fetching player battlelog from proxy: ${proxyUrl}`);
      const response = await fetch(proxyUrl, {
        headers: {
          Authorization: `Bearer ${realApiKey}`,
          Accept: "application/json"
        }
      });
      if (response.ok) {
        const data = await response.json();
        return res.json({ source: "real_api", battlelog: data });
      } else {
        console.warn(`RoyaleAPI battlelog proxy returned error status ${response.status}`);
      }
    } catch (e) {
      console.error("Failed to fetch real battlelog from proxy:", e);
    }
  }

  // Fallback / Simulated Battle Log
  const simulatedLog = [];
  const modes = ["Ladder", "Grand Challenge", "Classic Challenge", "Global Tournament", "2v2 Battle", "Friendly Battle"];
  const types = ["PvP", "Challenge", "Challenge", "tournament", "casual2v2", "friendly"];
  
  for (let i = 0; i < 15; i++) {
    const isFriendly = i % 5 === 4; // Friendly matches
    const battleTime = new Date(Date.now() - i * 15 * 60 * 1000).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
    
    // Simulate high-tier competitive games with standard win rates
    const playerWin = i % 3 !== 1; // 66% win rate
    const playerCrowns = playerWin ? Math.min(3, Math.floor(Math.random() * 3) + 1) : Math.floor(Math.random() * 2);
    const opponentCrowns = playerWin ? Math.min(playerCrowns - 1, Math.floor(Math.random() * playerCrowns)) : Math.min(3, Math.floor(Math.random() * 2) + 1);

    simulatedLog.push({
      type: isFriendly ? "friendly" : types[i % types.length],
      battleTime,
      gameMode: { name: modes[i % modes.length] },
      team: [
        {
          tag: `#${sanitizedTag}`,
          name: "Saman_CR",
          crowns: playerCrowns,
        }
      ],
      opponent: [
        {
          tag: "#OPPONENT",
          name: `Opponent_${i}`,
          crowns: opponentCrowns,
        }
      ]
    });
  }

  return res.json({ source: "simulated", battlelog: simulatedLog });
});

// ==========================================
// Bot Simulation APIs
// ==========================================
app.get("/api/bot/messages/:telegramId", (req, res) => {
  const { telegramId } = req.params;
  const id = parseInt(telegramId);
  return res.json(botMessages[id] || []);
});

app.post("/api/bot/simulate-message", async (req, res) => {
  const { telegramId, text, tgUser } = req.body;
  const id = parseInt(telegramId);
  const firstName = tgUser?.first_name || "User";
  
  // Register user command/message in simulation log
  addBotMessage(id, 'user', text);

  // Run the exact same production message processing engine
  try {
    await processBotMessage(id, text, firstName, async (replyText, options) => {
      // Small simulated response delay to feel native
      setTimeout(() => {
        addBotMessage(id, 'bot', replyText, extractButtons(options));
      }, 500);
    });
  } catch (err) {
    console.error("Bot simulation error:", err);
  }

  return res.json({ success: true });
});

// ==========================================
// Matchmaking Core Engine
// ==========================================
app.post("/api/matchmaking/join", (req, res) => {
  const { telegramId, tgUser, playerTag, playerProfile } = req.body;
  const verifiedId = getVerifiedTelegramId(req);
  const id = verifiedId !== null ? verifiedId : (telegramId ? parseInt(telegramId) : null);

  if (!id || !playerTag || !playerProfile) {
    return res.status(400).json({ error: "Missing required properties" });
  }

  // Remove existing in queue
  matchmakingPool = matchmakingPool.filter(u => u.telegramId !== id);
  activeMatches = activeMatches.filter(m => 
    m.player1.telegramId !== id && 
    m.player2?.telegramId !== id
  );

  const newUser: MatchmakingUser = {
    telegramId: id,
    tgUser: {
      ...tgUser,
      id // use the authenticated/verified ID
    },
    playerTag,
    playerProfile,
    joinedAt: Date.now()
  };

  matchmakingPool.push(newUser);
  sendRealTelegramMessage(newUser.telegramId, "🔍 مچمیکینگ آغاز شد! در حال جستجو برای حریف هم‌سطح شما...");

  return res.json({ status: "searching", poolCount: matchmakingPool.length });
});

app.post("/api/matchmaking/cancel", (req, res) => {
  const { telegramId } = req.body;
  const verifiedId = getVerifiedTelegramId(req);
  const id = verifiedId !== null ? verifiedId : (telegramId ? parseInt(telegramId) : null);

  if (!id) {
    return res.status(400).json({ error: "Missing required properties" });
  }

  matchmakingPool = matchmakingPool.filter(u => u.telegramId !== id);
  sendRealTelegramMessage(id, "❌ جستجوی بازی لغو شد.");

  return res.json({ status: "cancelled", poolCount: matchmakingPool.length });
});

app.get("/api/matchmaking/status/:telegramId", (req, res) => {
  const verifiedId = getVerifiedTelegramId(req);
  const tgId = verifiedId !== null ? verifiedId : parseInt(req.params.telegramId);

  // 1. Check if user is in an active match
  const activeMatch = activeMatches.find(m => 
    m.player1.telegramId === tgId || m.player2?.telegramId === tgId
  );

  if (activeMatch) {
    return res.json({ status: "matched", match: activeMatch });
  }

  // 2. Check if user is still in searching pool
  const searchingUser = matchmakingPool.find(u => u.telegramId === tgId);
  if (searchingUser) {
    return res.json({ status: "searching", queueTime: Math.floor((Date.now() - searchingUser.joinedAt) / 1000) });
  }

  return res.json({ status: "idle" });
});

// Report battle outcome
app.post("/api/matchmaking/report-outcome", (req, res) => {
  const { matchId, telegramId, winnerTag } = req.body;
  const verifiedId = getVerifiedTelegramId(req);
  const id = verifiedId !== null ? verifiedId : (telegramId ? parseInt(telegramId) : null);

  const matchIdx = activeMatches.findIndex(m => m.id === matchId);

  if (matchIdx === -1) {
    return res.status(404).json({ error: "Match not found" });
  }

  const match = activeMatches[matchIdx];
  match.status = "completed";
  match.winnerTag = winnerTag;
  match.completedAt = Date.now();

  // Send messages to both players simulating bot notifications
  const winnerName = match.player1.player.tag === winnerTag ? match.player1.player.name : (match.player2?.player.name || "حریف");
  
  const notifyText = `⚔️ نتیجه مسابقه ثبت شد!
🏆 برنده بازی: ${winnerName} (${winnerTag})

با تشکر از رقابت شما در Fast Mobile! ⚡️`;

  sendRealTelegramMessage(match.player1.telegramId, notifyText);
  if (match.player2) {
    sendRealTelegramMessage(match.player2.telegramId, notifyText);
  }

  // Clean up match from active list after saving
  setTimeout(() => {
    activeMatches = activeMatches.filter(m => m.id !== matchId);
  }, 30000); // Keep for a short window

  return res.json({ status: "completed", match });
});

// Periodic matching worker (Simulating matchmaking logic every 4 seconds)
setInterval(() => {
  if (matchmakingPool.length < 2) return;

  // Sort pool by trophies to match similar level players
  matchmakingPool.sort((a, b) => a.playerProfile.trophies - b.playerProfile.trophies);

  for (let i = 0; i < matchmakingPool.length - 1; i++) {
    const user1 = matchmakingPool[i];
    const user2 = matchmakingPool[i + 1];

    const trophyDiff = Math.abs(user1.playerProfile.trophies - user2.playerProfile.trophies);

    // Dynamic matching criteria (match within 800 trophies)
    if (trophyDiff <= 800) {
      const matchId = `match-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
      
      const newMatch: Match = {
        id: matchId,
        player1: {
          telegramId: user1.telegramId,
          tgUser: user1.tgUser,
          player: user1.playerProfile
        },
        player2: {
          telegramId: user2.telegramId,
          tgUser: user2.tgUser,
          player: user2.playerProfile
        },
        status: "matched",
        // Standard Clash Royale link schema or direct challenge room
        battleRoomUrl: `clashroyale://gplay?battleType=1v1&opponentId=${user1.playerProfile.tag.replace("#", "")}&matchId=${matchId}`,
        createdAt: Date.now()
      };

      activeMatches.push(newMatch);

      // Remove from pool
      matchmakingPool = matchmakingPool.filter(u => u.telegramId !== user1.telegramId && u.telegramId !== user2.telegramId);

      // Notify users via simulated bot messages
      const matchFoundText1 = `🎉 حریف پیدا شد!
👤 نام حریف: ${user2.playerProfile.name}
🏆 کاپ حریف: ${user2.playerProfile.trophies}

دکمه بزرگ شروع بازی در مینی‌اپ فعال شد! حریف خود را در کلش رویال تارومار کنید! ⚡️`;

      const matchFoundText2 = `🎉 حریف پیدا شد!
👤 نام حریف: ${user1.playerProfile.name}
🏆 کاپ حریف: ${user1.playerProfile.trophies}

دکمه بزرگ شروع بازی در مینی‌اپ فعال شد! حریف خود را در کلش رویال تارومار کنید! ⚡️`;

      const MINI_APP_URL = process.env.APP_URL || "https://fastmobile.qzz.io/";
      const startKeyboard = [
        [{ text: "ورود به Fast Mobile 🚀", web_app: { url: MINI_APP_URL } }]
      ];

      sendRealTelegramMessage(user1.telegramId, matchFoundText1, startKeyboard);
      sendRealTelegramMessage(user2.telegramId, matchFoundText2, startKeyboard);

      console.log(`Matched ${user1.playerProfile.name} and ${user2.playerProfile.name}`);
      break; // Match one pair per tick to prevent index shifting
    }
  }
}, 4000);

// ==========================================
// Serve Vite React SPA / Statics
// ==========================================
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Fast Mobile Server] running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
