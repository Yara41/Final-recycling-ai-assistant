// Conversation history stored on the server (RLS: users only see their own).
import { getSupabase } from './supabase.js';
import { ApiError } from './errors.js';

export async function listConversations(client = getSupabase()) {
  const { data, error } = await client
    .from('conversations')
    .select('id,title,updated_at')
    .order('updated_at', { ascending: false })
    .limit(30);
  if (error) throw new ApiError(error.message, 400, 'request_failed');
  return data ?? [];
}

// What the agent stores for a photo sent without text (supabase/functions/agent/handler.ts).
const PHOTO_PLACEHOLDERS = ['[صورة]', '[photo]'];

export async function loadMessages(conversationId, client = getSupabase()) {
  const { data, error } = await client
    .from('messages')
    .select('id,role,content,actions,created_at')
    .eq('conversation_id', conversationId)
    .order('id', { ascending: true })
    .limit(200);
  if (error) throw new ApiError(error.message, 400, 'request_failed');
  return (data ?? []).map((m) => {
    const role = m.role === 'assistant' ? 'ai' : 'user';
    // Photos are not stored: a photo sent without text is saved as this placeholder and shown as a photo chip.
    const photo = role === 'user' && PHOTO_PLACEHOLDERS.includes(m.content);
    return {
      id: m.id,
      role,
      text: photo ? '' : m.content,
      photo,
      createdAt: m.created_at ?? null,
      actions: Array.isArray(m.actions) ? m.actions : [],
    };
  });
}
