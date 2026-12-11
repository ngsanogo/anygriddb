/**
 * A passkey made in software, for tests: it answers a registration and a
 * sign-in as an authenticator does, signed with a key of its own (ES256),
 * and reports what the test asks of it: whether the person was verified,
 * the counter it has reached, and whether a forger signed in its place.
 */
import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  sign,
} from "node:crypto";
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { isoCBOR } from "@simplewebauthn/server/helpers";

/** The authenticator's flags: the person was there, was verified, and a key follows. */
const PRESENT = 0x01;
const VERIFIED = 0x04;
const ATTESTED = 0x40;

const encoded = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url");

const sha256 = (data: string | Uint8Array) =>
  createHash("sha256").update(data).digest();

function bigEndian(value: number, size: 2 | 4): Buffer {
  const bytes = Buffer.alloc(size);
  if (size === 2) bytes.writeUInt16BE(value);
  else bytes.writeUInt32BE(value);
  return bytes;
}

type Answer = {
  /** Whether the person was verified (a PIN, a fingerprint): yes unless said. */
  verified?: boolean;
  /** Signed with a key that is not the passkey's, as a forger would. */
  forged?: boolean;
};

/** How a registration vouches for its key: not at all, or signed by that key. */
type Attestation = "none" | "self";

export function softwarePasskey(origin: string) {
  const { privateKey, publicKey } = generateKeyPairSync("ec", {
    namedCurve: "P-256",
  });
  const forger = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey;
  const signed = (data: Buffer, answer: Answer) =>
    sign("sha256", data, answer.forged ? forger : privateKey);
  const jwk = publicKey.export({ format: "jwk" });
  const rawId = randomBytes(16);
  const id = encoded(rawId);
  const party = sha256(new URL(origin).hostname);
  const flags = (answer: Answer, extra = 0) =>
    Buffer.from([PRESENT | extra | (answer.verified === false ? 0 : VERIFIED)]);
  const clientData = (type: string, challenge: string) =>
    Buffer.from(
      JSON.stringify({ type, challenge, origin, crossOrigin: false }),
    );

  /** Its answer to a registration, with no attestation unless asked. */
  const register = (
    challenge: string,
    answer: Answer & { attestation?: Attestation } = {},
  ): RegistrationResponseJSON => {
    // The public key as COSE: EC2, ES256, P-256, then its two coordinates.
    const key = isoCBOR.encode(
      new Map<number, number | Uint8Array>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, Buffer.from(jwk.x ?? "", "base64url")],
        [-3, Buffer.from(jwk.y ?? "", "base64url")],
      ]),
    );
    const authenticatorData = Buffer.concat([
      party,
      flags(answer, ATTESTED),
      bigEndian(0, 4),
      Buffer.alloc(16),
      bigEndian(rawId.length, 2),
      rawId,
      key,
    ]);
    const data = clientData("webauthn.create", challenge);
    // A self attestation signs the authenticator's data and the client's
    // with the key it registers (ES256).
    const statement =
      answer.attestation === "self"
        ? new Map<string, number | Uint8Array>([
            ["alg", -7],
            [
              "sig",
              signed(Buffer.concat([authenticatorData, sha256(data)]), answer),
            ],
          ])
        : new Map<string, number | Uint8Array>();
    const attestation = isoCBOR.encode(
      new Map<string, string | Uint8Array | Map<string, number | Uint8Array>>([
        ["fmt", answer.attestation === "self" ? "packed" : "none"],
        ["attStmt", statement],
        ["authData", authenticatorData],
      ]),
    );
    return {
      id,
      rawId: id,
      type: "public-key",
      clientExtensionResults: {},
      response: {
        clientDataJSON: encoded(data),
        attestationObject: encoded(attestation),
        transports: ["internal"],
      },
    };
  };

  /** Its answer to a sign-in, at the counter it says. */
  const authenticate = (
    challenge: string,
    answer: Answer & { counter: number },
  ): AuthenticationResponseJSON => {
    const authenticatorData = Buffer.concat([
      party,
      flags(answer),
      bigEndian(answer.counter, 4),
    ]);
    const data = clientData("webauthn.get", challenge);
    const signature = signed(
      Buffer.concat([authenticatorData, sha256(data)]),
      answer,
    );
    return {
      id,
      rawId: id,
      type: "public-key",
      clientExtensionResults: {},
      response: {
        clientDataJSON: encoded(data),
        authenticatorData: encoded(authenticatorData),
        signature: encoded(signature),
      },
    };
  };

  return { id, register, authenticate };
}
