// Phone alerts: the browser asks the user, and the accepted device is saved on
// the server so alerts go only to phones that said yes.
import { base44 } from '@/api/base44Client';

const SW_URL = '/push-sw.js';

export function pushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function pushPermission() {
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission;
}

function keyBytes(base64) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(padded);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

async function registerWorker() {
  const reg = await navigator.serviceWorker.register(SW_URL, { scope: '/' });
  await navigator.serviceWorker.ready;
  return reg;
}

export async function currentSubscription() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration(SW_URL);
  if (!reg) return null;
  return reg.pushManager.getSubscription();
}

export async function enablePush(walletAddress) {
  if (!pushSupported()) throw new Error('This browser cannot receive alerts.');

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Alerts stay off until you allow notifications in your browser.');
  }

  const { data } = await base44.functions.invoke('pushNotify', { action: 'public_key' });
  if (!data?.public_key) throw new Error('Alerts are unavailable right now.');

  const reg = await registerWorker();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(data.public_key),
      });
    } catch (err) {
      // iPhone only allows alerts once the app sits on the home screen.
      if (/iPhone|iPad|iPod/.test(navigator.userAgent)) {
        throw new Error('On iPhone, add the app to your home screen first, then turn alerts on.');
      }
      throw err;
    }
  }

  const json = sub.toJSON();
  const saved = await base44.functions.invoke('pushNotify', {
    action: 'subscribe',
    subscription: { endpoint: json.endpoint, keys: json.keys },
    wallet_address: walletAddress || '',
    user_agent: navigator.userAgent,
  });
  if (saved.data?.error) throw new Error(saved.data.error);

  return sub;
}

// Turning alerts off stops the server targeting this phone, then drops the
// browser subscription.
export async function disablePush() {
  const sub = await currentSubscription();
  if (!sub) return;
  await base44.functions.invoke('pushNotify', { action: 'unsubscribe', endpoint: sub.endpoint });
  await sub.unsubscribe();
}