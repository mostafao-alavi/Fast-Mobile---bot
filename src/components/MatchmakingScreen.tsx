/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from "react";
import { useAppStore } from "../store";
import { Swords, Trophy, Clock, Shield, Play, HelpCircle, RefreshCw, AlertCircle, CheckCircle2 } from "lucide-react";
import { motion } from "motion/react";
import { getTranslation } from "../lib/localization";

interface MatchmakingScreenProps {
  onBackToHome: () => void;
}

export default function MatchmakingScreen({ onBackToHome }: MatchmakingScreenProps) {
  const { 
    matchStatus, 
    queueTime, 
    activeMatch, 
    cancelQueue, 
    pollStatus, 
    reportOutcome, 
    clashPlayer,
    language
  } = useAppStore();

  const t = getTranslation(language);

  // Poll matchmaking status from server every second if in search or active match
  useEffect(() => {
    if (matchStatus === "idle") return;

    const timer = setInterval(() => {
      pollStatus();
    }, 1500);

    return () => clearInterval(timer);
  }, [matchStatus]);

  const handleCancel = async () => {
    const success = await cancelQueue();
    if (success) {
      onBackToHome();
    }
  };

  const handleLaunchGame = () => {
    if (!activeMatch) return;
    
    // Attempt deep linking
    const link = activeMatch.battleRoomUrl || `clashroyale://gplay?battleType=1v1`;
    window.location.href = link;
    
    // Fallback info if running inside isolated sandbox iframe
    console.log("Deep link triggered:", link);
  };

  // Convert seconds to MM:SS format
  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60).toString().padStart(2, "0");
    const s = (secs % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  const isRtl = language === 'fa' || language === 'ar';

  if (matchStatus === "idle") {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
        <Swords className="w-16 h-16 text-slate-500/40 mb-4 animate-pulse" />
        <p className="text-slate-400 text-sm font-sans font-bold">
          {language === 'fa' ? "هیچ رقابت فعالی یافت نشد." : (language === 'ar' ? "لم يتم العثور على أي معارك نشطة." : "No active match found.")}
        </p>
        <button 
          onClick={onBackToHome}
          className="mt-4 px-6 py-3 bg-black/40 hover:bg-black/60 text-[#ffcc00] border-2 border-[#232e54] rounded-xl text-xs font-sans font-black cursor-pointer shadow-md"
        >
          {language === 'fa' ? "بازگشت به خانه" : (language === 'ar' ? "العودة للرئيسية" : "Back to Home")}
        </button>
      </div>
    );
  }

  return (
    <div className={`w-full mx-auto space-y-6 pb-10 ${isRtl ? 'text-right' : 'text-left'}`}>
      
      {/* 1. SEARCHING STATE */}
      {matchStatus === "searching" && (
        <div className="flex flex-col items-center py-8 space-y-8">
          
          {/* Animated portal */}
          <div className="relative flex items-center justify-center">
            {/* Pulsing light rings */}
            <motion.div 
              className="absolute w-44 h-44 rounded-full bg-blue-500/10 border-2 border-blue-500/30"
              animate={{ scale: [1, 1.15, 1], opacity: [0.6, 1, 0.6] }}
              transition={{ repeat: Infinity, duration: 3, ease: "easeInOut" }}
            />
            <motion.div 
              className="absolute w-36 h-36 rounded-full bg-indigo-500/5 border-2 border-indigo-500/20"
              animate={{ scale: [1.1, 0.95, 1.1], opacity: [0.4, 0.8, 0.4] }}
              transition={{ repeat: Infinity, duration: 2.5, ease: "easeInOut" }}
            />

            {/* Rotating Arena Crest with Clash Wood Panel background */}
            <motion.div 
              className="w-28 h-28 bg-[#0e1224] border-4 border-dashed border-[#232e54] rounded-full flex items-center justify-center relative z-10 shadow-2xl"
              animate={{ rotate: 360 }}
              transition={{ repeat: Infinity, duration: 16, ease: "linear" }}
            >
              <div className="w-20 h-20 bg-[#141a30] rounded-full flex items-center justify-center border-2 border-[#232e54] shadow-inner">
                <Swords className="w-10 h-10 text-[#ffcc00] filter drop-shadow-[0_2px_0_rgba(0,0,0,0.5)]" />
              </div>
            </motion.div>
          </div>

          <div className="text-center space-y-2 relative z-10">
            <h2 className="text-base font-display text-[#ffcc00] flex items-center justify-center gap-2 drop-shadow-[0_2.5px_0_rgba(0,0,0,0.9)] uppercase italic">
              <RefreshCw className="w-4.5 h-4.5 text-[#ffcc00] animate-spin" />
              <span>{t.searchingOpponent}</span>
            </h2>
            <p className="text-[11px] text-slate-400 font-sans max-w-xs leading-relaxed font-semibold">
              {language === 'fa' 
                ? `سیستم در حال جستجوی حریف هم‌سطح با حدود کاپ شما است.` 
                : (language === 'ar' ? "جاري البحث عن خصم مناسب ومطابق لمستوى الكؤوس الخاص بك." : "System is scanning for a balanced opponent matching your trophies.")}
            </p>
          </div>

          {/* stopwatch */}
          <div className="bg-black/40 px-5 py-3 rounded-2xl flex items-center gap-3 border-2 border-[#232e54] shadow-inner">
            <Clock className="w-5 h-5 text-[#ffcc00]" />
            <div className={isRtl ? 'text-right' : 'text-left'}>
              <p className="text-[10px] text-slate-400 font-black">{t.timeElapsed}</p>
              <span className="font-mono text-sm font-black text-[#ffcc00] tracking-widest drop-shadow-[0_1px_0_rgba(0,0,0,0.8)]">
                {formatTime(queueTime)}
              </span>
            </div>
          </div>

          <button 
            onClick={handleCancel}
            className="px-8 py-3 bg-red-950/40 hover:bg-red-900/40 text-red-300 border-2 border-red-800/40 rounded-2xl text-xs font-black transition-all cursor-pointer shadow-md"
          >
            {t.cancelSearch}
          </button>
        </div>
      )}

      {/* 2. MATCHED STATE */}
      {matchStatus === "matched" && activeMatch && (
        <div className="space-y-6">
          <div className="text-center space-y-1">
            <span className="inline-block bg-[#33cc33]/20 text-[#33cc33] text-[10px] font-black px-3.5 py-1 rounded-full border border-[#33cc33]/40 shadow-sm uppercase animate-pulse">
              {t.matchFoundTitle}
            </span>
            <h2 className="text-lg font-display text-white pt-1 drop-shadow-[0_2px_0_rgba(0,0,0,0.9)] uppercase italic">{t.getReady}</h2>
          </div>

          {/* Versus duel presentation */}
          <div className="grid grid-cols-2 gap-4 relative">
            {/* Center VS Tag */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-11 h-11 clash-gold-gradient border-2 border-white rounded-full flex items-center justify-center z-20 shadow-[0_4px_12px_rgba(0,0,0,0.5)] font-black text-slate-950 italic text-sm">
              VS
            </div>

            {/* Player 1 Card (User) */}
            <div className="clash-wood-panel p-4 rounded-[1.5rem] text-center relative overflow-hidden flex flex-col justify-between h-52 shadow-xl">
              <div className="space-y-2 relative z-10">
                <span className="text-[9px] bg-blue-500/20 text-blue-300 px-2.5 py-0.5 rounded-full font-sans font-black border border-blue-500/30">
                  {language === 'fa' ? 'شما' : (language === 'ar' ? 'أنت' : 'You')}
                </span>
                <p className="font-display text-sm text-white truncate mt-2 drop-shadow-[0_1.5px_0_rgba(0,0,0,0.9)]">{activeMatch.player1.player.name}</p>
                {activeMatch.player1.player.clan && (
                  <p className="text-[9px] text-[#ffcc00] truncate flex items-center justify-center gap-1 font-bold">
                    <span>{activeMatch.player1.player.clan.name}</span>
                    <Shield className="w-3 h-3 text-[#ffcc00]" />
                  </p>
                )}
              </div>
              
              <div className="flex flex-col items-center mt-3 bg-black/45 border border-[#232e54] p-2 rounded-xl relative z-10 shadow-inner">
                <Trophy className="w-5 h-5 text-yellow-400 mb-1" />
                <span className="font-mono text-sm font-black text-[#ffcc00]">{activeMatch.player1.player.trophies}</span>
              </div>
            </div>

            {/* Player 2 Card (Opponent) */}
            <div className="clash-wood-panel p-4 rounded-[1.5rem] text-center relative overflow-hidden flex flex-col justify-between h-52 shadow-xl">
              <div className="space-y-2 relative z-10">
                <span className="text-[9px] bg-red-500/20 text-red-300 px-2.5 py-0.5 rounded-full font-sans font-black border border-red-500/30">
                  {language === 'fa' ? 'رقیب' : (language === 'ar' ? 'الخصم' : 'Opponent')}
                </span>
                <p className="font-display text-sm text-white truncate mt-2 drop-shadow-[0_1.5px_0_rgba(0,0,0,0.9)]">
                  {activeMatch.player2?.player.name || "..."}
                </p>
                {activeMatch.player2?.player.clan && (
                  <p className="text-[9px] text-red-300 truncate flex items-center justify-center gap-1 font-bold">
                    <span>{activeMatch.player2.player.clan.name}</span>
                    <Shield className="w-3 h-3 text-red-400" />
                  </p>
                )}
              </div>

              <div className="flex flex-col items-center mt-3 bg-black/45 border border-[#232e54] p-2 rounded-xl relative z-10 shadow-inner">
                <Trophy className="w-5 h-5 text-yellow-500 mb-1" />
                <span className="font-mono text-sm font-black text-[#ffcc00]">
                  {activeMatch.player2?.player.trophies || 0}
                </span>
              </div>
            </div>
          </div>

          {/* Giant START GAME Button */}
          <button
            onClick={handleLaunchGame}
            className="w-full py-4 clash-btn-yellow rounded-2xl flex items-center justify-center gap-2.5 shadow-[0_10px_25px_rgba(245,176,65,0.4)] cursor-pointer"
          >
            <Play className="w-5 h-5 fill-amber-950 text-amber-950" />
            <span className="font-display text-sm text-amber-950 uppercase italic tracking-wide">{t.btnEnterBattle}</span>
          </button>

          {/* Deep link details help info */}
          <div className="bg-black/30 border-2 border-[#232e54] p-4 rounded-2xl flex gap-3 shadow-inner">
            <AlertCircle className="w-5 h-5 text-[#00d2ff] shrink-0 mt-0.5" />
            <div className={`space-y-1 ${isRtl ? 'text-right' : 'text-left'}`}>
              <p className="text-xs font-display text-[#ffcc00] uppercase">{language === 'fa' ? 'راهنمای شروع مبارزه:' : (language === 'ar' ? 'طريقة بدء المبارزة:' : 'How to Duel:')}</p>
              <p className="text-[10px] text-slate-400 leading-relaxed font-semibold font-sans">
                {language === 'fa'
                  ? "با کلیک روی دکمه طلایی بالا، اپلیکیشن کلش رویال مستقیماً باز شده و صفحه دعوت مبارزه ظاهر می‌شود. پس از اتمام مسابقه، نتیجه ثبت می‌شود؛ یا می‌توانید از دکمه‌های زیر برای گزارش دستی استفاده کنید."
                  : (language === 'ar'
                    ? "عند الضغط على الزر الذهبي، سيتم فتح تطبيق كلاش رويال مباشرة لتحدي الخصم. بعد انتهاء المعركة، يمكنك تسجيل النتيجة يدوياً بالأسفل."
                    : "Clicking the gold button launches Clash Royale directly with a friendly duel request. After the duel is finished, you can report the outcome below.")}
              </p>
            </div>
          </div>

          {/* Self-Reporting Outcome Panel */}
          <div className="border-t-2 border-[#232e54] pt-5 space-y-3">
            <h3 className={`text-xs font-display text-[#ffcc00] pr-1 flex items-center gap-1 drop-shadow-[0_1px_0_rgba(0,0,0,0.8)] ${isRtl ? 'justify-end' : 'justify-start'}`}>
              <span>{language === 'fa' ? 'گزارش سریع نتیجه نبرد' : (language === 'ar' ? 'سجل النتيجة السريعة' : 'Report Battle Outcome')}</span>
              <HelpCircle className="w-4 h-4 text-[#ffcc00]" />
            </h3>

            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => reportOutcome(activeMatch.player1.player.tag)}
                className="py-3.5 clash-btn-blue rounded-xl text-xs flex items-center justify-center gap-1 shadow-md"
              >
                {t.iWon}
              </button>
              <button
                onClick={() => reportOutcome(activeMatch.player2?.player.tag || "")}
                className="py-3.5 bg-gradient-to-b from-red-500 to-red-700 border-2 border-[#4a0000] border-bottom-4 border-red-900 text-white rounded-xl text-xs font-black transition-all cursor-pointer shadow-md active:translate-y-1"
              >
                {t.iLost}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. COMPLETED STATE */}
      {matchStatus === "completed" && activeMatch && (
        <div className="space-y-6 text-center py-4">
          <div className="flex flex-col items-center space-y-3">
            <div className="w-16 h-16 bg-[#33cc33]/20 border-2 border-[#33cc33]/40 rounded-2xl flex items-center justify-center text-[#33cc33] mb-2 shadow-inner">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <h2 className="text-lg font-display text-white drop-shadow-[0_2px_0_rgba(0,0,0,0.9)] uppercase italic">
              {language === 'fa' ? 'نبرد پایان یافت!' : (language === 'ar' ? 'انتهت المعركة!' : 'Battle Finished!')}
            </h2>
            <p className="text-xs text-slate-400 font-sans max-w-xs leading-relaxed font-semibold">
              {language === 'fa'
                ? "نتیجه بازی با موفقیت ثبت شد و آمار پروفایل شما به روز رسانی گردید."
                : (language === 'ar' ? "تم تسجيل نتيجة المعركة بنجاح وتحديث آمار ملفك الشخصي." : "Battle outcome was recorded successfully and your stats have been updated.")}
            </p>
          </div>

          {/* Winner details block */}
          <div className="clash-wood-panel rounded-2xl p-4 text-right shadow-xl">
            <div className="flex justify-between items-center pb-3 border-b-2 border-[#232e54] mb-3">
              <span className="font-mono text-xs font-black text-[#33cc33]">
                {language === 'fa' ? 'ثبت نهایی' : (language === 'ar' ? 'مؤكدة' : 'Confirmed')}
              </span>
              <span className="text-xs font-display text-[#ffcc00] drop-shadow-[0_1px_0_rgba(0,0,0,0.8)]">
                {language === 'fa' ? 'برنده نبرد' : (language === 'ar' ? 'الفائز بالمعركة' : 'Battle Winner')}
              </span>
            </div>
            
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1 text-[#ffcc00] font-mono text-xs font-black drop-shadow-[0_1px_0_rgba(0,0,0,0.8)]">
                <span>+30 {t.trophies}</span>
                <Trophy className="w-3.5 h-3.5 text-yellow-400" />
              </div>
              <p className="text-sm font-display text-white drop-shadow-[0_1.5px_0_rgba(0,0,0,0.9)]">
                {activeMatch.winnerTag === activeMatch.player1.player.tag 
                  ? activeMatch.player1.player.name 
                  : (activeMatch.player2?.player.name || "Opponent")
                }
              </p>
            </div>
          </div>

          <button 
            onClick={onBackToHome}
            className="w-full py-4 bg-black/40 hover:bg-black/60 text-[#ffcc00] border-2 border-[#232e54] rounded-2xl text-xs font-black transition-all cursor-pointer shadow-md"
          >
            {t.playAgain}
          </button>
        </div>
      )}

    </div>
  );
}
