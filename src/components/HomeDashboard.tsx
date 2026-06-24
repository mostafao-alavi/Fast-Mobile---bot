/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useAppStore } from "../store";
import { 
  Swords, Users, Trophy, Shield, LogOut, Layers, MessageSquare, Award, 
  Flame, Timer, CheckCircle2, XCircle, RotateCcw, Sparkles, RefreshCw, AlertCircle 
} from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { getTranslation } from "../lib/localization";

interface HomeDashboardProps {
  onStartMatchmaking: () => void;
}

export default function HomeDashboard({ onStartMatchmaking }: HomeDashboardProps) {
  const { clashPlayer, setClashPlayer, language } = useAppStore();
  const t = getTranslation(language);
  const [onlineCount, setOnlineCount] = useState(24);
  const [activeBattles, setActiveBattles] = useState(3);

  // ==========================================
  // Battle Streak Challenge State & Logic
  // ==========================================
  const [selectedDifficulty, setSelectedDifficulty] = useState<'hard' | 'very_hard' | 'extreme'>('hard');
  const [challengeState, setChallengeState] = useState<{
    active: boolean;
    difficulty: 'hard' | 'very_hard' | 'extreme' | null;
    startTime: number | null;
    streak: number;
    target: number;
    status: 'active' | 'completed' | 'failed' | 'idle';
    simulatedMatches: Array<{ type: string; won: boolean; time: number }>;
  }>(() => {
    if (!clashPlayer) return {
      active: false,
      difficulty: null,
      startTime: null,
      streak: 0,
      target: 5,
      status: 'idle',
      simulatedMatches: [],
    };

    const saved = localStorage.getItem(`cr_challenge_${clashPlayer.tag}`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        // If challenge was active but 1 hour (3600000ms) has passed, mark as failed
        if (parsed.active && parsed.startTime && Date.now() - parsed.startTime > 3600000 && parsed.status === 'active') {
          parsed.status = 'failed';
          parsed.active = false;
        }
        return parsed;
      } catch (e) {
        // ignore and fallback
      }
    }
    return {
      active: false,
      difficulty: null,
      startTime: null,
      streak: 0,
      target: 5,
      status: 'idle',
      simulatedMatches: [],
    };
  });

  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [checking, setChecking] = useState(false);
  const [checkMessage, setCheckMessage] = useState("");

  // Persist challenge state
  useEffect(() => {
    if (clashPlayer) {
      localStorage.setItem(`cr_challenge_${clashPlayer.tag}`, JSON.stringify(challengeState));
    }
  }, [challengeState, clashPlayer?.tag]);

  // Handle active challenge countdown timer
  useEffect(() => {
    if (!challengeState.active || !challengeState.startTime || challengeState.status !== 'active') {
      setTimeLeft(0);
      return;
    }

    const updateTime = () => {
      const elapsed = Date.now() - (challengeState.startTime || 0);
      const remaining = Math.max(0, 3600000 - elapsed);
      setTimeLeft(remaining);

      if (remaining <= 0) {
        setChallengeState(prev => ({
          ...prev,
          active: false,
          status: 'failed'
        }));
      }
    };

    updateTime();
    const timer = setInterval(updateTime, 1000);
    return () => clearInterval(timer);
  }, [challengeState.active, challengeState.startTime, challengeState.status]);

  const formatTime = (ms: number) => {
    const totalSeconds = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  const getTargetWins = (diff: 'hard' | 'very_hard' | 'extreme') => {
    if (diff === 'hard') return 5;
    if (diff === 'very_hard') return 8;
    return 11;
  };

  const startChallenge = () => {
    const target = getTargetWins(selectedDifficulty);
    setChallengeState({
      active: true,
      difficulty: selectedDifficulty,
      startTime: Date.now(),
      streak: 0,
      target,
      status: 'active',
      simulatedMatches: [],
    });
    setCheckMessage(
      language === 'fa' 
        ? "چالش آغاز شد! بتل‌های رقابتی جدید شما ردیابی خواهند شد." 
        : (language === 'ar' ? "بدأ التحدي! سيتم تتبع معاركك التنافسية الجديدة." : "Challenge started! Your new competitive battles will be tracked.")
    );
  };

  const cancelChallenge = () => {
    const confirmMsg = language === 'fa'
      ? "آیا از انصراف و ریست کردن چالش مطمئن هستید؟"
      : (language === 'ar' ? "هل أنت متأكد من إلغاء وإعادة تعيين التحدي؟" : "Are you sure you want to cancel and reset the challenge?");
    
    if (confirm(confirmMsg)) {
      setChallengeState({
        active: false,
        difficulty: null,
        startTime: null,
        streak: 0,
        target: 5,
        status: 'idle',
        simulatedMatches: [],
      });
      setCheckMessage("");
    }
  };

  const resetChallenge = () => {
    setChallengeState({
      active: false,
      difficulty: null,
      startTime: null,
      streak: 0,
      target: 5,
      status: 'idle',
      simulatedMatches: [],
    });
    setCheckMessage("");
  };

  // Real API Battle-log verifier
  const verifyRealBattles = async () => {
    if (!clashPlayer || !challengeState.startTime || challengeState.status !== 'active') return;
    setChecking(true);
    setCheckMessage(
      language === 'fa' 
        ? "در حال فراخوانی لاگ نبردهای اخیر..." 
        : (language === 'ar' ? "جاري جلب سجل المعارك الأخيرة..." : "Fetching recent battle log...")
    );

    try {
      const sanitizedTag = clashPlayer.tag.replace("#", "").trim();
      const res = await fetch(`/api/clash/battlelog/${sanitizedTag}`);
      if (!res.ok) throw new Error();
      const data = await res.json();
      const battlelog = data.battlelog || [];

      const challengeStartTime = challengeState.startTime;

      // Filter and sort chronological (oldest to newest)
      const validRealMatches = battlelog
        .filter((battle: any) => {
          const timeStr = battle.battleTime; // ISO format
          let battleMs = Date.now();
          if (timeStr) {
            const year = parseInt(timeStr.substring(0, 4));
            const month = parseInt(timeStr.substring(4, 6)) - 1;
            const day = parseInt(timeStr.substring(6, 8));
            const hour = parseInt(timeStr.substring(9, 11));
            const min = parseInt(timeStr.substring(11, 13));
            const sec = parseInt(timeStr.substring(13, 15));
            battleMs = Date.UTC(year, month, day, hour, min, sec);
          }
          const isAfterStart = battleMs > challengeStartTime;
          const isNotFriendly = battle.type !== 'friendly' && battle.type !== 'clanMate';
          return isAfterStart && isNotFriendly;
        })
        .sort((a: any, b: any) => (a.battleTime || "").localeCompare(b.battleTime || ""));

      // Re-evaluate streak including any simulation matches for testing
      const combinedMatches = [
        ...validRealMatches.map((m: any) => {
          const teamCrowns = m.team?.[0]?.crowns || 0;
          const opponentCrowns = m.opponent?.[0]?.crowns || 0;
          return {
            won: teamCrowns > opponentCrowns,
            time: m.battleTime,
            isSim: false
          };
        }),
        ...(challengeState.simulatedMatches || []).map(sm => ({
          won: sm.won,
          time: String(sm.time),
          isSim: true
        }))
      ].sort((a, b) => a.time.localeCompare(b.time));

      if (combinedMatches.length === 0) {
        setCheckMessage(
          language === 'fa'
            ? "تاکنون هیچ نبرد واقعی جدیدی پس از شروع چالش ثبت نشده است."
            : (language === 'ar' ? "لم يتم تسجيل أي معارك حقيقية جديدة بعد بدء التحدي." : "No new real battles recorded since the challenge started.")
        );
        setChecking(false);
        return;
      }

      let currentStreak = 0;
      let hasLost = false;

      for (const match of combinedMatches) {
        if (match.won) {
          currentStreak += 1;
          if (currentStreak >= challengeState.target) {
            break;
          }
        } else {
          currentStreak = 0;
          hasLost = true;
          break;
        }
      }

      if (currentStreak >= challengeState.target) {
        setChallengeState(prev => ({
          ...prev,
          active: false,
          streak: currentStreak,
          status: 'completed'
        }));
        setCheckMessage(
          language === 'fa'
            ? "🎉 تبریک! طوفان پیروزی رقم خورد و چالش را با موفقیت فتح کردید."
            : (language === 'ar' ? "🎉 مبروك! لقد اكتملت سلسلة الانتصارات بنجاح." : "🎉 Congratulations! You successfully completed the win streak challenge.")
        );
      } else if (hasLost) {
        setChallengeState(prev => ({
          ...prev,
          active: false,
          streak: 0,
          status: 'failed'
        }));
        setCheckMessage(
          language === 'fa'
            ? "💔 متاسفانه متحمل باخت شدید و زنجیره بردهای شما قطع شد."
            : (language === 'ar' ? "💔 للأسف تعرضت للهزيمة وانقطعت سلسلة الانتصارات." : "💔 Unfortunately you lost a match and the win streak was broken.")
        );
      } else {
        setChallengeState(prev => ({
          ...prev,
          streak: currentStreak
        }));
        const faMsg = `وضعیت زنجیره: ${currentStreak} برد پیاپی تا این لحظه. نیاز به ${challengeState.target - currentStreak} برد دیگر دارید.`;
        const enMsg = `Streak progress: ${currentStreak} consecutive wins. Need ${challengeState.target - currentStreak} more wins.`;
        const arMsg = `حالة السلسلة: ${currentStreak} انتصارات متتالية. تحتاج إلى ${challengeState.target - currentStreak} انتصارات أخرى.`;
        setCheckMessage(language === 'fa' ? faMsg : (language === 'ar' ? arMsg : enMsg));
      }

    } catch (err) {
      console.error(err);
      setCheckMessage(
        language === 'fa'
          ? "خطا در ارتباط با سرور کلش رویال. لطفاً دوباره تلاش کنید."
          : (language === 'ar' ? "خطأ في الاتصال بخادم كلاش رويال. الرجاء المحاولة مجدداً." : "Error communicating with Clash Royale server. Please try again.")
      );
    } finally {
      setChecking(false);
    }
  };

  // Instant simulation tools to allow effortless testing without playing real battles
  const simulateTestMatch = (won: boolean) => {
    if (challengeState.status !== 'active') return;
    const newMatch = { type: 'PvP', won, time: Date.now() };
    
    setChallengeState(prev => {
      const nextSimulated = [...prev.simulatedMatches, newMatch];
      
      let currentStreak = 0;
      let hasLost = false;
      let status = prev.status;
      let active = prev.active;

      for (const match of nextSimulated) {
        if (match.won) {
          currentStreak += 1;
          if (currentStreak >= prev.target) {
            status = 'completed';
            active = false;
            break;
          }
        } else {
          currentStreak = 0;
          hasLost = true;
          status = 'failed';
          active = false;
          break;
        }
      }

      return {
        ...prev,
        simulatedMatches: nextSimulated,
        streak: currentStreak,
        status,
        active
      };
    });

    if (won) {
      setCheckMessage(
        language === 'fa'
          ? "🎉 یک برد تستی شبیه‌سازی شد! زنجیره شما افزایش یافت."
          : (language === 'ar' ? "🎉 تم محاكاة فوز تجريبي! زادت سلسلة انتصاراتك." : "🎉 A test win was simulated! Your streak increased.")
      );
    } else {
      setCheckMessage(
        language === 'fa'
          ? "💔 یک باخت تستی شبیه‌سازی شد! متاسفانه چالش شکست خورد."
          : (language === 'ar' ? "💔 تم محاكاة خسارة تجريبية! للأسف فشل التحدي." : "💔 A test loss was simulated! Unfortunately the challenge failed.")
      );
    }
  };

  // Simulate subtle updates in online count
  useEffect(() => {
    const interval = setInterval(() => {
      setOnlineCount((prev) => prev + (Math.random() > 0.5 ? 1 : -1));
    }, 6000);
    return () => clearInterval(interval);
  }, []);

  if (!clashPlayer) return null;

  const handleDisconnect = () => {
    setClashPlayer(null);
  };

  const difficultyDetails = {
    hard: { 
      label: language === 'fa' ? 'سخت' : (language === 'ar' ? 'صعب' : 'Hard'), 
      target: 5, 
      colorClass: 'text-amber-400 bg-amber-400/10 border-amber-400/20' 
    },
    very_hard: { 
      label: language === 'fa' ? 'خیلی سخت' : (language === 'ar' ? 'صعب جداً' : 'Very Hard'), 
      target: 8, 
      colorClass: 'text-orange-400 bg-orange-400/10 border-orange-400/20' 
    },
    extreme: { 
      label: language === 'fa' ? 'جهنمی' : (language === 'ar' ? 'خارق الصعوبة' : 'Extreme'), 
      target: 11, 
      colorClass: 'text-red-400 bg-red-400/10 border-red-400/20' 
    },
  };

  const isRtl = language === 'fa' || language === 'ar';

  return (
    <div className={`w-full mx-auto space-y-5 pb-10 ${isRtl ? 'text-right' : 'text-left'}`}>
      {/* Player Header Card */}
      <motion.div
        id="player-summary-card"
        className="clash-wood-panel rounded-[2rem] p-5 relative overflow-hidden"
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
      >
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.05)_0%,transparent_80%)] pointer-events-none" />
        
        <div className={`flex items-center justify-between relative z-10 ${isRtl ? 'flex-row' : 'flex-row-reverse'}`}>
          <button 
            onClick={handleDisconnect}
            className="p-2.5 bg-black/40 hover:bg-red-500/20 text-slate-300 hover:text-red-400 rounded-xl border border-[#232e54] transition-all cursor-pointer shadow-inner"
            title={t.btnUnlink}
          >
            <LogOut className="w-4 h-4" />
          </button>
          
          <div className={`flex items-center gap-3 ${isRtl ? 'flex-row' : 'flex-row-reverse'}`}>
            <div className={isRtl ? 'text-right' : 'text-left'}>
              <h2 className={`text-base font-display text-white flex items-center gap-1.5 drop-shadow-[0_2px_0_rgba(0,0,0,0.9)] ${isRtl ? 'justify-end' : 'justify-start'}`}>
                {!isRtl && clashPlayer.name}
                <span className="text-[9px] font-mono bg-black/40 text-[#ffcc00] px-2 py-0.5 rounded-full border border-[#232e54]">
                  {clashPlayer.tag}
                </span>
                {isRtl && clashPlayer.name}
              </h2>
              {clashPlayer.clan && (
                <p className={`text-xs text-[#ffcc00] font-sans mt-1 flex items-center gap-1 drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)] font-bold ${isRtl ? 'justify-end' : 'justify-start'}`}>
                  {isRtl ? (
                    <>
                      <span>{clashPlayer.clan.name}</span>
                      <Shield className="w-3.5 h-3.5 text-[#ffcc00]" />
                    </>
                  ) : (
                    <>
                      <Shield className="w-3.5 h-3.5 text-[#ffcc00]" />
                      <span>{clashPlayer.clan.name}</span>
                    </>
                  )}
                </p>
              )}
            </div>
            
            <div className="w-12 h-12 bg-black/40 rounded-xl flex items-center justify-center border-2 border-[#ffcc00] shadow-[0_2px_4px_rgba(0,0,0,0.4)]">
              <span className="text-xl">🏆</span>
            </div>
          </div>
        </div>

        {/* Trophy Ticker Section */}
        <div className="grid grid-cols-2 gap-4 mt-5 border-t-2 border-[#232e54] pt-4 relative z-10">
          <div className="bg-black/35 border border-[#232e54] p-3 rounded-2xl text-center shadow-inner">
            <p className="text-[10px] text-slate-400 font-sans mb-1 font-black">{t.bestTrophies}</p>
            <div className="flex items-center justify-center gap-1">
              <span className="font-mono text-sm font-black text-[#ffcc00] drop-shadow-[0_1.5px_0_rgba(0,0,0,0.9)]">{clashPlayer.bestTrophies}</span>
              <Award className="w-4 h-4 text-[#ffcc00]" />
            </div>
          </div>
          <div className="bg-black/35 border border-[#232e54] p-3 rounded-2xl text-center shadow-inner">
            <p className="text-[10px] text-slate-400 font-sans mb-1 font-black">{language === 'fa' ? 'کاپ فعلی' : (language === 'ar' ? 'الكؤوس الحالية' : 'Current Trophies')}</p>
            <div className="flex items-center justify-center gap-1">
              <span className="font-mono text-base font-black text-[#ffcc00] drop-shadow-[0_1.5px_0_rgba(0,0,0,0.9)]">{clashPlayer.trophies}</span>
              <Trophy className="w-4.5 h-4.5 text-yellow-400" />
            </div>
          </div>
        </div>

        {/* Arena Badge & Win Rate */}
        <div className={`mt-4 flex items-center justify-between text-xs text-slate-200 bg-black/20 border border-[#232e54] px-3.5 py-2 rounded-xl relative z-10 font-bold ${isRtl ? 'flex-row' : 'flex-row-reverse'}`}>
          <span className="font-sans font-black text-[#33cc33]">
            {((clashPlayer.wins / (clashPlayer.wins + clashPlayer.losses)) * 100).toFixed(1)}% {language === 'fa' ? 'درصد برد' : (language === 'ar' ? 'نسبة الفوز' : 'Win Rate')}
          </span>
          <span className="font-display text-[#ffcc00]">
            {clashPlayer.arenaName}
          </span>
        </div>
      </motion.div>

      {/* Real-time Platform Stats */}
      <div className="grid grid-cols-2 gap-3">
        <div className={`bg-[#141a30] border-2 border-[#232e54] rounded-2xl p-3 flex items-center justify-between shadow-md ${isRtl ? 'flex-row' : 'flex-row-reverse'}`}>
          <div className={isRtl ? 'text-right' : 'text-left'}>
            <p className="text-[10px] text-slate-400 font-sans font-black">{t.activePlayers}</p>
            <span className="font-sans text-xs font-black text-[#33cc33]">{onlineCount} {language === 'fa' ? 'فعال' : (language === 'ar' ? 'نشط' : 'Active')}</span>
          </div>
          <div className="w-8 h-8 rounded-xl bg-black/30 border border-[#232e54] flex items-center justify-center text-[#33cc33]">
            <Users className="w-4.5 h-4.5" />
          </div>
        </div>
        <div className={`bg-[#141a30] border-2 border-[#232e54] rounded-2xl p-3 flex items-center justify-between shadow-md ${isRtl ? 'flex-row' : 'flex-row-reverse'}`}>
          <div className={isRtl ? 'text-right' : 'text-left'}>
            <p className="text-[10px] text-slate-400 font-sans font-black">{t.activeBattles}</p>
            <span className="font-sans text-xs font-black text-[#00d2ff]">{activeBattles} {language === 'fa' ? 'بازی' : (language === 'ar' ? 'مباراة' : 'Battles')}</span>
          </div>
          <div className="w-8 h-8 rounded-xl bg-black/30 border border-[#232e54] flex items-center justify-center text-[#00d2ff]">
            <Swords className="w-4.5 h-4.5 animate-pulse" />
          </div>
        </div>
      </div>

      {/* Battle Streak Challenge Widget */}
      <div className="clash-wood-panel rounded-[2rem] p-4.5 space-y-4 relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.03)_0%,transparent_70%)] pointer-events-none" />
        
        <div className={`flex items-center justify-between relative z-10 ${isRtl ? 'flex-row' : 'flex-row-reverse'}`}>
          <span className="text-[10px] font-sans font-black text-red-100 bg-red-600/40 px-2.5 py-1 rounded-full border border-red-500/30 flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-red-500 fill-red-500 animate-pulse" />
            {t.battleStreak}
          </span>
          <h3 className="text-xs font-display text-[#ffcc00] drop-shadow-[0_1.5px_0_rgba(0,0,0,0.9)] uppercase italic">
            {language === 'fa' ? 'طوفان پیروزی' : (language === 'ar' ? 'سلسلة الانتصارات' : 'Victory Storm')}
          </h3>
        </div>

        {/* State 1: Idle (Choose difficulty and Start) */}
        {challengeState.status === 'idle' && (
          <div className="space-y-3.5 relative z-10">
            <p className="text-[11px] text-slate-300 leading-relaxed font-medium">
              {language === 'fa' 
                ? "یکی از درجات سختی زیر را انتخاب کنید و چالش را استارت بزنید. شما دقیقا ۱ ساعت فرصت دارید تا بدون باخت، چند نبرد پیاپی را فتح کنید!" 
                : (language === 'ar' 
                  ? "اختر مستوى الصعوبة وابدأ التحدي. لديك ساعة واحدة بالضبط لتفوز بعدة معارك متتالية دون خسارة!" 
                  : "Choose a difficulty level and start. You have exactly 1 hour to win several consecutive battles without a single loss!")}
            </p>

            {/* Difficulty Tabs */}
            <div className="grid grid-cols-3 gap-2">
              {(['hard', 'very_hard', 'extreme'] as const).map((diff) => {
                const isSelected = selectedDifficulty === diff;
                const details = difficultyDetails[diff];
                return (
                  <button
                    key={diff}
                    onClick={() => setSelectedDifficulty(diff)}
                    className={`p-2.5 rounded-2xl text-center border-2 transition-all cursor-pointer flex flex-col justify-between h-20 shadow-sm ${
                      isSelected 
                        ? 'bg-gradient-to-b from-amber-400 to-yellow-600 border-white/60 text-slate-950 font-black' 
                        : 'bg-black/40 border-[#232e54] text-slate-400 hover:bg-black/60'
                    }`}
                  >
                    <span className="text-[10px] font-black">{details.label}</span>
                    <span className={`text-xs font-mono font-black mt-1 ${isSelected ? 'text-slate-950' : 'text-white'}`}>
                      {details.target} <span className="text-[9px] opacity-80">{language === 'fa' ? 'برد' : (language === 'ar' ? 'فوز' : 'Wins')}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              onClick={startChallenge}
              className="w-full py-4 clash-btn-yellow rounded-2xl text-xs flex items-center justify-center gap-2"
            >
              <Flame className="w-4 h-4 fill-amber-950" />
              {language === 'fa' ? 'شروع چالش طوفان پیروزی' : (language === 'ar' ? 'بدء تحدي العاصفة' : 'Start Win Streak Challenge')}
            </button>
          </div>
        )}

        {/* State 2: Active Challenge Progress */}
        {challengeState.status === 'active' && (
          <div className="space-y-4 relative z-10">
            <div className={`bg-black/50 rounded-2xl p-3 border-2 border-[#232e54] flex items-center justify-between shadow-inner ${isRtl ? 'flex-row' : 'flex-row-reverse'}`}>
              <div className="flex items-center gap-1.5 text-red-400 font-mono text-sm font-black">
                <Timer className="w-4 h-4 animate-pulse text-red-500" />
                <span>{formatTime(timeLeft)}</span>
              </div>
              <div className={isRtl ? 'text-right' : 'text-left'}>
                <span className="text-[10px] text-slate-400 block font-bold">{language === 'fa' ? 'سختی فعال:' : (language === 'ar' ? 'الصعوبة النشطة:' : 'Active Difficulty:')}</span>
                <span className="text-xs font-display text-[#ffcc00] drop-shadow-[0_1px_0_rgba(0,0,0,0.9)]">
                  {difficultyDetails[challengeState.difficulty || 'hard'].label} ({challengeState.target} {language === 'fa' ? 'برد' : (language === 'ar' ? 'فوز' : 'wins')})
                </span>
              </div>
            </div>

            {/* Streak Progress Visualization */}
            <div className="space-y-2">
              <div className={`flex justify-between items-center text-[10px] font-sans ${isRtl ? 'flex-row' : 'flex-row-reverse'}`}>
                <span className="font-mono text-[#ffcc00] font-black">
                  {challengeState.streak} / {challengeState.target} {language === 'fa' ? 'برد' : (language === 'ar' ? 'فوز' : 'wins')}
                </span>
                <span className="text-slate-400 font-black">{language === 'fa' ? 'پیشرفت چالش' : (language === 'ar' ? 'التقدم' : 'Progress')}</span>
              </div>
              <div className="w-full h-4 bg-black/50 rounded-full overflow-hidden border-2 border-[#232e54] p-0.5">
                <div 
                  className="h-full bg-gradient-to-r from-amber-500 to-[#33cc33] rounded-full transition-all duration-500 shadow-[0_0_8px_rgba(51,204,51,0.5)]"
                  style={{ width: `${Math.min(100, (challengeState.streak / challengeState.target) * 100)}%` }}
                />
              </div>
            </div>

            {/* Controls */}
            <div className="grid grid-cols-3 gap-2 pt-1">
              <button
                onClick={verifyRealBattles}
                disabled={checking}
                className="col-span-2 py-3.5 clash-btn-blue rounded-xl text-xs flex items-center justify-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
                {checking 
                  ? (language === 'fa' ? 'درحال بررسی...' : (language === 'ar' ? 'جاري التحقق...' : 'Verifying...')) 
                  : (language === 'fa' ? 'بررسی نتایج از بازی' : (language === 'ar' ? 'التحقق من المعارك باللعبة' : 'Verify Game Results'))}
              </button>
              <button
                onClick={cancelChallenge}
                className="py-3 bg-black/40 hover:bg-red-500/20 text-slate-300 hover:text-red-400 border-2 border-[#232e54] rounded-xl text-xs font-sans font-black cursor-pointer transition-all shadow-md"
              >
                {t.cancelSearch}
              </button>
            </div>

            {/* Instant Demo Match Simulation Panel */}
            <div className="bg-black/40 rounded-2xl p-3 border border-[#232e54] space-y-2">
              <div className="text-[10px] text-slate-400 text-center font-sans font-bold">
                {language === 'fa' 
                  ? "🛠 شبیه‌ساز تست سریع چالش (تست بدون نیاز به بازی واقعی)" 
                  : (language === 'ar' ? "🛠 محاكي الاختبار السريع للتحدي" : "🛠 Fast Challenge Tester (Simulate without playing)")}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => simulateTestMatch(true)}
                  className="py-2.5 bg-emerald-500/10 hover:bg-emerald-500/15 border border-[#33cc33]/30 text-[#33cc33] rounded-xl text-[10px] font-sans font-black cursor-pointer transition-all flex items-center justify-center gap-1"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {language === 'fa' ? 'برد تستی' : (language === 'ar' ? 'فوز تجريبي' : 'Simulate Win')}
                </button>
                <button
                  onClick={() => simulateTestMatch(false)}
                  className="py-2.5 bg-red-500/10 hover:bg-red-500/15 border border-red-500/30 text-red-400 rounded-xl text-[10px] font-sans font-black cursor-pointer transition-all flex items-center justify-center gap-1"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  {language === 'fa' ? 'باخت تستی' : (language === 'ar' ? 'خسارة تجريبية' : 'Simulate Loss')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* State 3: Completed Successfully */}
        {challengeState.status === 'completed' && (
          <div className="bg-emerald-500/10 border-2 border-[#33cc33]/40 rounded-2xl p-4 text-center space-y-3 relative z-10">
            <div className="w-11 h-11 bg-[#33cc33]/20 rounded-full flex items-center justify-center mx-auto text-[#33cc33] border border-[#33cc33]/30">
              <Sparkles className="w-5 h-5 fill-[#33cc33]/30 animate-bounce" />
            </div>
            <div className="space-y-1">
              <h4 className="text-xs font-display text-[#33cc33] drop-shadow-[0_1px_0_rgba(0,0,0,0.9)]">
                {language === 'fa' ? 'فاتح طوفان پیروزی!' : (language === 'ar' ? 'فاتح سلسلة الانتصارات!' : 'Challenge Conquered!')}
              </h4>
              <p className="text-[11px] text-slate-300 leading-relaxed font-sans font-medium">
                {language === 'fa' 
                  ? `شما موفق شدید زنجیره شگفت‌انگیز ${challengeState.streak} برد متوالی را با موفقیت فتح کنید!` 
                  : (language === 'ar'
                    ? `لقد نجحت في إكمال سلسلة رائعة من ${challengeState.streak} انتصارات متتالية!`
                    : `You successfully completed an amazing streak of ${challengeState.streak} consecutive wins!`)}
              </p>
            </div>
            <button
              onClick={resetChallenge}
              className="py-2 px-5 bg-[#33cc33] text-slate-950 rounded-xl text-[10px] font-sans font-black flex items-center justify-center gap-1.5 mx-auto cursor-pointer border border-white/40 shadow-md"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {language === 'fa' ? 'چالش جدید' : (language === 'ar' ? 'تحدي جديد' : 'New Challenge')}
            </button>
          </div>
        )}

        {/* State 4: Failed / Expired */}
        {challengeState.status === 'failed' && (
          <div className="bg-red-500/10 border-2 border-red-500/30 rounded-2xl p-4 text-center space-y-3 relative z-10">
            <div className="w-11 h-11 bg-red-500/20 rounded-full flex items-center justify-center mx-auto text-red-400 border border-red-500/30">
              <XCircle className="w-5 h-5 fill-red-500/30" />
            </div>
            <div className="space-y-1">
              <h4 className="text-xs font-display text-red-400 drop-shadow-[0_1px_0_rgba(0,0,0,0.9)]">
                {language === 'fa' ? 'شکست در چالش' : (language === 'ar' ? 'فشل التحدي' : 'Challenge Failed')}
              </h4>
              <p className="text-[11px] text-slate-300 leading-relaxed font-sans font-medium">
                {language === 'fa' 
                  ? 'متاسفانه زنجیره قطع شد یا زمان پایان یافت. دوباره امتحان کنید!' 
                  : (language === 'ar' ? 'للأسف انقطعت السلسلة أو انتهى الوقت. حاول مجدداً!' : 'Unfortunately the streak was broken or time expired. Try again!')}
              </p>
            </div>
            <button
              onClick={resetChallenge}
              className="py-2 px-5 bg-red-600 text-white rounded-xl text-[10px] font-sans font-black flex items-center justify-center gap-1.5 mx-auto cursor-pointer border border-white/20 shadow-md"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {language === 'fa' ? 'تلاش مجدد' : (language === 'ar' ? 'إعادة المحاولة' : 'Try Again')}
            </button>
          </div>
        )}

        {/* Dynamic Status / Verification Message */}
        {checkMessage && (
          <div className="bg-black/30 rounded-xl px-3 py-2.5 border border-[#232e54] text-[10px] text-center font-sans text-slate-300 flex items-center justify-center gap-1.5 relative z-10">
            <AlertCircle className="w-3.5 h-3.5 text-[#00d2ff] shrink-0" />
            <span className="font-medium">{checkMessage}</span>
          </div>
        )}
      </div>

      {/* Grid of Main Actions */}
      <div className="space-y-3">
        <h3 className="text-xs font-display text-[#ffcc00] pr-1 uppercase italic drop-shadow-[0_1px_0_rgba(0,0,0,0.8)]">
          {language === 'fa' ? 'منوی رقابت‌ها' : (language === 'ar' ? 'قائمة المعارك' : 'Battle Menu')}
        </h3>
        <div className="grid grid-cols-2 gap-3.5">
          {/* Quick Match - MAIN BUTTON */}
          <button
            id="quick-match-btn"
            onClick={onStartMatchmaking}
            className="col-span-2 relative h-16 clash-btn-yellow rounded-2xl flex items-center justify-between px-6 cursor-pointer"
          >
            <div className="w-10 h-10 bg-black/30 rounded-xl flex items-center justify-center border border-[#232e54] shadow-inner">
              <Swords className="w-5 h-5 text-[#ffcc00] fill-[#ffcc00]/10" />
            </div>
            <div className={isRtl ? 'text-right' : 'text-left'}>
              <span className="block text-sm font-display tracking-wide text-amber-950 uppercase italic">{t.btnStartMatchmaking}</span>
              <span className="block text-[9px] text-amber-900 font-sans font-black opacity-80 mt-0.5">
                {language === 'fa' ? 'اتصال زنده به حریف هم‌سطح' : (language === 'ar' ? 'بحث سريع عن خصم مناسب' : 'Instant live P2P matchmaking')}
              </span>
            </div>
          </button>

          {/* 2v2 Battle */}
          <button
            id="btn-2v2"
            onClick={() => alert(language === 'fa' ? "بخش ۲ به ۲ به زودی فعال می‌شود! 🛡" : "2v2 Mode coming soon! 🛡")}
            className="bg-[#141a30] border-2 border-[#232e54] h-24 rounded-2xl flex flex-col justify-between p-4 cursor-pointer group transition-all shadow-md"
          >
            <div className={`w-8 h-8 rounded-xl bg-black/40 border border-[#232e54] text-[#00d2ff] flex items-center justify-center group-hover:scale-110 transition-transform shadow-inner`}>
              <Users className="w-4.5 h-4.5" />
            </div>
            <div className={isRtl ? 'text-right' : 'text-left'}>
              <span className="block text-xs font-display text-[#ffcc00]">{language === 'fa' ? 'رقابت ۲ به ۲' : (language === 'ar' ? 'معركة 2 ضد 2' : '2v2 Mode')}</span>
              <span className="block text-[9px] text-slate-400 font-sans font-medium mt-0.5">
                {language === 'fa' ? 'هم‌تیمی تصادفی' : (language === 'ar' ? 'فريق عشوائي' : 'Random teammate')}
              </span>
            </div>
          </button>

          {/* Friends Friendly Battle */}
          <button
            id="btn-friends"
            onClick={() => alert(language === 'fa' ? "بخش مبارزه با دوستان به زودی فعال می‌شود!" : "Friendly duel coming soon!")}
            className="bg-[#141a30] border-2 border-[#232e54] h-24 rounded-2xl flex flex-col justify-between p-4 cursor-pointer group transition-all shadow-md"
          >
            <div className={`w-8 h-8 rounded-xl bg-black/40 border border-[#232e54] text-[#ff00ff] flex items-center justify-center group-hover:scale-110 transition-transform shadow-inner`}>
              <MessageSquare className="w-4.5 h-4.5" />
            </div>
            <div className={isRtl ? 'text-right' : 'text-left'}>
              <span className="block text-xs font-display text-[#ffcc00]">{language === 'fa' ? 'با دوستان' : (language === 'ar' ? 'مع الأصدقاء' : 'With Friends')}</span>
              <span className="block text-[9px] text-slate-400 font-sans font-medium mt-0.5">
                {language === 'fa' ? 'دوئل دوستانه غیرکاپ' : (language === 'ar' ? 'تحدي ودي' : 'Friendly matches')}
              </span>
            </div>
          </button>

          {/* Lobbies */}
          <button
            id="btn-lobby"
            onClick={() => alert(language === 'fa' ? "لابی مسابقات در آپدیت بعدی فعال می‌شود." : "Tournament lobby coming soon.")}
            className="col-span-2 bg-[#141a30] border-2 border-[#232e54] p-4 rounded-2xl flex items-center justify-between cursor-pointer group shadow-md"
          >
            <div className={`w-10 h-10 rounded-xl bg-black/40 border border-[#232e54] text-[#33cc33] flex items-center justify-center group-hover:rotate-6 transition-transform shadow-inner`}>
              <Layers className="w-5 h-5" />
            </div>
            <div className={isRtl ? 'text-right' : 'text-left'}>
              <span className="block text-xs font-display text-[#ffcc00]">{language === 'fa' ? 'لابی و مسابقات گروهی' : (language === 'ar' ? 'البطولات والمجموعات' : 'Tournament Lobby')}</span>
              <span className="block text-[9px] text-slate-400 font-sans font-medium mt-0.5">
                {language === 'fa' ? 'ورود به چالش‌ها و لیگ هفتگی' : (language === 'ar' ? 'تحديات أسبوعية' : 'Weekly league & challenges')}
              </span>
            </div>
          </button>
        </div>
      </div>

      {/* Battle Deck Section */}
      <div className="space-y-3 pt-2">
        <h3 className={`text-xs font-display text-[#ffcc00] pr-1 flex items-center gap-1 uppercase italic drop-shadow-[0_1px_0_rgba(0,0,0,0.8)] ${isRtl ? 'justify-end' : 'justify-start'}`}>
          {isRtl ? (
            <>
              <span>{language === 'fa' ? 'دک فعال شما' : 'مجموعة الأوراق النشطة'}</span>
              <Layers className="w-3.5 h-3.5 text-[#ffcc00]" />
            </>
          ) : (
            <>
              <Layers className="w-3.5 h-3.5 text-[#ffcc00]" />
              <span>Battle Deck</span>
            </>
          )}
        </h3>
        
        <div className="grid grid-cols-4 gap-2 bg-black/40 border-2 border-[#232e54] p-3 rounded-2xl shadow-inner">
          {(clashPlayer.currentDeck || []).map((card, idx) => (
            <div 
              key={idx} 
              className="bg-gradient-to-b from-slate-100 to-slate-200 border-2 border-slate-400 rounded-xl p-1 flex flex-col items-center justify-between hover:scale-105 transition-transform relative group shadow-md"
            >
              <div className="w-full aspect-[4/5] bg-black/10 rounded-lg overflow-hidden flex items-center justify-center relative">
                <img 
                  src={card.iconUrl} 
                  alt={card.name} 
                  referrerPolicy="no-referrer"
                  className="w-11/12 h-11/12 object-contain filter drop-shadow-[0_1.5px_1px_rgba(0,0,0,0.3)]"
                />
              </div>
              <p className="text-[8px] font-sans text-slate-800 truncate w-full text-center mt-1 font-black">
                {card.name}
              </p>
              <span className="absolute -top-1 -right-1 bg-gradient-to-r from-red-600 to-red-500 text-white text-[8px] font-mono font-black px-1.5 rounded-full border border-white shadow-sm scale-90">
                {card.level}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
