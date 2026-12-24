import { X509Certificate, createPrivateKey, sign as signData } from 'node:crypto';
import fs from 'node:fs';
import db from '../db.js';
import { getOpenNotification, NOTIFICATION_TYPES, raiseNotification, resolveNotifications } from './notifications.js';

// Signs .rdp files the way rdpsign.exe does, with the certificate in RDP_SIGNING_CERT
// (PEM, followed by its chain) and the key in RDP_SIGNING_KEY (PEM). The format is not
// documented by Microsoft; it was described by https://github.com/nfedera/rdpsign.

const EXPIRY_NOTICE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const SUBJECT = 'rdp-signing';

// Settings covered by the signature: [prefix in the file, name in signscope], in rdpsign.exe order.
// Windows calls the file corrupted when one of these is in it but not signed.
const SIGNED_SETTINGS = [
  ['full address:s:', 'Full Address'],
  ['alternate full address:s:', 'Alternate Full Address'],
  ['promptcredentialonce:i:', 'PromptCredentialOnce'],
  ['alternate shell:s:', 'Alternate Shell'],
  ['remoteapplicationprogram:s:', 'RemoteApplicationProgram'],
  ['remoteapplicationmode:i:', 'RemoteApplicationMode'],
  ['remoteapplicationname:s:', 'RemoteApplicationName'],
  ['redirectdrives:i:', 'RedirectDrives'],
  ['redirectprinters:i:', 'RedirectPrinters'],
  ['redirectcomports:i:', 'RedirectCOMPorts'],
  ['redirectsmartcards:i:', 'RedirectSmartCards'],
  ['redirectposdevices:i:', 'RedirectPOSDevices'],
  ['redirectclipboard:i:', 'RedirectClipboard'],
  ['devicestoredirect:s:', 'DevicesToRedirect'],
  ['drivestoredirect:s:', 'DrivesToRedirect'],
  ['redirectwebauthn:i:', 'RedirectWebAuthn'], // newer than the description above
];

// --- DER encoding of a detached PKCS#7 signature without signed attributes ---

function derLength(length) {
  if (length < 128) return Buffer.from([length]);
  const hex = length.toString(16);
  const bytes = Buffer.from(hex.length % 2 ? `0${hex}` : hex, 'hex');
  return Buffer.concat([Buffer.from([0x80 | bytes.length]), bytes]);
}

function der(tag, ...parts) {
  const body = Buffer.concat(parts);
  return Buffer.concat([Buffer.from([tag]), derLength(body.length), body]);
}

// The elements directly inside a DER element.
function derChildren(buffer) {
  const header = (offset) => {
    const first = buffer[offset + 1];
    if (first < 128) return { size: 2, length: first };
    const count = first & 0x7f;
    return { size: 2 + count, length: buffer.readUIntBE(offset + 2, count) };
  };
  const outer = header(0);
  const children = [];
  for (let offset = outer.size; offset < outer.size + outer.length;) {
    const { size, length } = header(offset);
    children.push(buffer.subarray(offset, offset + size + length));
    offset += size + length;
  }
  return children;
}

const oid = (hex) => der(0x06, Buffer.from(hex, 'hex'));
const NULL = Buffer.from([0x05, 0x00]);
const VERSION_1 = Buffer.from([0x02, 0x01, 0x01]);
const PKCS7_DATA = oid('2a864886f70d010701');
const PKCS7_SIGNED_DATA = oid('2a864886f70d010702');
const SHA256 = der(0x30, oid('608648016503040201'), NULL);
const RSA = der(0x30, oid('2a864886f70d010101'), NULL);

/** Detached signature of `message` (DER). `certificates` starts with the signer. */
export function signDetached(message, certificates, key) {
  const tbs = derChildren(derChildren(certificates[0].raw)[0]);
  const serialIndex = tbs[0][0] === 0xa0 ? 1 : 0; // an optional version comes first
  const signerInfo = der(0x30,
    VERSION_1,
    der(0x30, tbs[serialIndex + 2], tbs[serialIndex]), // issuer and serial number
    SHA256,
    RSA,
    der(0x04, signData('sha256', message, key)));
  return der(0x30, PKCS7_SIGNED_DATA, der(0xa0, der(0x30,
    VERSION_1,
    der(0x31, SHA256),
    der(0x30, PKCS7_DATA),
    der(0xa0, ...certificates.map((certificate) => certificate.raw).sort(Buffer.compare)),
    der(0x31, signerInfo))));
}

// --- Certificate and key ---

// Reasons, never paths or file contents: they reach notifications and logs.
function loadSigner() {
  const certPath = process.env.RDP_SIGNING_CERT;
  const keyPath = process.env.RDP_SIGNING_KEY;
  if (!certPath || !keyPath) return { reason: 'not_configured' };
  let certificates;
  let key;
  try {
    const blocks = fs.readFileSync(certPath, 'utf8').match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) || [];
    certificates = blocks.map((block) => new X509Certificate(block));
  } catch {
    return { reason: 'certificate_unreadable' };
  }
  if (certificates.length === 0) return { reason: 'certificate_unreadable' };
  try {
    key = createPrivateKey(fs.readFileSync(keyPath));
  } catch {
    return { reason: 'key_unreadable' };
  }
  if (key.asymmetricKeyType !== 'rsa') return { reason: 'key_not_rsa' };
  const signer = certificates.find((certificate) => certificate.checkPrivateKey(key));
  if (!signer) return { reason: 'key_mismatch' };
  return { key, certificates: [signer, ...certificates.filter((certificate) => certificate !== signer)], expiresAt: new Date(signer.validTo) };
}

export function isRdpSigningAvailable() {
  return !loadSigner().reason;
}

/** The signed .rdp file for these setting lines, or null when signing is not available. */
export function signRdpFile(lines) {
  const signer = loadSigner();
  if (signer.reason) return null;
  const covered = SIGNED_SETTINGS.flatMap(([prefix, name]) => lines.filter((line) => line.startsWith(prefix)).map((line) => ({ line, name })));
  const scope = `signscope:s:${covered.map(({ name }) => name).join(',')}`;
  const message = Buffer.from([...covered.map(({ line }) => line), scope, '\0'].join('\r\n'), 'utf16le');
  const signature = signDetached(message, signer.certificates, signer.key);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x00010001, 0);
  header.writeUInt32LE(1, 4);
  header.writeUInt32LE(signature.length, 8);
  const content = [...lines, scope, `signature:s:${Buffer.concat([header, signature]).toString('base64')}`, ''].join('\r\n');
  return Buffer.from(`\ufeff${content}`, 'utf16le');
}

// Raised again (and shown as unread) only when something changed, not at every check.
function notifyOnce(type, severity, payload) {
  const open = getOpenNotification(type, SUBJECT);
  if (open && open.severity === severity && JSON.stringify(open.payload) === JSON.stringify(payload)) return;
  raiseNotification({ type, subjectKey: SUBJECT, severity, payload });
}

/** Tells owners when RDP apps cannot be opened, or the certificate is about to expire. */
export function checkRdpSigning(now = new Date()) {
  const { RDP_SIGNING_FAILED, RDP_CERTIFICATE_EXPIRING } = NOTIFICATION_TYPES;
  const signer = loadSigner();
  const inUse = Boolean(db.prepare("SELECT 1 FROM apps WHERE mode = 'rdp' AND is_active = 1").get());
  if (signer.reason && (inUse || signer.reason !== 'not_configured')) {
    notifyOnce(RDP_SIGNING_FAILED, 'critical', { reason: signer.reason });
  } else {
    resolveNotifications(RDP_SIGNING_FAILED, SUBJECT);
  }
  if (signer.expiresAt && signer.expiresAt.getTime() - now.getTime() < EXPIRY_NOTICE_DAYS * DAY_MS) {
    notifyOnce(RDP_CERTIFICATE_EXPIRING, signer.expiresAt <= now ? 'critical' : 'warning', { expiresAt: signer.expiresAt.toISOString() });
  } else {
    resolveNotifications(RDP_CERTIFICATE_EXPIRING, SUBJECT);
  }
}
