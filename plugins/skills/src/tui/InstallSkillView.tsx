import type { TuiViewProps } from '@generic-cli/api';
import {
  Badge,
  KeyHintBar,
  MultiSelectList,
  Panel,
  Row,
  Spinner,
  Stack,
  StatusAlert,
  Text,
  useCancelableAction,
  useKeymap,
  useKeyboard,
  usePluginShortcuts,
} from '@generic-cli/components';
import React, { useMemo, useState } from 'react';
import {
  type InstalledSkillResult,
  execute as installSkillHeadless,
} from '../commands/install-skill.js';
import { SKILL_CATALOG, type SkillCatalogItem } from '../domain/skill-catalog.js';

const AGENTS = ['agy', 'claude', 'cursor'] as const;

export function View({ ctx, rawInput, onExit }: TuiViewProps): React.ReactElement {
  const { requestExit } = useKeymap();
  const { isRunning, wasCancelled, runCancelable } = useCancelableAction();

  const initialScope =
    rawInput.options['scope'] === 'global' ? 'global' : ('local' as const);
  const [scope, setScope] = useState<'local' | 'global'>(initialScope);
  const [agentIdx, setAgentIdx] = useState(0);
  const [installedBatch, setInstalledBatch] = useState<readonly InstalledSkillResult[]>(
    [],
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeAgent = AGENTS[agentIdx] ?? 'agy';

  const shortcuts = useMemo(
    () => [
      {
        key: 's' as const,
        action: 'Mudar Escopo',
        handler: () => setScope((prev) => (prev === 'local' ? 'global' : 'local')),
      },
      {
        key: 'a' as const,
        action: 'Mudar Agente',
        handler: () => setAgentIdx((prev) => (prev + 1) % AGENTS.length),
      },
    ],
    [],
  );

  usePluginShortcuts(shortcuts);

  useKeyboard((_input, key) => {
    if (key.return && installedBatch.length > 0 && !isRunning) {
      onExit(0);
      requestExit(0);
    }
  });

  const handleBatchSubmit = async (selected: ReadonlyArray<{ value: SkillCatalogItem }>) => {
    setErrorMsg(null);
    const outcome = await runCancelable('instalando skills', async (signal) => {
      // Simulated async step so pressing `Esc` during installation demonstrates Level-1 cancellation
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 350);
        signal.addEventListener('abort', () => {
          clearTimeout(timer);
          resolve();
        });
      });

      if (signal.aborted) return [];

      const results: InstalledSkillResult[] = [];
      for (const item of selected) {
        const res = await installSkillHeadless(ctx, {
          args: { skillName: item.value.name },
          options: { scope, agent: activeAgent },
          signal,
        });
        if (res.isErr()) {
          // Errors become UI state (Result discipline): never throw inside
          // a void-launched task, or the rejection escapes the host.
          setErrorMsg(res.error.message);
          return results;
        }
        results.push(res.value.data);
      }
      return results;
    });

    if (!outcome.cancelled && outcome.result.length > 0) {
      setInstalledBatch(outcome.result);
    }
  };

  return (
    <Stack gap={1} paddingY={1}>
      <Panel
        title="Instalar Skills (Catálogo InnerSource)"
        subtitle={ctx.pluginId}
        borderColor="border.focus"
      >
        <Row gap={2} wrap="wrap">
          <Row gap={1}>
            <Text color="fg.secondary">Escopo:</Text>
            <Badge variant={scope === 'global' ? 'brand' : 'info'}>
              {scope.toUpperCase()}
            </Badge>
          </Row>
          <Row gap={1}>
            <Text color="fg.secondary">Agente:</Text>
            <Badge variant="success">{activeAgent}</Badge>
          </Row>
        </Row>

        {isRunning ? (
          <Spinner label="Instalando skills selecionadas... (Pressione Esc para cancelar a operação)" />
        ) : installedBatch.length > 0 ? (
          <StatusAlert
            variant="success"
            title={`${installedBatch.length} skill(s) instalada(s) com sucesso!`}
            message={installedBatch
              .map((s) => `${s.skillName} (v${s.version})`)
              .join(', ')}
            hint="Pressione Enter ou Esc para concluir."
          />
        ) : (
          <MultiSelectList
            items={SKILL_CATALOG.map((skill) => ({
              id: skill.name,
              label: `${skill.name} (v${skill.version})`,
              badge: skill.category,
              badgeVariant: skill.installedByDefault ? 'success' : 'info',
              description: skill.summary,
              value: skill,
            }))}
            onSubmit={(chosen) => {
              void handleBatchSubmit(chosen);
            }}
          />
        )}

        {wasCancelled && !isRunning ? (
          <StatusAlert
            variant="warning"
            title="Operação cancelada (Esc)"
            message="A instalação em andamento foi interrompida sem fechar a tela."
          />
        ) : null}

        {errorMsg ? (
          <StatusAlert variant="danger" title="Erro ao instalar" message={errorMsg} />
        ) : null}
      </Panel>

      <KeyHintBar
        hints={[
          { keyLabel: '↑/↓', action: 'Navegar' },
          { keyLabel: 'Space', action: 'Marcar/Desmarcar' },
          { keyLabel: 'Enter', action: 'Instalar' },
        ]}
      />
    </Stack>
  );
}
