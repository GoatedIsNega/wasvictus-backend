import { randomBytes, publicEncrypt, constants, createCipheriv } from "node:crypto";

const payuPublicKey =
  "-----BEGIN PUBLIC KEY-----MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAtORWHpUsItXPVSB2ZXxmo/BFChyR+Zrnfl8NOJQe42/Q7hZfsxlwc29bo9R4yUkK9+5XUAXXvpWsurx4n7Ve4JcDvj/ipXcR9+ZRPDaQ9oBmQ8iAF2lcG5pVEIPv7iW0m8pk5Ra/s3elZuUIW0y1TOBwy9PCBGrtvUe9c/TkZPv4E3xFZB8y6AvMtUnwzOAJDIKeEs1AbMSnH8s8vNlTu1mXiNzlHOlWwUVlMk5n+p0O3zAseU0jshmnY2SH0nfzr9hX44sQOG5FG1YQvAQoi9rQ1Ac91IiXH0wxJfWdzL6npHtoODJZwApyLJW8+BCfP+0nDVUiGbIBpfWIdfO36wIDAQAB-----END PUBLIC KEY-----";

function normalizePem(key: string): string {
  const body = key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const lines = body.match(/.{1,64}/g) ?? [];
  return `-----BEGIN PUBLIC KEY-----\n${lines.join("\n")}\n-----END PUBLIC KEY-----`;
}

type EncryptedPayuBody = {
  readonly encryptedBody: string;
  readonly encryptionKey: string;
};

function encryptPayuPayload(payload: unknown): EncryptedPayuBody {
  const aesKey = randomBytes(32);
  const aesKeyB64 = aesKey.toString("base64");
  const encryptionKey = publicEncrypt(
    { key: normalizePem(payuPublicKey), padding: constants.RSA_PKCS1_PADDING },
    Buffer.from(aesKeyB64, "utf8"),
  ).toString("base64");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", aesKey, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const encryptedBody = Buffer.concat([iv, encrypted, authTag]).toString("base64");
  return { encryptedBody, encryptionKey };
}

export { encryptPayuPayload };
export type { EncryptedPayuBody };