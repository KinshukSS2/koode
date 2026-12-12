// Sends notifications through Expo's push service. The text says who and what
// happened, but never a chat message, phone number or flight.
const URL = 'https://exp.host/--/api/v2/push/send';

// Returns the tokens that no longer work, so they can be forgotten.
export async function sendPush(tokens, { title, body }) {
  const r = await fetch(URL, {
    method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, signal: AbortSignal.timeout(8000),
    body: JSON.stringify(tokens.map((to) => ({ to, title, body, sound: 'default', priority: 'high', channelId: 'rides' }))),
  });
  if (!r.ok) throw new Error(`Push service answered ${r.status}`);
  const { data } = await r.json();
  return tokens.filter((_, i) => data?.[i]?.details?.error === 'DeviceNotRegistered');
}
