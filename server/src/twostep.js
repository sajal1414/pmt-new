// 2-step verification with an authenticator app (Google Authenticator, Microsoft Authenticator, Authy…).
// Standard TOTP (RFC 6238): 6 digits, a new code every 30 seconds, HMAC-SHA1. Built on Node's crypto only.
import crypto from 'node:crypto';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32(buf) {
  let bits = 0, val = 0, out = '';
  for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
function unbase32(s) {
  let bits = 0, val = 0; const out = [];
  for (const ch of String(s).toUpperCase().replace(/[^A-Z2-7]/g, '')) { val = (val << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
function hotp(key, counter) {
  const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', key).update(b).digest(), o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}

/** A new random secret (160 bits, base32), the key the authenticator app keeps. */
export const newSecret = () => base32(crypto.randomBytes(20));
/** The secret in groups of four, for typing into an app by hand. */
export const groupKey = (s) => s.match(/.{1,4}/g).join(' ');
/** The link the QR code holds. */
export const otpauthUri = (secret, account, issuer) =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

/** The 30-second step a code belongs to (the current one, or one either side for clock drift), or -1 if it's wrong. */
export function codeStep(secret, code, now = Date.now()) {
  const c = String(code || '').replace(/\D/g, '');
  if (c.length !== 6) return -1;
  const key = unbase32(secret), t = Math.floor(now / 30e3);
  for (const d of [0, -1, 1]) if (crypto.timingSafeEqual(Buffer.from(hotp(key, t + d)), Buffer.from(c))) return t + d;
  return -1;
}
export const codeAt = (secret, now = Date.now()) => hotp(unbase32(secret), Math.floor(now / 30e3)); // for tests

/** Ten one-time backup codes like "7F3A-91C2". */
export const newBackupCodes = () => Array.from({ length: 10 }, () => { const s = crypto.randomBytes(4).toString('hex').toUpperCase(); return `${s.slice(0, 4)}-${s.slice(4)}`; });

/**
 * Encryption for the app secrets kept in the data (AES-256-GCM) and keyed hashes for backup codes,
 * both from the server secret. If that secret changes, everyone's 2-step has to be reset by an admin.
 */
export function twoStepKeys(serverSecret) {
  const key = crypto.createHash('sha256').update('hazdemy-2step:' + serverSecret).digest();
  return {
    seal(text) {
      const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv);
      const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]);
      return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64url')).join('.');
    },
    open(sealed) {
      try {
        const [iv, tag, enc] = String(sealed).split('.').map((x) => Buffer.from(x, 'base64url'));
        const d = crypto.createDecipheriv('aes-256-gcm', key, iv); d.setAuthTag(tag);
        return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
      } catch { return null; }
    },
    backupHash: (code) => crypto.createHmac('sha256', key).update(String(code).toUpperCase().replace(/[^A-F0-9]/g, '')).digest('hex')
  };
}
