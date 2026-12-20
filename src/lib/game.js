// Sorting game data: answers, the player's baseline and re-test, the faculty ranking and the week's campaign.
import { ApiError } from './errors.js';
import { getSupabase } from './supabase.js';

function check({ data, error }) {
  if (error) throw new ApiError(error.message, 400, 'request_failed');
  return data;
}

export async function recordAnswer({ itemId, category, chosenBin, correct, mode }, client = getSupabase()) {
  return check(await client.rpc('record_game_answer', {
    p_item: itemId, p_category: category, p_chosen_bin: chosenBin, p_correct: correct, p_mode: mode,
  }));
}

export async function getProgress(client = getSupabase()) {
  return check(await client.rpc('my_game_progress'));
}

export async function getRanking(universityId, client = getSupabase()) {
  return check(await client.rpc('game_ranking', { p_university: universityId })) ?? [];
}

export async function getCampaign(client = getSupabase()) {
  return check(await client.rpc('current_campaign'));
}

export async function listCampaigns(client = getSupabase()) {
  return check(await client
    .from('campaigns')
    .select('id,focus_category,focus_items,message_ar,message_en,baseline_error_rate,result_error_rate,verdict_ar,week_start,closed_at')
    .order('created_at', { ascending: false })
    .limit(20)) ?? [];
}
