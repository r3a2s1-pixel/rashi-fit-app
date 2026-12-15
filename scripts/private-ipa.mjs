// Only the public recipient travels with the source. No Apple signing keys are involved.
import { spawnSync } from "node:child_process";
import {
  constants, createCipheriv, createDecipheriv, createHash, createPrivateKey, createPublicKey,
  generateKeyPairSync, privateDecrypt, publicEncrypt, randomBytes,
} from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const recipient = new URL("./rashfit-ios.pub", import.meta.url);
const magic = Buffer.from("RashFit:IPA:v1\0");
const rsaBits = 3072;
const oaep = { padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" };
const nonceSize = 12;
const tagSize = 16;
const headerSize = magic.length + nonceSize + rsaBits / 8;

function windows(command, input, env = {}) {
  if (process.platform !== "win32") throw new Error("Open the download on your original Windows PC.");
  const shell = join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const result = spawnSync(shell, [
    "-NoProfile", "-NonInteractive", "-Command", "$ErrorActionPreference='Stop'; " + command,
  ], { input, windowsHide: true, maxBuffer: 256 * 1024 * 1024, env: { ...process.env, ...env } });
  if (result.status !== 0 || !result.stdout.length) throw new Error("Windows could not process the file.");
  return result.stdout;
}

// DPAPI receives bytes only through a private pipe. Never log key material, even on failure.
function dpapi(bytes, protect) {
  return windows(
    "Add-Type -AssemblyName System.Security; " +
    "$data = [IO.MemoryStream]::new(); [Console]::OpenStandardInput().CopyTo($data); " +
    "$result = [Security.Cryptography.ProtectedData]::" + (protect ? "Protect" : "Unprotect") +
    "($data.ToArray(), $null, [Security.Cryptography.DataProtectionScope]::CurrentUser); " +
    "[Console]::OpenStandardOutput().Write($result, 0, $result.Length)", bytes);
}

function localKey(setup = false) {
  if (process.platform !== "win32" || !process.env.LOCALAPPDATA) {
    throw new Error("The decryption key belongs to your Windows user account.");
  }
  const file = join(process.env.LOCALAPPDATA, "RashFit", "ipa-v1.dpapi");
  if (!existsSync(file) && setup && !existsSync(recipient)) {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: rsaBits });
    const der = privateKey.export({ format: "der", type: "pkcs8" });
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, dpapi(der, true), { flag: "wx" });
    } finally {
      der.fill(0);
    }
  }
  if (!existsSync(file)) throw new Error("Use the original Windows account and PC that set up RashFit.");
  const der = dpapi(readFileSync(file), false);
  try {
    return createPrivateKey({ key: der, type: "pkcs8", format: "der" });
  } finally {
    der.fill(0);
  }
}

function initialize() {
  const key = createPublicKey(localKey(true));
  if (!existsSync(recipient)) {
    writeFileSync(recipient, key.export({ format: "pem", type: "spki" }), { flag: "wx" });
  }
  if (!key.equals(createPublicKey(readFileSync(recipient)))) {
    throw new Error("The existing recipient differs from this PC. No keys were replaced.");
  }
  console.log("RashFit recipient matches the Windows-protected decryption key.");
}

function seal(ipa) {
  const key = createPublicKey(readFileSync(recipient));
  if (key.asymmetricKeyType !== "rsa" || key.asymmetricKeyDetails.modulusLength !== rsaBits) {
    throw new Error("Invalid RashFit public recipient.");
  }
  const secret = randomBytes(32);
  const nonce = randomBytes(nonceSize);
  const header = Buffer.concat([magic, nonce, publicEncrypt({ key, ...oaep }, secret)]);
  const cipher = createCipheriv("aes-256-gcm", secret, nonce);
  secret.fill(0);
  cipher.setAAD(header);
  return Buffer.concat([header, cipher.update(ipa), cipher.final(), cipher.getAuthTag()]);
}

function open(envelope) {
  if (envelope.length <= headerSize + tagSize || !envelope.subarray(0, magic.length).equals(magic)) {
    throw new Error("Choose a RashFit.ipa.sealed download or its GitHub artifact ZIP.");
  }
  const nonce = envelope.subarray(magic.length, magic.length + nonceSize);
  const wrapped = envelope.subarray(magic.length + nonceSize, headerSize);
  const key = localKey();
  try {
    const secret = privateDecrypt({ key, ...oaep }, wrapped);
    const cipher = createDecipheriv("aes-256-gcm", secret, nonce, { authTagLength: tagSize });
    secret.fill(0);
    cipher.setAAD(envelope.subarray(0, headerSize));
    cipher.setAuthTag(envelope.subarray(-tagSize));
    // No plaintext reaches disk unless the entire file authenticates.
    return Buffer.concat([cipher.update(envelope.subarray(headerSize, -tagSize)), cipher.final()]);
  } catch {
    throw new Error("Cannot verify this download. Check the Windows account and download again.");
  }
}

function download(input) {
  if (!/\.zip$/i.test(input)) return readFileSync(input);
  // Read just the expected entry from the Actions ZIP, without extracting arbitrary paths.
  return windows(
    "Add-Type -AssemblyName System.IO.Compression.FileSystem; " +
    "$zip = [IO.Compression.ZipFile]::OpenRead($env:RASHFIT_ARCHIVE); " +
    "$items = @($zip.Entries | Where-Object { $_.Name -ceq 'RashFit.ipa.sealed' }); " +
    "if ($items.Count -ne 1 -or $items[0].Length -gt 256MB) { exit 1 }; " +
    "$items[0].Open().CopyTo([Console]::OpenStandardOutput()); $zip.Dispose()",
    undefined, { RASHFIT_ARCHIVE: resolve(input) });
}

function main([action, input, output]) {
  if (action === "init" && !input) return initialize();
  if (!["seal", "open"].includes(action) || !input || !output) {
    throw new Error("Usage: node scripts/private-ipa.mjs seal|open INPUT OUTPUT");
  }
  if (existsSync(output)) throw new Error("Move the previous output file first to keep both copies.");
  const data = action === "seal" ? seal(readFileSync(input)) : open(download(input));
  writeFileSync(output, data, { flag: "wx" });
  console.log("Saved " + output);
  if (action === "open") console.log("SHA-256 " + createHash("sha256").update(data).digest("hex"));
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
