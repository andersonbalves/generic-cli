import {
  CliError,
  type HeadlessOutput,
  type RawCommandInput,
  type Result,
  err,
  ok,
} from '@generic-cli/api';
import type { PlatformContext } from '@generic-cli/platform-api';

export function executeShow(
  ctx: PlatformContext,
  rawInput: RawCommandInput,
): Result<HeadlessOutput, CliError> {
  const addonId = String(rawInput.args['addonId'] ?? '').trim();
  if (!addonId) {
    return err(CliError.validation('MISSING_ADDON_ID', 'Informe o <addonId>.'));
  }

  const viewRes = ctx.platform.settings.getAddonSettingsView(addonId);
  if (viewRes.isErr()) return err(viewRes.error);
  const view = viewRes.value;

  if (view.fields.length === 0) {
    return ok({
      data: view,
      message: `O addon "${addonId}" não declara campos configuráveis em configFields.`,
    });
  }

  return ok({
    data: view,
    message: `Configurações de "${addonId}" (segredos armazenados em secrets.yaml modo 0600):`,
    table: {
      columns: [
        { key: 'key', header: 'Campo' },
        { key: 'type', header: 'Tipo' },
        { key: 'value', header: 'Valor efetivo' },
        { key: 'secret', header: 'Segredo' },
        { key: 'description', header: 'Descrição' },
      ],
      rows: view.fields.map((f) => ({
        key: f.key,
        type: f.choices ? `${f.type} (${f.choices.join('|')})` : f.type,
        value:
          view.values[f.key] !== undefined ? String(view.values[f.key]) : '(não definido)',
        secret: f.secret ? 'sim' : 'não',
        description: f.description,
      })),
    },
  });
}

export function executeGet(
  ctx: PlatformContext,
  rawInput: RawCommandInput,
): Result<HeadlessOutput, CliError> {
  const addonId = String(rawInput.args['addonId'] ?? '').trim();
  const key = String(rawInput.args['key'] ?? '').trim();
  if (!addonId || !key) {
    return err(
      CliError.validation('MISSING_ARGUMENTS', 'Informe <addonId> e <key>.'),
    );
  }

  const viewRes = ctx.platform.settings.getAddonSettingsView(addonId);
  if (viewRes.isErr()) return err(viewRes.error);
  const view = viewRes.value;

  const field = view.fields.find((f) => f.key === key);
  if (!field) {
    return err(
      CliError.validation(
        'UNKNOWN_ADDON_CONFIG_KEY',
        `Campo "${key}" não existe em "${addonId}".`,
        {
          hint:
            view.fields.length > 0
              ? `Campos declarados: ${view.fields.map((f) => f.key).join(', ')}`
              : 'Este addon não declara campos em configFields.',
        },
      ),
    );
  }

  const value = view.values[key];
  return ok({
    data: { addonId, key, value, secret: Boolean(field.secret) },
    message: `${addonId}.${key} = ${value !== undefined ? String(value) : '(não definido)'}`,
  });
}

export function executeSet(
  ctx: PlatformContext,
  rawInput: RawCommandInput,
): Result<HeadlessOutput, CliError> {
  const addonId = String(rawInput.args['addonId'] ?? '').trim();
  const key = String(rawInput.args['key'] ?? '').trim();
  const rawValue = rawInput.args['value'];

  if (!addonId || !key || typeof rawValue !== 'string') {
    return err(
      CliError.validation(
        'MISSING_ARGUMENTS',
        'Informe <addonId>, <key> e <value>.',
      ),
    );
  }

  const updated = ctx.platform.settings.setAddonSetting(addonId, key, rawValue);
  if (updated.isErr()) return err(updated.error);

  const destination = updated.value.secret
    ? '~/.generic-cli/secrets.yaml (0600)'
    : '~/.generic-cli/config.yaml';

  return ok({
    data: updated.value,
    message: `✔ Configuração "${addonId}.${key}" atualizada para "${String(updated.value.value)}" em ${destination}.`,
  });
}
