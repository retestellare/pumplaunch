// Web push alerts for the devices that accepted notifications.
//
// The app asks the phone for permission, saves the accepted device here, and
// this function sends to exactly those devices. Called by the "Launch Push"
// workflow right after a new token is listed, and by admins for a test alert.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import webpush from 'npm:web-push@3.6.7';
import { proofIsValid } from '../../shared/walletProof.ts';

// A Worker holds six connections at once, so sends go out in small batches.
const BATCH = 6;
const SUBJECT = 'mailto:support@pumplaunch.app';
const ICON =
  'https://media.base44.com/images/public/6aa9bbacb0994d71286ed596/4b2b32c66_logo.png';

const reply = (body, status = 200) => Response.json(body, { status });

// One signing key pair for the whole app, created on first use and kept.
async function vapidKeys(base44) {
  const page = await base44.asServiceRole.entities.PushConfig.filter({}, { sort: 'created_date', limit: 1 });
  const row = page?.items?.[0];
  if (row?.public_key && row?.private_key) return row;
  const keys = webpush.generateVAPIDKeys();
  return await base44.asServiceRole.entities.PushConfig.create({
    public_key: keys.publicKey,
    private_key: keys.privateKey,
  });
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || 'send');

    // The phone needs the public key before it can subscribe.
    if (action === 'public_key') {
      const keys = await vapidKeys(base44);
      return reply({ public_key: keys.public_key });
    }

    // A device the user just allowed. Re-subscribing the same device refreshes
    // its keys instead of adding a duplicate.
    if (action === 'subscribe') {
      const subscription = body.subscription || {};
      const endpoint = String(subscription.endpoint || '').trim();
      const p256dh = String(subscription.keys?.p256dh || '').trim();
      const auth = String(subscription.keys?.auth || '').trim();
      if (!/^https:\/\//.test(endpoint) || !p256dh || !auth) {
        return reply({ error: 'A valid push subscription is required' }, 400);
      }

      // A device is saved for the wallet that owns it, so the wallet must prove it
      // is held by the caller: otherwise anyone could register a phone, attribute
      // it to another wallet, or overwrite a saved subscription's keys.
      const wallet = String(body.wallet_address || '').trim();
      if (!proofIsValid(wallet, body.proof, 'push')) {
        return reply({ error: 'Connect a wallet and sign to turn on alerts.' }, 401);
      }

      const device = {
        endpoint: endpoint.slice(0, 1000),
        p256dh,
        auth,
        active: true,
        accepted_at: new Date().toISOString(),
        user_agent: String(body.user_agent || '').slice(0, 300),
        wallet_address: wallet.slice(0, 100),
      };

      const page = await base44.asServiceRole.entities.PushDevice.filter({ endpoint: device.endpoint }, { limit: 1 });
      const existing = page?.items?.[0];
      if (existing) {
        // Refreshing a device is the business of the wallet it was saved for.
        if (existing.wallet_address && existing.wallet_address !== wallet) {
          return reply({ error: 'This device is registered to another wallet.' }, 403);
        }
        await base44.asServiceRole.entities.PushDevice.update(existing.id, device);
        return reply({ saved: true, device_id: existing.id });
      }
      const created = await base44.asServiceRole.entities.PushDevice.create(device);
      return reply({ saved: true, device_id: created.id });
    }

    // The user turned alerts off on this device.
    if (action === 'unsubscribe') {
      const endpoint = String(body.endpoint || '').trim();
      if (!endpoint) return reply({ error: 'endpoint is required' }, 400);
      // Turning a device off speaks for its wallet, so it is signed like turning
      // it on, and only that wallet's own device is switched off.
      const wallet = String(body.wallet_address || '').trim();
      if (!proofIsValid(wallet, body.proof, 'push')) {
        return reply({ error: 'Connect a wallet and sign to turn off alerts.' }, 401);
      }
      await base44.asServiceRole.entities.PushDevice.updateMany(
        { endpoint, wallet_address: wallet },
        { $set: { active: false } }
      );
      return reply({ saved: true });
    }

    const title = String(body.title || '').trim();
    const content = String(body.content || '').trim();
    if (!title || !content) {
      return reply({ error: 'title and content are required' }, 400);
    }

    // Broadcasting to every accepted device is an admin operation. The launch
    // workflow calls this as an app admin and the dashboard test alert as a
    // signed-in admin; a request with no session at all is refused exactly like a
    // signed-in non-admin, so nobody can push to the app's users anonymously.
    const user = await base44.auth
      .me()
      .catch((error) => (error.status === 401 ? null : Promise.reject(error)));
    if (!user) {
      return reply({ error: 'Unauthorized' }, 401);
    }
    if (user.role !== 'admin') {
      return reply({ error: 'Forbidden' }, 403);
    }

    const keys = await vapidKeys(base44);
    webpush.setVapidDetails(SUBJECT, keys.public_key, keys.private_key);

    const query = body.test && body.endpoint ? { endpoint: String(body.endpoint) } : { active: true };
    const page = await base44.asServiceRole.entities.PushDevice.filter(query, { sort: '-created_date', limit: 200 });
    const devices = (page?.items || []).slice(0, body.test ? 1 : 200);

    if (devices.length === 0) {
      return reply({ recipients: 0, sent: 0, failed: 0, errors: [], note: 'No device has accepted alerts yet' });
    }

    const payload = JSON.stringify({
      title,
      body: content,
      url: body.action_url ? String(body.action_url) : '/',
      icon: ICON,
    });

    let sent = 0;
    const failures = [];
    const dead = [];

    for (let i = 0; i < devices.length; i += BATCH) {
      const batch = devices.slice(i, i + BATCH);
      const results = await Promise.allSettled(
        batch.map((device) =>
          webpush.sendNotification(
            { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
            payload,
            { TTL: 86400, urgency: 'high' }
          )
        )
      );
      results.forEach((result, index) => {
        const device = batch[index];
        if (result.status === 'fulfilled') {
          sent += 1;
        } else {
          const status = result.reason?.statusCode;
          // A phone that uninstalled or revoked the subscription is switched off.
          if (status === 404 || status === 410) dead.push(device.id);
          failures.push({
            device_id: device.id,
            status: status || null,
            error: result.reason?.message || String(result.reason),
          });
        }
      });
    }

    if (dead.length) {
      await base44.asServiceRole.entities.PushDevice.updateMany({ id: { $in: dead } }, { $set: { active: false } });
    }

    return reply({
      recipients: devices.length,
      sent,
      failed: failures.length,
      errors: failures.slice(0, 3),
    });
  } catch (error) {
    return reply({ error: error.message }, 500);
  }
}