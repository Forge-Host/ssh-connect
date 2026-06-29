import {
  randomBytes,
  scryptSync,
  createCipheriv,
  createDecipheriv,
  timingSafeEqual
} from 'node:crypto'

/**
 * Format der verschlüsselten Datei: ein JSON-Objekt mit Base64-Feldern.
 * Der Klartext ist ein beliebiger UTF-8-String (bei uns JSON der Verbindungen).
 */
export interface EncryptedBlob {
  v: 1
  salt: string
  iv: string
  authTag: string
  ciphertext: string
}

const KEY_LEN = 32 // AES-256
const SALT_LEN = 16
const IV_LEN = 12 // GCM empfiehlt 96 Bit
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 }

function deriveKey(masterPassword: string, salt: Buffer): Buffer {
  return scryptSync(masterPassword, salt, KEY_LEN, SCRYPT_PARAMS)
}

/** Verschlüsselt einen Klartext-String mit dem Master-Passwort. */
export function encrypt(plaintext: string, masterPassword: string): EncryptedBlob {
  const salt = randomBytes(SALT_LEN)
  const iv = randomBytes(IV_LEN)
  const key = deriveKey(masterPassword, salt)

  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final()
  ])
  const authTag = cipher.getAuthTag()

  return {
    v: 1,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: ciphertext.toString('base64')
  }
}

/**
 * Entschlüsselt einen Blob. Wirft bei falschem Passwort oder manipulierten
 * Daten (GCM-AuthTag schlägt fehl) einen Fehler.
 */
export function decrypt(blob: EncryptedBlob, masterPassword: string): string {
  const salt = Buffer.from(blob.salt, 'base64')
  const iv = Buffer.from(blob.iv, 'base64')
  const authTag = Buffer.from(blob.authTag, 'base64')
  const ciphertext = Buffer.from(blob.ciphertext, 'base64')

  const key = deriveKey(masterPassword, salt)
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(authTag)

  const plaintext = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final()
  ])
  return plaintext.toString('utf8')
}

/** Konstantzeit-Vergleich zweier Strings (für evtl. spätere Nutzung). */
export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a)
  const bb = Buffer.from(b)
  if (ba.length !== bb.length) return false
  return timingSafeEqual(ba, bb)
}
