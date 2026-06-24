/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect } from "react";
import { useAppStore } from "./store";
import BottomNav from "./components/BottomNav";
import ProfileSetup from "./components/ProfileSetup";
import HomeDashboard from "./components/HomeDashboard";
import MatchmakingScreen from "./components/MatchmakingScreen";
import BottomSheetToast from "./components/BottomSheetToast";
import { Shield, Award, BarChart2, Star, CheckCircle } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { getTranslation } from "./lib/localization";

export default function App() {
  const { 
    clashPlayer, 
    matchStatus, 
    telegramUser, 
    startQueue, 
    loadBotMessages,
    initializeUser,
    language,
    setLanguage
  } = useAppStore();

  const t = getTranslation(language);
  const [activeTab, setActiveTab] = useState<"home" | "match" | "profile">("home");

  // Load bot simulator default state and restore user state on mount
  useEffect(() => {
    loadBotMessages();
    if (telegramUser) {
      initializeUser(telegramUser);
    }
  }, [telegramUser]);

  const handleStartMatchmaking = async () => {
    const ok = await startQueue();
    if (ok) {
      setActiveTab("match");
    }
  };

  const isRtl = language === 'fa' || language === 'ar';

  return (
    <div className="min-h-screen bg-[#070912] text-slate-100 flex items-center justify-center font-sans select-none overflow-hidden antialiased relative">
      
      {/* Immersive UI Watermark Background for Desktop */}
      <div className="absolute left-12 top-20 text-white/2 select-none pointer-events-none hidden lg:block">
        <h1 className="text-[180px] font-display leading-none -rotate-12 text-[#ffcc00]/10">CLASH</h1>
        <h1 className="text-[180px] font-display leading-none ml-24 -rotate-12 text-blue-500/10">STORE</h1>
      </div>

      {/* Simulated Device Frame for Desktop View, Fullscreen on Mobile */}
      <div className="w-full h-screen md:w-[380px] md:h-[760px] bg-gradient-to-b from-[#0c1020] via-[#0f142b] to-[#070912] md:rounded-[48px] md:border-[12px] md:border-[#1e2540] md:shadow-[0_0_80px_rgba(0,0,0,0.8)] flex flex-col relative overflow-hidden">
        
        {/* Device Notch & Status bar for Desktop */}
        <div className="h-8 w-full hidden md:flex items-center justify-between px-8 mt-2 text-white/40 shrink-0">
          <span className="text-[10px] font-bold tracking-tighter">9:41</span>
          <div className="w-20 h-4 bg-black rounded-full"></div>
          <div className="flex gap-1">
            <div className="w-3 h-2 bg-white/20 rounded-sm"></div>
            <div className="w-4 h-2 bg-white/55 rounded-sm"></div>
          </div>
        </div>

        {/* Top Navigation Bar - Supercell Store Theme */}
        <header className="bg-[#0c1020] px-4 py-3 border-b-2 border-[#232e54] flex items-center justify-between sticky top-0 z-30 shadow-md shrink-0">
          {/* Left: Online Status & Language Picker */}
          <div className="flex items-center gap-2">
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as "fa" | "en" | "ar")}
              className="bg-[#141a30] text-[#ffcc00] text-[10px] font-sans font-black border border-[#232e54] rounded-lg px-2 py-1 outline-none cursor-pointer hover:border-[#ffcc00] transition-colors"
            >
              <option value="fa">FA</option>
              <option value="en">EN</option>
              <option value="ar">AR</option>
            </select>
            <div className="flex items-center gap-1.5">
              <div className="w-1.5 h-1.5 rounded-full bg-green-500 shadow-[0_0_8px_#22c55e] animate-pulse" />
              <span className="text-[9px] font-sans font-black text-[#ffcc00]/80 uppercase">
                {language === 'fa' ? 'آنلاین' : (language === 'ar' ? 'نشط' : 'ONLINE')}
              </span>
            </div>
          </div>
          
          {/* Center Logo */}
          <div className="flex items-center gap-1.5">
            <div className="w-6.5 h-6.5 rounded-lg bg-gradient-to-br from-amber-400 to-yellow-500 border border-white/20 flex items-center justify-center shadow-md shrink-0">
              <span className="text-[10px] font-display text-slate-950">CR</span>
            </div>
            <h1 className="text-sm font-display tracking-wider text-[#ffcc00] uppercase drop-shadow-[0_1.5px_0_rgba(0,0,0,0.8)]">
              STORE
            </h1>
          </div>

          {/* Right Avatar */}
          {telegramUser ? (
            <div className="flex items-center shrink-0">
              <img 
                src={telegramUser.photo_url} 
                alt="Telegram Avatar" 
                className="w-7 h-7 rounded-full border-2 border-[#ffcc00] bg-slate-800 shadow-md"
              />
            </div>
          ) : (
            <div className="w-7 h-7 rounded-full border-2 border-[#ffcc00] bg-amber-500/10 flex items-center justify-center shrink-0">
              <span className="text-[9px] font-bold text-[#ffcc00]">CR</span>
            </div>
          )}
        </header>

        {/* Main Body */}
        <main className="flex-1 overflow-y-auto px-5 pt-4 pb-24 relative">
          <AnimatePresence mode="wait">
            {!clashPlayer ? (
              <motion.div
                key="setup"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                className="w-full"
              >
                <ProfileSetup />
              </motion.div>
            ) : (
              <motion.div
                key="app-content"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="w-full"
              >
                {activeTab === "home" && (
                  <HomeDashboard onStartMatchmaking={handleStartMatchmaking} />
                )}
                
                {activeTab === "match" && (
                  <MatchmakingScreen onBackToHome={() => setActiveTab("home")} />
                )}

                {activeTab === "profile" && (
                  <motion.div 
                    className={`space-y-5 pt-2 ${isRtl ? 'text-right' : 'text-left'}`}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                  >
                    {/* Detailed Player Statistics view */}
                    <div className="clash-wood-panel rounded-[2rem] p-5 shadow-2xl relative overflow-hidden space-y-4">
                      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.03)_0%,transparent_70%)] pointer-events-none" />
                      <div className={`flex items-center justify-between border-b-2 border-[#232e54] pb-3 relative z-10 ${isRtl ? 'flex-row' : 'flex-row-reverse'}`}>
                        <span className="text-[10px] font-black text-[#ffcc00] font-mono bg-black/40 px-2 py-0.5 rounded-full border border-[#232e54]">
                          {clashPlayer.tag}
                        </span>
                        <h3 className="font-display text-sm text-[#ffcc00] drop-shadow-[0_1.5px_0_rgba(0,0,0,0.9)] uppercase italic">
                          {t.playerProfile}
                        </h3>
                      </div>

                      <div className="grid grid-cols-2 gap-3 relative z-10">
                        <div className={`bg-black/35 border border-[#232e54] p-3 rounded-2xl flex items-center justify-between shadow-inner ${isRtl ? 'flex-row' : 'flex-row-reverse'}`}>
                          <div className={isRtl ? 'text-right' : 'text-left'}>
                            <p className="text-[10px] text-slate-400 font-sans font-black mb-1">{t.wins}</p>
                            <span className="font-mono text-base font-black text-[#33cc33] drop-shadow-[0_1px_0_rgba(0,0,0,0.9)]">{clashPlayer.wins}</span>
                          </div>
                          <Award className="w-5 h-5 text-[#33cc33]" />
                        </div>
                        
                        <div className={`bg-black/35 border border-[#232e54] p-3 rounded-2xl flex items-center justify-between shadow-inner ${isRtl ? 'flex-row' : 'flex-row-reverse'}`}>
                          <div className={isRtl ? 'text-right' : 'text-left'}>
                            <p className="text-[10px] text-slate-400 font-sans font-black mb-1">{t.losses}</p>
                            <span className="font-mono text-base font-black text-red-400 drop-shadow-[0_1px_0_rgba(0,0,0,0.9)]">{clashPlayer.losses}</span>
                          </div>
                          <BarChart2 className="w-5 h-5 text-red-400" />
                        </div>
                      </div>

                      {clashPlayer.clan && (
                        <div className="bg-black/20 border border-[#232e54] p-4 rounded-2xl space-y-2 relative z-10 shadow-inner">
                          <div className={`flex justify-between items-center ${isRtl ? 'flex-row' : 'flex-row-reverse'}`}>
                            <span className="font-mono text-xs font-black text-[#ffcc00]">{clashPlayer.clan.tag}</span>
                            <span className="text-[10px] text-slate-400 font-black">{t.clan}</span>
                          </div>
                          <div className={`flex items-center justify-between ${isRtl ? 'flex-row' : 'flex-row-reverse'}`}>
                            <span className="text-xs font-sans text-[#33cc33] font-black">{clashPlayer.role}</span>
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-sans font-black text-white">{clashPlayer.clan.name}</span>
                              <Shield className="w-4 h-4 text-[#ffcc00]" />
                            </div>
                          </div>
                        </div>
                      )}
                      
                      <div className="bg-black/20 border border-[#232e54] p-4 rounded-2xl space-y-2 relative z-10 shadow-inner">
                        <div className={`flex justify-between items-center ${isRtl ? 'flex-row' : 'flex-row-reverse'}`}>
                          <span className="text-[10px] text-slate-400 font-black">
                            {language === 'fa' ? 'وضعیت مچمیکینگ' : (language === 'ar' ? 'حالة المطابقة' : 'Matchmaking Status')}
                          </span>
                          <span className="text-[10px] text-slate-400 font-black">
                            {language === 'fa' ? 'امنیت رقابت‌ها' : (language === 'ar' ? 'الأمان' : 'Security')}
                          </span>
                        </div>
                        <div className={`flex items-center justify-between ${isRtl ? 'flex-row' : 'flex-row-reverse'}`}>
                          <div className="flex items-center gap-1 text-[#33cc33] text-xs font-sans font-black">
                            <span>{language === 'fa' ? 'فعال (Verified)' : (language === 'ar' ? 'نشط ومؤكد' : 'Verified')}</span>
                            <CheckCircle className="w-3.5 h-3.5" />
                          </div>
                          <p className="text-[10px] text-slate-400 font-sans font-bold">
                            {language === 'fa' ? 'انتقال مستقیم Clash Royale P2P' : (language === 'ar' ? 'نقل مباشر كلاش رويال' : 'Direct Clash Royale P2P')}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Level status information */}
                    <div className="bg-[#141a30] border-2 border-[#232e54] p-4 rounded-2xl flex items-start gap-3 shadow-md">
                      <Star className="w-5 h-5 text-yellow-400 shrink-0 mt-0.5 fill-yellow-400/20" />
                      <div className="space-y-1">
                        <p className="text-xs font-black text-[#ffcc00] uppercase">
                          {language === 'fa' ? 'سامانه بدون ادمین (P2P Automated):' : (language === 'ar' ? 'نظام تلقائي بالكامل (P2P):' : 'Automated P2P System:')}
                        </p>
                        <p className="text-[10px] text-slate-400 leading-relaxed font-sans font-bold">
                          {language === 'fa'
                            ? "Fast Mobile یک سیستم کاملاً خودگردان است. نتایج بازی‌ها پس از انجام چالش دوستانه، مستقیماً از طریق لاگ مسابقات در Clash Royale API خوانده شده و جوایز یا کاپ‌ها در جدول امتیازات به روز می‌شوند."
                            : (language === 'ar'
                              ? "Fast Mobile هو نظام ذاتي التشغيل بالكامل. يتم قراءة نتائج المباريات من واجهة كلاش رويال الرسمية وتحديث النقاط وترتيب اللاعبين تلقائياً."
                              : "Fast Mobile is fully autonomous. Battle outcomes are securely fetched directly from official Clash Royale match logs to automatically update ranks and distribute cups.")}
                        </p>
                      </div>
                    </div>
                  </motion.div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        {/* Bottom Nav Menu */}
        {clashPlayer && (
          <BottomNav 
            activeTab={activeTab} 
            setActiveTab={setActiveTab} 
            matchStatus={matchStatus}
          />
        )}

        {/* Home Indicator bar for physical looks */}
        <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 w-32 h-1 bg-white/20 rounded-full hidden md:block"></div>

        {/* Bottom Sheet Toast alerts system */}
        <BottomSheetToast />
      </div>
    </div>
  );
}
