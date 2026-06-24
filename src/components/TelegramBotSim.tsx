/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from "react";
import { useAppStore } from "../store";
import { Send, Bot, User, MessageSquare, X, ChevronUp, Bell } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

export default function TelegramBotSim() {
  const { botMessages, sendMessageToBot, isBotOpen, toggleBot, telegramUser } = useAppStore();
  const [inputText, setInputText] = useState("");
  const [hasNewNotification, setHasNewNotification] = useState(false);
  const prevMsgLength = useRef(botMessages.length);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (botMessages.length > prevMsgLength.current) {
      const lastMsg = botMessages[botMessages.length - 1];
      if (lastMsg && lastMsg.sender === "bot" && !isBotOpen) {
        setHasNewNotification(true);
        // Reset after 4 seconds
        setTimeout(() => setHasNewNotification(false), 4000);
      }
    }
    prevMsgLength.current = botMessages.length;
    
    if (isBotOpen) {
      setHasNewNotification(false);
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [botMessages, isBotOpen]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    sendMessageToBot(inputText);
    setInputText("");
  };

  const loadStart = () => {
    sendMessageToBot("/start");
  };

  return (
    <>
      {/* Bot Chat Access Pill */}
      <div id="bot-simulator-trigger" className="fixed bottom-24 right-4 z-50">
        <motion.button
          onClick={() => toggleBot()}
          className="relative flex items-center gap-2 bg-[#229ED9] hover:bg-[#1E8BC1] text-white px-4 py-3 rounded-full shadow-lg font-sans text-sm font-medium tracking-wide border border-white/20 transition-all cursor-pointer"
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
        >
          {hasNewNotification ? (
            <motion.div
              animate={{ rotate: [0, 15, -15, 10, -10, 0] }}
              transition={{ repeat: Infinity, duration: 1.5 }}
            >
              <Bell className="w-5 h-5 text-amber-300" />
            </motion.div>
          ) : (
            <MessageSquare className="w-5 h-5" />
          )}
          <span>Telegram Bot Simulator</span>
          
          {hasNewNotification && (
            <span className="absolute -top-1 -right-1 flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
            </span>
          )}
        </motion.button>
      </div>

      {/* Floating Notification Alert */}
      <AnimatePresence>
        {hasNewNotification && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.9 }}
            onClick={() => toggleBot(true)}
            className="fixed bottom-38 right-4 left-4 md:left-auto md:w-96 bg-slate-900 border border-[#229ED9]/50 p-4 rounded-xl shadow-2xl z-50 cursor-pointer backdrop-blur-md"
          >
            <div className="flex items-center gap-3">
              <div className="p-2 bg-[#229ED9]/20 rounded-lg">
                <Bot className="w-5 h-5 text-[#229ED9]" />
              </div>
              <div className="flex-1">
                <p className="text-xs text-gray-400 font-sans font-semibold">New message from Fast Mobile Bot</p>
                <p className="text-sm text-gray-100 font-sans mt-0.5 line-clamp-2 leading-relaxed">
                  {botMessages[botMessages.length - 1]?.text}
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full Bot Simulator Bottom/Side Drawer */}
      <AnimatePresence>
        {isBotOpen && (
          <motion.div
            initial={{ opacity: 0, y: "100%" }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: "100%" }}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-end justify-center md:items-center"
          >
            <motion.div 
              id="telegram-bot-window"
              className="w-full max-w-lg bg-[#182533] text-gray-200 h-[85vh] md:h-[650px] md:rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-700"
              initial={{ scale: 0.95 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.95 }}
            >
              {/* Header */}
              <div className="bg-[#24313F] px-4 py-3 border-b border-[#182533] flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-[#229ED9] rounded-full flex items-center justify-center text-white font-bold relative">
                    <Bot className="w-5 h-5" />
                    <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-green-500 rounded-full border border-[#24313F]"></span>
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-gray-100">Fast Mobile Bot</h3>
                    <p className="text-xs text-green-400">bot @FastMobileCR_bot</p>
                  </div>
                </div>
                <button 
                  onClick={() => toggleBot(false)}
                  className="p-1.5 hover:bg-slate-700 rounded-full text-gray-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Chat Canvas */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#0E1621] flex flex-col">
                {botMessages.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-6 space-y-4">
                    <div className="p-4 bg-[#182533] rounded-full text-[#229ED9] animate-bounce">
                      <Bot className="w-10 h-10" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-gray-300">Telegram Bot Simulator Ready</p>
                      <p className="text-xs text-gray-400 max-w-xs mt-1 leading-relaxed">
                        Click below to simulate starting the bot interaction using the /start command.
                      </p>
                    </div>
                    <button 
                      onClick={loadStart}
                      className="px-5 py-2.5 bg-[#229ED9] hover:bg-[#1E8BC1] text-white text-xs font-semibold rounded-full transition-all cursor-pointer"
                    >
                      Send /start command
                    </button>
                  </div>
                ) : (
                  botMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex gap-2.5 max-w-[85%] ${
                        msg.sender === "user" ? "self-end flex-row-reverse" : "self-start"
                      }`}
                    >
                      {/* Avatar */}
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-xs ${
                        msg.sender === "user" ? "bg-[#2b5278]" : "bg-[#229ED9]"
                      }`}>
                        {msg.sender === "user" ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                      </div>

                      {/* Bubble block */}
                      <div className="space-y-1">
                        <div
                          className={`p-3 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap ${
                            msg.sender === "user"
                              ? "bg-[#2B5278] text-white rounded-tr-none text-left"
                              : "bg-[#182533] text-gray-100 rounded-tl-none text-left border border-slate-700/50"
                          }`}
                        >
                          {msg.text}
                        </div>
                        {/* Inline Buttons */}
                        {msg.inlineButtons && msg.inlineButtons.length > 0 && (
                          <div className="pt-1.5 flex flex-wrap gap-1.5 justify-start">
                            {msg.inlineButtons.map((btn, bidx) => (
                              <button
                                key={bidx}
                                onClick={() => {
                                  const textLower = btn.text.toLowerCase();
                                  if (
                                    textLower.includes("login") || 
                                    textLower.includes("open") || 
                                    textLower.includes("مینی‌اپ") || 
                                    textLower.includes("مچمیکینگ") || 
                                    textLower.includes("play") || 
                                    textLower.includes("matchmaking") ||
                                    textLower.includes("مطابقة")
                                  ) {
                                    toggleBot(false);
                                  } else if (btn.url && btn.url !== "#") {
                                    window.open(btn.url, "_blank");
                                  } else {
                                    sendMessageToBot(btn.text);
                                  }
                                }}
                                className="px-4 py-2 bg-[#203040] hover:bg-[#2B3F50] text-[#229ED9] text-xs font-bold rounded-lg border border-[#229ED9]/30 transition-all cursor-pointer"
                              >
                                {btn.text}
                              </button>
                            ))}
                          </div>
                        )}
                        <p className="text-[10px] text-gray-500 text-left">
                          {new Date(msg.timestamp).toLocaleTimeString("en-US", {
                            hour: "2-digit",
                            minute: "2-digit"
                          })}
                        </p>
                      </div>
                    </div>
                  ))
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Input box */}
              <form onSubmit={handleSend} className="bg-[#182533] p-3 border-t border-[#0E1621] flex items-center gap-2">
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder="Type a message or player tag..."
                  className="flex-1 bg-[#24313F] text-sm text-gray-100 rounded-full py-2.5 px-4 outline-none border border-transparent focus:border-[#229ED9]/50 transition-colors text-left placeholder-gray-500"
                />
                <button
                  type="submit"
                  disabled={!inputText.trim()}
                  className="p-2.5 bg-[#229ED9] hover:bg-[#1E8BC1] disabled:bg-gray-700 text-white rounded-full transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
