import type { AuthPort } from './auth-port.js';
import type { ConfigPort, TrustTier } from './config-port.js';
import type { LoggerPort } from './logger-port.js';
import type { TelemetryPort } from './telemetry-port.js';

export interface PluginContext {
  readonly pluginId: string;
  readonly trustTier: TrustTier;
  readonly auth: AuthPort;
  readonly logger: LoggerPort;
  readonly telemetry: TelemetryPort;
  readonly config: ConfigPort;
}
