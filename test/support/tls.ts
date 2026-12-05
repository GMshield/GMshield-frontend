import { generateKeyPairSync, randomBytes, sign, X509Certificate } from 'node:crypto';

/**
 * A certificate for one test run, made here so that no key is ever committed: a P-256 key and an X.509 v3
 * certificate that signs itself, for `localhost` and `127.0.0.1`, valid for two days. It stands for the backend's
 * leaf and, being its own issuer, for the private authority a client must trust. Both in PEM.
 */
export type TestCertificate = { readonly key: string; readonly certificate: string };

/** One DER element: the tag, the length, the content. */
function der(tag: number, ...content: Buffer[]): Buffer {
  const body = Buffer.concat(content);
  let length: Buffer;
  if (body.length < 0x80) {
    length = Buffer.from([body.length]);
  } else if (body.length < 0x100) {
    length = Buffer.from([0x81, body.length]);
  } else {
    length = Buffer.from([0x82, body.length >> 8, body.length & 0xff]);
  }
  return Buffer.concat([Buffer.from([tag]), length, body]);
}

const sequence = (...content: Buffer[]) => der(0x30, ...content);
const objectId = (hex: string) => der(0x06, Buffer.from(hex, 'hex'));
const integer = (value: Buffer) => der(0x02, (value[0]! & 0x80) !== 0 ? Buffer.concat([Buffer.from([0]), value]) : value);
const octets = (content: Buffer) => der(0x04, content);
const TRUE = der(0x01, Buffer.from([0xff]));

/** UTCTime: `YYMMDDHHMMSSZ`. */
function time(date: Date): Buffer {
  const digits = date.toISOString().replace(/[-:T]/g, '').slice(2, 14);
  return der(0x17, Buffer.from(`${digits}Z`, 'ascii'));
}

export function makeTestCertificate(commonName = 'gmshield-backend'): TestCertificate {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const ecdsaWithSha256 = sequence(objectId('2a8648ce3d040302'));
  const name = sequence(der(0x31, sequence(objectId('550403'), der(0x0c, Buffer.from(commonName, 'utf8')))));
  const now = Date.now();
  const serial = randomBytes(16);
  serial[0] = (serial[0]! & 0x7f) | 0x01;
  const extensions = der(
    0xa3,
    sequence(
      // subjectAltName: DNS localhost, IP 127.0.0.1
      sequence(
        objectId('551d11'),
        octets(sequence(der(0x82, Buffer.from('localhost', 'ascii')), der(0x87, Buffer.from([127, 0, 0, 1])))),
      ),
      // basicConstraints, critical: an authority, since a client is given this certificate to trust
      sequence(objectId('551d13'), TRUE, octets(sequence(TRUE))),
    ),
  );
  const toBeSigned = sequence(
    der(0xa0, integer(Buffer.from([2]))),
    integer(serial),
    ecdsaWithSha256,
    name,
    sequence(time(new Date(now - 60 * 60 * 1000)), time(new Date(now + 2 * 24 * 60 * 60 * 1000))),
    name,
    publicKey.export({ type: 'spki', format: 'der' }),
    extensions,
  );
  const signature = sign('sha256', toBeSigned, privateKey);
  const certificate = sequence(toBeSigned, ecdsaWithSha256, der(0x03, Buffer.from([0]), signature));
  const pem = new X509Certificate(certificate).toString();
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(), certificate: pem };
}
