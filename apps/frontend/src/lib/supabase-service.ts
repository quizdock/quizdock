import { supabase } from './supabase';

export interface SupabaseQuiz {
  id: string;
  title: string;
  description?: string;
  created_by?: string;
  created_at?: string;
}

export interface SupabaseQuestion {
  id: string;
  quiz_id: string;
  prompt: string;
  options?: string[];
  correct_answer?: string;
  doctor_id?: string;
  created_at?: string;
}

export const supabaseService = {
  async getQuizzes(): Promise<SupabaseQuiz[]> {
    const { data, error } = await supabase
      .from('quizzes')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      console.error('Error fetching quizzes from Supabase:', error.message);
      return [];
    }
    return data || [];
  },

  async createQuiz(quiz: {
    title: string;
    description?: string;
    created_by?: string;
  }): Promise<SupabaseQuiz | null> {
    const { data, error } = await supabase.from('quizzes').insert([quiz]).select().single();
    if (error) {
      console.error('Error creating quiz in Supabase:', error.message);
      return null;
    }
    return data;
  },

  async getQuestions(quizId: string): Promise<SupabaseQuestion[]> {
    const { data, error } = await supabase.from('questions').select('*').eq('quiz_id', quizId);
    if (error) {
      console.error('Error fetching questions from Supabase:', error.message);
      return [];
    }
    return data || [];
  },

  async addQuestion(question: {
    quiz_id: string;
    prompt: string;
    options?: string[];
    correct_answer?: string;
    doctor_id?: string;
  }): Promise<SupabaseQuestion | null> {
    const { data, error } = await supabase.from('questions').insert([question]).select().single();
    if (error) {
      console.error('Error adding question to Supabase:', error.message);
      return null;
    }
    return data;
  },
};
