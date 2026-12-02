/**
 * Capability model for plugins (apiVersion 3).
 *
 * Plugins *declare* what they need in their manifest; the host decides what is
 * *granted* based on trust tier, install origin and user confirmation.
 *
 * Cooperative model: this is a consent + audit guard, not a sandbox.
 */
export interface PluginPermissions {
  /**
   * Requests access to the corporate session via the auth broker.
   * The plugin never sees the raw credential — the host injects it.
   */
  readonly auth?: boolean;
  /**
   * Allow-list of environment variable names the plugin may read via
   * `ctx.config.getEnv()`. Any other key resolves to `undefined`.
   */
  readonly env?: readonly string[];
}

/**
 * What the host actually granted to a plugin for this run (declared ∩ granted ∩ policy).
 */
export interface GrantedPermissions {
  readonly auth: boolean;
  readonly env: readonly string[];
}
