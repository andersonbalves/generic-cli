import type { AuthPort } from './auth-port.js';
import type { ConfigPort, TrustTier } from './config-port.js';
import type { LoggerPort } from './logger-port.js';
import type { GrantedPermissions } from './addon-permissions.js';
import type { TelemetryPort } from './telemetry-port.js';

export interface AddonContext {
  readonly addonId: string;
  readonly trustTier: TrustTier;
  readonly permissions: GrantedPermissions;
  /** Denied unless the `auth` capability was granted (broker — no raw credential). */
  readonly auth: AuthPort;
  readonly logger: LoggerPort;
  readonly telemetry: TelemetryPort;
  readonly config: ConfigPort;
}
