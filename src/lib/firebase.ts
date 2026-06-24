/// <reference types="vite/client" />

// ==========================================
// Fast Mobile - Clash Royale P2P Matchmaking
// Production Firebase Client SDK Configuration
// ==========================================

import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getDatabase } from "firebase/database";

// Safely bind Vite's environment variables for production deployment on Cloudflare Pages
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyAsXXXXXXXXXXXXXX_XXXXXXX",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "fast-mobile-p2p.firebaseapp.com",
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL || "https://fast-mobile-p2p-default-rtdb.firebaseio.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "fast-mobile-p2p",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "fast-mobile-p2p.appspot.com",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "98765432101",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:98765432101:web:xxxxxxxxxxxx"
};

// Initialize Firebase App
const app = initializeApp(firebaseConfig);

// Export Firestore and Realtime Database instances for P2P matchmaking queues and profiles
export const db = getFirestore(app);
export const rtdb = getDatabase(app);
