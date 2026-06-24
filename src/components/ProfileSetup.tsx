/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { useAppStore } from "../store";
import { Swords, Search, AlertCircle, HelpCircle } from "lucide-react";
import { motion } from "motion/react";
import { getTranslation } from "../lib/localization";

export default function ProfileSetup() {
  const { lookupPlayer, verifyAndConnectPlayer, isLoading, language } = useAppStore();
  const t = getTranslation(language);
  const [tag, setTag] = useState("");
  const [apiToken, setApiToken] = useState("");
  const [useTokenVerify, setUseTokenVerify] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!tag.trim()) {
      setError(t.tagEmptyError);
      return;
    }

    const sanitizedTag = tag.toUpperCase().replace("#", "").trim();
    if (sanitizedTag.length < 3 || sanitizedTag.length > 12) {
      setError(t.tagInvalidError);
      return;
    }

    if (useTokenVerify && !apiToken.trim()) {
      setError(
        language === 'fa'
          ? "لطفاً توکن تایید هویت بازیکن (API Token) را وارد کنید یا تایید هویت امن را غیرفعال کنید."
          : (language === 'ar' ? "الرجاء إدخال رمز API الخاص بك أو إلغاء تفعيل التحقق." : "Please enter your API Token or turn off secure verification.")
      );
      return;
    }

    try {
      if (useTokenVerify) {
        const result = await verifyAndConnectPlayer(sanitizedTag, apiToken);
        if (!result) {
          setError(
            language === 'fa'
              ? "تایید هویت بازیکن ناموفق بود. لطفاً از صحت تگ و توکن مطمئن شوید."
              : (language === 'ar' ? "فشل التحقق من اللاعب. الرجاء التأكد من صحة الوسم والرمز." : "Player verification failed. Please check your tag and token.")
          );
        }
      } else {
        const result = await lookupPlayer(sanitizedTag);
        if (!result) {
          setError(
            language === 'fa'
              ? "بازیکن با این تگ یافت نشد. لطفاً مجدداً تلاش کنید."
              : (language === 'ar' ? "لم يتم العثور على لاعب بهذا الوسم. حاول مجدداً." : "Player not found with this tag. Please try again.")
          );
        }
      }
    } catch (err: any) {
      setError(err.message || (language === 'fa' ? "خطا در برقراری ارتباط با سرور." : "Error communicating with the server."));
    }
  };

  const selectDemoTag = async (demoTag: string) => {
    setTag(demoTag);
    setError("");
    setUseTokenVerify(true);
    setApiToken("z8q9xw2k");
    try {
      await verifyAndConnectPlayer(demoTag, "z8q9xw2k");
    } catch (err: any) {
      setError(err.message || "Error linking demo profile.");
    }
  };

  const isRtl = language === 'fa' || language === 'ar';

  return (
    <div className={`flex flex-col items-center justify-center min-h-[70vh] px-2 py-4 ${isRtl ? 'text-right' : 'text-left'}`}>
      <motion.div 
        id="profile-setup-card"
        className="w-full max-w-sm clash-wood-panel rounded-[2rem] p-6 text-center relative overflow-hidden"
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(245,176,65,0.15)_0%,transparent_70%)] pointer-events-none" />

        <div className="flex flex-col items-center text-center mb-6 relative z-10">
          <div className="w-16 h-16 clash-gold-gradient rounded-2xl flex items-center justify-center shadow-lg border-2 border-white/60 mb-4 transform rotate-3 hover:rotate-12 transition-transform duration-300">
            <Swords className="w-8 h-8 text-slate-900 fill-slate-900/10" />
          </div>
          <h2 className="text-base font-display text-[#ffcc00] tracking-tight drop-shadow-[0_2px_0_rgba(0,0,0,0.9)] uppercase italic">
            {t.connectTagTitle}
          </h2>
          <p className="text-[11px] text-slate-400 mt-2 leading-relaxed px-2 font-medium">
            {t.connectTagDesc}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 relative z-10">
          <div>
            <label className={`block text-[10px] font-sans font-black text-slate-300 mb-2 pr-1 uppercase tracking-wide ${isRtl ? 'text-right' : 'text-left'}`}>
              {language === 'fa' ? 'تگ بازیکن' : (language === 'ar' ? 'وسم اللاعب' : 'Player Tag')} (PLAYER TAG)
            </label>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg font-black text-[#ffcc00] font-mono">
                #
              </span>
              <input
                type="text"
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                placeholder={t.playerTagPlaceholder.replace("#", "")}
                disabled={isLoading}
                className="w-full bg-black/50 border-2 border-[#232e54] focus:border-[#ffcc00] rounded-2xl py-3.5 pl-9 pr-12 text-left font-mono text-base font-black text-white placeholder-gray-600 outline-none transition-all uppercase shadow-inner"
              />
              <button
                type="submit"
                disabled={isLoading}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-2 bg-[#ffcc00] hover:bg-[#ffe066] text-slate-950 rounded-xl transition-all disabled:opacity-50 flex items-center justify-center cursor-pointer border border-[#232e54]"
              >
                {isLoading ? (
                  <svg className="animate-spin h-5 w-5 text-slate-950" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                ) : (
                  <Search className="w-4.5 h-4.5 text-slate-950" />
                )}
              </button>
            </div>
          </div>

          {/* Secure API Token toggle */}
          <div className={`flex items-center gap-2 bg-black/35 p-3 rounded-2xl border border-[#232e54] ${isRtl ? 'flex-row' : 'flex-row-reverse'}`}>
            <input
              type="checkbox"
              id="token-verify-toggle"
              checked={useTokenVerify}
              onChange={(e) => setUseTokenVerify(e.target.checked)}
              className="w-4 h-4 rounded text-[#ffcc00] bg-black border-[#232e54] focus:ring-[#ffcc00] cursor-pointer accent-[#ffcc00] shrink-0"
            />
            <label 
              htmlFor="token-verify-toggle" 
              className={`text-[11px] text-slate-300 font-bold select-none cursor-pointer flex-1 ${isRtl ? 'text-right' : 'text-left'}`}
            >
              {language === 'fa' 
                ? "احراز هویت رسمی سوپرسل (API Token)" 
                : (language === 'ar' ? "التحقق الرسمي من سوبرسل (API Token)" : "Official Supercell Verification (API Token)")}
            </label>
          </div>

          {useTokenVerify && (
            <div className={`space-y-2 bg-black/45 border-2 border-[#232e54] p-3.5 rounded-2xl ${isRtl ? 'text-right' : 'text-left'}`}>
              <label className="block text-[10px] font-sans font-black text-slate-300 mb-1 pr-1 uppercase tracking-wide">
                {t.apiTokenLabel}
              </label>
              <input
                type="text"
                value={apiToken}
                onChange={(e) => setApiToken(e.target.value)}
                placeholder={t.apiTokenPlaceholder}
                disabled={isLoading}
                className="w-full bg-black/50 border-2 border-[#232e54] focus:border-[#ffcc00] rounded-xl py-2.5 px-3 text-center font-mono text-sm font-black text-white placeholder-gray-700 outline-none transition-all shadow-inner"
              />
              <p className="text-[9px] text-slate-400 leading-relaxed font-sans pr-1">
                {t.apiTokenHelp}
              </p>
            </div>
          )}

          {error && (
            <div className={`flex items-center gap-2 bg-red-950/80 border-2 border-red-500/30 text-red-300 p-3 rounded-2xl text-[11px] leading-relaxed ${isRtl ? 'text-right' : 'text-left'}`}>
              <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
              <span className="flex-1">{error}</span>
            </div>
          )}

          <div className="pt-2">
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-4 clash-btn-yellow rounded-2xl uppercase tracking-wider text-xs"
            >
              {t.btnLinkAccount}
            </button>
          </div>
        </form>

        {/* Demo profiles help */}
        <div className="mt-6 border-t-2 border-[#232e54] pt-4 relative z-10">
          <div className="flex items-center gap-1.5 text-[10px] text-slate-300 mb-2.5 pr-1 justify-center">
            <HelpCircle className="w-3.5 h-3.5 text-[#ffcc00]" />
            <span className="font-sans font-bold">
              {language === 'fa' ? 'پروفایل‌های تست پیشنهادی (کلیک کنید):' : (language === 'ar' ? 'وسوم تجريبية مقترحة (اضغط للاختبار):' : 'Suggested demo profiles (click to test):')}
            </span>
          </div>
          <div className="flex flex-wrap gap-2 justify-center">
            {["P9JG28J0U", "CR99PLAY", "ROYALKING"].map((demo) => (
              <button
                key={demo}
                onClick={() => selectDemoTag(demo)}
                disabled={isLoading}
                className="px-3.5 py-2 bg-black/40 hover:bg-black/60 border border-[#232e54] hover:border-[#ffcc00] text-xs font-mono font-black text-[#ffcc00] rounded-xl transition-all cursor-pointer"
              >
                #{demo}
              </button>
            ))}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
