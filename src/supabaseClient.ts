/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createClient } from "@supabase/supabase-js";

// Fetch environment variables (with fallback for testing in sandbox)
const supabaseUrl = (import.meta as any).env?.VITE_SUPABASE_URL || "";
const supabaseAnonKey = (import.meta as any).env?.VITE_SUPABASE_ANON_KEY || "";

export const isSupabaseConfigured = !!(supabaseUrl && supabaseAnonKey);

// Guarded Supabase Client creation to avoid crashes during preview
export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

if (!isSupabaseConfigured) {
  console.log(
    "⚠️ Supabase is not fully configured. The app will run in robust local-memory simulation mode. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to connect your real database."
  );
}
