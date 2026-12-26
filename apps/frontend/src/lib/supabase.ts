import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://hhjnihgxxitjdewwlsqd.supabase.co';
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_PmtYcVpFcIS5bjVnnojOpQ_xM8NboY7';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
