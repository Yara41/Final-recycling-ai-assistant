// Staff and company accounts: sign-in with a password or an email code, email-bound invites, the team list.
import { ApiError } from './errors.js';
import { getSupabase } from './supabase.js';

const KNOWN = ['invalid_invite', 'invalid_email', 'invalid_provider', 'insufficient_privilege'];

function fail(error) {
  const message = String(error?.message || 'Request failed');
  const code = KNOWN.find((k) => message.includes(k))
    || (/invalid login credentials/i.test(message) || error?.code === 'invalid_credentials' ? 'bad_password'
      : /token|otp|expired|invalid/i.test(message) ? 'bad_code' : /rate|too many|seconds/i.test(message) ? 'rate_limited' : 'request_failed');
  throw new ApiError(message, error?.status ?? 400, code);
}

const check = ({ data, error }) => { if (error) fail(error); return data; };

export async function sendCode(email, client = getSupabase()) {
  const { error } = await client.auth.signInWithOtp({ email: String(email).trim().toLowerCase(), options: { shouldCreateUser: true } });
  if (error) fail(error);
}

// Email and password: no email is sent, so it works however many times a day the team signs in.
export async function signInWithPassword(email, password, client = getSupabase()) {
  const { data, error } = await client.auth.signInWithPassword({ email: String(email).trim().toLowerCase(), password: String(password) });
  if (error) fail(error);
  return data.session;
}

export async function verifyCode(email, code, client = getSupabase()) {
  const { data, error } = await client.auth.verifyOtp({ email: String(email).trim().toLowerCase(), token: String(code).trim(), type: 'email' });
  if (error) fail(error);
  return data.session;
}

export async function redeemStaffInvite(client = getSupabase()) {
  return check(await client.rpc('redeem_staff_invite'));
}

export async function createStaffInvite({ email, role, providerId = null }, client = getSupabase()) {
  return check(await client.rpc('create_staff_invite', { p_email: email, p_role: role, p_provider: providerId }));
}

export async function listStaff(universityId, client = getSupabase()) {
  return check(await client.rpc('list_staff', { p_university: universityId })) ?? [];
}

export async function listInvites(universityId, client = getSupabase()) {
  return check(await client.rpc('list_invites', { p_university: universityId })) ?? [];
}

export async function listProviders(client = getSupabase()) {
  return check(await client.from('providers').select('id,name,contact_email,whatsapp,ack_hours,pickup_hours,active').order('created_at')) ?? [];
}

export async function addProvider({ name, email = null, whatsapp = null }, client = getSupabase()) {
  return check(await client.rpc('add_provider', { p_name: name, p_contact_email: email, p_whatsapp: whatsapp }));
}

// The signed-in staff member's profile, with the university and company names.
export async function getStaffProfile(client = getSupabase()) {
  return check(await client
    .from('profiles')
    .select('role,university_id,provider_id,universities(id,name,public_demo),providers(name)')
    .maybeSingle()) ?? null;
}
