import type { TuiViewProps } from '@generic-cli/api';
import {
  Badge,
  KeyHintBar,
  Panel,
  Row,
  SelectList,
  Spinner,
  Stack,
  StatusAlert,
  Text,
  TextInput,
  useCancelableAction,
  useKeymap,
  useKeyboard,
} from '@generic-cli/components';
import React, { useEffect, useMemo, useState } from 'react';
import {
  type ScaffoldCreatedResult,
  execute as runScaffoldHeadless,
} from '../commands/init-addon.js';
import { introspectLiveSdkVersions } from '../scaffold/introspect-sdk-versions.js';
import {
  COMMAND_PATH_PATTERN,
  deriveAddonSlug,
  PACKAGE_NAME_PATTERN,
  toPascalCase,
} from '../scaffold/scaffold-schema.js';

type WizardStep =
  | 'packageName'
  | 'displayName'
  | 'description'
  | 'commandPath'
  | 'uiMode'
  | 'targetDir';

const STEP_ORDER: readonly WizardStep[] = [
  'packageName',
  'displayName',
  'description',
  'commandPath',
  'uiMode',
  'targetDir',
];

export function View({ ctx, onExit }: TuiViewProps): React.ReactElement {
  const { pushBackHandler, requestExit } = useKeymap();
  const { isRunning, runCancelable } = useCancelableAction();
  const liveVersions = useMemo(() => introspectLiveSdkVersions(), []);

  const [stepIndex, setStepIndex] = useState(0);
  const [packageName, setPackageName] = useState('@meu-time/addon-');
  const [displayName, setDisplayName] = useState('');
  const [description, setDescription] = useState('');
  const [commandPath, setCommandPath] = useState('');
  const [includeTui, setIncludeTui] = useState(true);
  const [targetDir, setTargetDir] = useState('');
  const [createdResult, setCreatedResult] = useState<ScaffoldCreatedResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentStep = STEP_ORDER[stepIndex] ?? 'packageName';

  // Level-2 `Esc` steps backward through the wizard questions before exiting
  useEffect(() => {
    if (stepIndex === 0 || createdResult) return;
    return pushBackHandler(() => {
      setErrorMsg(null);
      setStepIndex((prev) => Math.max(0, prev - 1));
    });
  }, [stepIndex, createdResult, pushBackHandler]);

  useKeyboard((_input, key) => {
    if (createdResult && key.return && !isRunning) {
      onExit(0);
      requestExit(0);
    }
  });

  const advanceFromPackage = (val: string) => {
    const trimmed = val.trim();
    if (!PACKAGE_NAME_PATTERN.test(trimmed)) {
      setErrorMsg(
        'Informe um nome de pacote NPM válido (ex: @meu-time/addon-deploy).',
      );
      return;
    }
    setErrorMsg(null);
    const slug = deriveAddonSlug(trimmed);
    if (!displayName) setDisplayName(`${toPascalCase(slug)} Addon`);
    if (!description) setDescription(`Addon modular ${toPascalCase(slug)} para Generic CLI`);
    if (!commandPath) setCommandPath(slug);
    if (!targetDir) setTargetDir(`./addons/${slug}`);
    setStepIndex(1);
  };

  const handleGenerate = async (finalDir: string) => {
    setErrorMsg(null);
    const outcome = await runCancelable('gerando scaffold do addon', async (signal) => {
      return runScaffoldHeadless(ctx, {
        args: { packageName: packageName.trim() },
        options: {
          name: displayName.trim() || undefined,
          description: description.trim() || undefined,
          command: commandPath.trim() || undefined,
          headlessOnly: !includeTui,
          dir: finalDir.trim() || undefined,
        },
        signal,
      });
    });

    if (outcome.cancelled) return;
    if (outcome.result.isOk()) {
      setCreatedResult(outcome.result.value.data);
    } else {
      setErrorMsg(outcome.result.error.message);
    }
  };

  return (
    <Stack gap={1} paddingY={1}>
      <Panel
        title="Gerador Interativo de CLI Addon (init addon)"
        subtitle={`Contrato ativo: apiVersion ${liveVersions.apiVersion} • SDK ${liveVersions.apiPkgVersion}`}
        borderColor="border.focus"
      >
        {isRunning ? (
          <Spinner label="Gerando estrutura modular do novo addon..." />
        ) : createdResult ? (
          <StatusAlert
            variant="success"
            title={`Addon "${createdResult.packageName}" gerado com sucesso!`}
            message={`${createdResult.filesCreated.length} arquivos criados em ${createdResult.outputDir} (comando inicial: "${createdResult.commandPath}").`}
            hint={`Teste agora: cd ${createdResult.outputDir} && pnpm install && pnpm run build && GENERIC_CLI_DEV_ADDONS=${createdResult.outputDir} generic-cli ${createdResult.commandPath}`}
          />
        ) : (
          <Stack gap={1}>
            <Row gap={2} wrap="wrap">
              <Badge variant="brand">
                Passo {stepIndex + 1}/{STEP_ORDER.length}
              </Badge>
              <Text color="fg.muted">
                Versões detectadas automaticamente do ambiente: Node {liveVersions.nodeMajor}, TS {liveVersions.typescriptVersion}, Zod {liveVersions.zodVersion}
              </Text>
            </Row>

            {currentStep === 'packageName' ? (
              <TextInput
                label="1. Nome do pacote NPM"
                placeholder="@meu-time/addon-deploy"
                value={packageName}
                onChange={setPackageName}
                onSubmit={advanceFromPackage}
              />
            ) : null}

            {currentStep === 'displayName' ? (
              <TextInput
                label="2. Nome de exibição"
                placeholder="Deploy Manager"
                value={displayName}
                onChange={setDisplayName}
                onSubmit={() => {
                  setErrorMsg(null);
                  setStepIndex(2);
                }}
              />
            ) : null}

            {currentStep === 'description' ? (
              <TextInput
                label="3. Descrição curta"
                placeholder="Automação de deploys do time"
                value={description}
                onChange={setDescription}
                onSubmit={() => {
                  setErrorMsg(null);
                  setStepIndex(3);
                }}
              />
            ) : null}

            {currentStep === 'commandPath' ? (
              <TextInput
                label="4. Comando inicial (ex: 'deploy run' ou 'hello')"
                placeholder="deploy run"
                value={commandPath}
                onChange={setCommandPath}
                onSubmit={(val) => {
                  if (!COMMAND_PATH_PATTERN.test(val.trim())) {
                    setErrorMsg(
                      'Use apenas palavras minúsculas separadas por espaço (ex: deploy run).',
                    );
                    return;
                  }
                  setErrorMsg(null);
                  setStepIndex(4);
                }}
              />
            ) : null}

            {currentStep === 'uiMode' ? (
              <Stack gap={0}>
                <Text color="accent.info" bold>
                  5. Camadas suportadas pelo novo addon:
                </Text>
                <SelectList<boolean>
                  items={[
                    {
                      id: 'full',
                      label: 'Headless + TUI Interativa',
                      badge: 'Recomendado',
                      badgeVariant: 'success',
                      description:
                        'Gera comando funcional + tela TUI usando @generic-cli/components',
                      value: true,
                    },
                    {
                      id: 'headless-only',
                      label: 'Apenas Headless',
                      badge: 'Zero React/Ink',
                      badgeVariant: 'info',
                      description:
                        'Gera addon ultra-leve dependendo apenas de @generic-cli/api',
                      value: false,
                    },
                  ]}
                  onSelect={(selected) => {
                    setIncludeTui(selected.value);
                    setErrorMsg(null);
                    setStepIndex(5);
                  }}
                />
              </Stack>
            ) : null}

            {currentStep === 'targetDir' ? (
              <TextInput
                label="6. Diretório de saída"
                placeholder="./addons/meu-addon"
                value={targetDir}
                onChange={setTargetDir}
                onSubmit={(val) => {
                  void handleGenerate(val);
                }}
              />
            ) : null}
          </Stack>
        )}

        {errorMsg ? (
          <StatusAlert variant="danger" title="Atenção" message={errorMsg} />
        ) : null}
      </Panel>

      <KeyHintBar
        hints={[
          { keyLabel: 'Enter', action: currentStep === 'targetDir' ? 'Gerar Scaffold' : 'Próximo' },
        ]}
      />
    </Stack>
  );
}
