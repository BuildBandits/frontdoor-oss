// A self-signed certificate made with node:crypto only, so no key is kept in the repository.
import { generateKeyPairSync, sign } from 'node:crypto';

function der(tag, ...parts) {
  const body = Buffer.concat(parts);
  const length = body.length < 128 ? [body.length] : body.length < 256 ? [0x81, body.length] : [0x82, body.length >> 8, body.length & 255];
  return Buffer.concat([Buffer.from([tag, ...length]), body]);
}

const RSA_SHA256 = der(0x30, der(0x06, Buffer.from('2a864886f70d01010b', 'hex')), Buffer.from([5, 0]));
const time = (date) => der(0x17, Buffer.from(`${date.toISOString().replace(/[-:T]/g, '').slice(2, 14)}Z`));

export function createCertificate({ name = 'Contoso RDP Test', notAfter = new Date(Date.now() + 365 * 24 * 3600 * 1000), serial = 7 } = {}) {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const subject = der(0x30, der(0x31, der(0x30, der(0x06, Buffer.from('550403', 'hex')), der(0x0c, Buffer.from(name)))));
  const body = der(0x30,
    der(0xa0, der(0x02, Buffer.from([2]))),
    der(0x02, Buffer.from([serial])),
    RSA_SHA256,
    subject,
    der(0x30, time(new Date('2025-01-01')), time(notAfter)),
    subject,
    publicKey.export({ type: 'spki', format: 'der' }));
  const certificate = der(0x30, body, RSA_SHA256, der(0x03, Buffer.from([0]), sign('sha256', body, privateKey)));
  const pem = `-----BEGIN CERTIFICATE-----\n${certificate.toString('base64').replace(/.{64}/g, '$&\n')}\n-----END CERTIFICATE-----\n`;
  return { cert: pem, raw: certificate, key: privateKey.export({ type: 'pkcs8', format: 'pem' }), publicKey };
}
