import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';
import { CliError, type Result, err, ok } from '@generic-cli/api';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';

function atomicWriteSecrets(filePath: string, content: string): Result<void, CliError> {
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  try {
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(tmpPath, content, { encoding: 'utf8', mode: 0o600 });
    try {
      chmodSync(tmpPath, 0o600);
    } catch {
      // Ignore chmod failures on filesystems that don't support POSIX modes
    }
    renameSync(tmpPath, filePath);
    return ok(undefined);
  } catch (cause) {
    try {
      if (existsSync(tmpPath)) unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    return err(
      CliError.internal(
        'SECRETS_WRITE_FAILED',
        `Não foi possível gravar segredos em "${filePath}".`,
        { cause },
      ),
    );
  }
}

/**
 * File-backed secret store (`~/.generic-cli/secrets.yaml`, mode 0600) keeping
 * addon config fields marked `secret: true` strictly out of `config.yaml`.
 */
export class AddonSecretsStore {
  readonly secretsPath: string;
  private data: Record<string, Record<string, string>> = {};

  constructor(secretsPath: string) {
    this.secretsPath = secretsPath;
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    if (!existsSync(this.secretsPath)) {
      this.data = {};
      return;
    }
    try {
      const parsed: unknown = parseYaml(readFileSync(this.secretsPath, 'utf8'));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        this.data = {};
        return;
      }
      const next: Record<string, Record<string, string>> = {};
      for (const [addonId, bucket] of Object.entries(parsed as Record<string, unknown>)) {
        if (!bucket || typeof bucket !== 'object' || Array.isArray(bucket)) continue;
        const clean: Record<string, string> = {};
        for (const [k, v] of Object.entries(bucket as Record<string, unknown>)) {
          if (typeof v === 'string') clean[k] = v;
        }
        next[addonId] = clean;
      }
      this.data = next;
    } catch {
      this.data = {};
    }
  }

  getAddonSecrets(addonId: string): Readonly<Record<string, string>> {
    const bucket = this.data[addonId];
    return bucket ? { ...bucket } : {};
  }

  setAddonSecret(addonId: string, key: string, value: string): Result<void, CliError> {
    const currentBucket = this.data[addonId];
    const nextBucket: Record<string, string> = currentBucket
      ? { ...currentBucket, [key]: value }
      : { [key]: value };
    const next: Record<string, Record<string, string>> = {
      ...this.data,
      [addonId]: nextBucket,
    };
    const header =
      '# Generic CLI Addon Secrets (mode 0600 — never commit or share)\n';
    const saved = atomicWriteSecrets(this.secretsPath, `${header}${stringifyYaml(next)}`);
    if (saved.isErr()) return err(saved.error);
    this.data = next;
    return ok(undefined);
  }
}
