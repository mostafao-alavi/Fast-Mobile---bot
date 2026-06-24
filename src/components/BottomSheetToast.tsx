/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from "react";
import { useAppStore } from "../store";
import { CheckCircle2, Info, AlertTriangle, XCircle, Swords, X } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

export default function BottomSheetToast() {
  const { activeToast, dismissToast } = useAppStore();

  useEffect(() => {
    if (!activeToast) return;
    const duration = activeToast.duration || 4000;
    const timer = setTimeout(() => {
      dismissToast();
    }, duration);
    return () => clearTimeout(timer);
  }, [activeToast, dismissToast]);

  // Icon selector
  const getIcon = (type: string) => {
    switch (type) {
      case "success":
        return <CheckCircle2 className="w-6 h-6 text-[#33cc33] shrink-0" />;
      case "error":
        return <XCircle className="w-6 h-6 text-red-500 shrink-0" />;
      case "warning":
        return <AlertTriangle className="w-6 h-6 text-amber-500 shrink-0" />;
      case "match_found":
        return (
          <div className="relative flex items-center justify-center">
            <motion.div
              className="absolute w-8 h-8 rounded-full bg-yellow-400/20"
              animate={{ scale: [1, 1.4, 1] }}
              transition={{ repeat: Infinity, duration: 1.5 }}
            />
            <Swords className="w-5 h-5 text-yellow-400 relative z-10 shrink-0" />
          </div>
        );
      case "info":
      default:
        return <Info className="w-6 h-6 text-[#00d2ff] shrink-0" />;
    }
  };

  // Color theme selector
  const getThemeClasses = (type: string) => {
    switch (type) {
      case "success":
        return {
          border: "border-t-4 border-[#33cc33]",
          bg: "bg-[#0f1912]/95 backdrop-blur-md",
          progressBg: "bg-[#33cc33]",
          accentText: "text-[#33cc33]",
        };
      case "error":
        return {
          border: "border-t-4 border-red-500",
          bg: "bg-[#1f0d0d]/95 backdrop-blur-md",
          progressBg: "bg-red-500",
          accentText: "text-red-400",
        };
      case "warning":
        return {
          border: "border-t-4 border-amber-500",
          bg: "bg-[#1c150c]/95 backdrop-blur-md",
          progressBg: "bg-amber-500",
          accentText: "text-amber-400",
        };
      case "match_found":
        return {
          border: "border-t-4 border-[#f5b041] border-b-2 border-b-[#f5b041]/30",
          bg: "clash-wood-panel shadow-[0_4px_30px_rgba(245,176,65,0.25)]",
          progressBg: "bg-gradient-to-r from-yellow-400 to-[#f5b041]",
          accentText: "text-yellow-400 font-black",
        };
      case "info":
      default:
        return {
          border: "border-t-4 border-[#00d2ff]",
          bg: "bg-[#0b1320]/95 backdrop-blur-md",
          progressBg: "bg-[#00d2ff]",
          accentText: "text-[#00d2ff]",
        };
    }
  };

  return (
    <AnimatePresence>
      {activeToast && (
        <div className="absolute inset-0 z-50 pointer-events-none flex flex-col justify-end">
          {/* Backdrop overlay constrained within the mobile device preview container */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={dismissToast}
            className="absolute inset-0 bg-black/60 backdrop-blur-[2px] pointer-events-auto"
          />

          {/* The Bottom Sheet Sheet */}
          <motion.div
            initial={{ y: "100%", opacity: 0.8 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0.8 }}
            transition={{ type: "spring", damping: 25, stiffness: 220 }}
            className={`w-full ${getThemeClasses(activeToast.type).bg} ${getThemeClasses(activeToast.type).border} rounded-t-[2.5rem] px-6 pt-5 pb-8 relative pointer-events-auto shadow-[0_-10px_40px_rgba(0,0,0,0.6)] flex flex-col border-x border-[#5c3924]/20`}
          >
            {/* Drag handle line indicator */}
            <div className="w-12 h-1 bg-white/20 rounded-full mx-auto mb-4 shrink-0" />

            <div className="flex gap-4 items-start text-right" dir="rtl">
              {/* Status Icon */}
              <div className="p-2.5 rounded-2xl bg-black/30 border border-[#5c3924]/40 flex items-center justify-center shrink-0 shadow-inner">
                {getIcon(activeToast.type)}
              </div>

              {/* Alert content */}
              <div className="flex-1 min-w-0 space-y-1">
                <h4 className={`text-sm font-black font-sans tracking-tight ${getThemeClasses(activeToast.type).accentText}`}>
                  {activeToast.title}
                </h4>
                <p className="text-xs text-slate-300 leading-relaxed font-semibold font-sans">
                  {activeToast.message}
                </p>
              </div>

              {/* Close Button */}
              <button
                onClick={dismissToast}
                className="p-1.5 rounded-full hover:bg-white/10 text-slate-400 hover:text-white transition-all shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Action button if it is a match found alert */}
            {activeToast.type === "match_found" && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 }}
                className="mt-5 w-full"
              >
                <button
                  onClick={dismissToast}
                  className="w-full py-3.5 clash-btn-yellow rounded-xl flex items-center justify-center gap-2 shadow-md text-xs font-black text-amber-950 uppercase italic"
                >
                  <Swords className="w-4 h-4 fill-amber-950 text-amber-950" />
                  <span>ورود به میدان نبرد! ⚔️</span>
                </button>
              </motion.div>
            )}

            {/* Animated shrinking progress timeline */}
            <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/5 rounded-b-full overflow-hidden">
              <motion.div
                initial={{ width: "100%" }}
                animate={{ width: "0%" }}
                transition={{ duration: (activeToast.duration || 4000) / 1000, ease: "linear" }}
                className={`h-full ${getThemeClasses(activeToast.type).progressBg}`}
              />
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
