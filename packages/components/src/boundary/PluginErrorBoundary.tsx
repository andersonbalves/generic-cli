import React from 'react';
import { StatusAlert } from '../data-display/StatusAlert.js';
import { Stack } from '../layout/Stack.js';

export interface PluginErrorBoundaryProps {
  readonly pluginId: string;
  readonly onError?: (pluginId: string, error: unknown) => void;
  readonly children: React.ReactNode;
}

interface PluginErrorBoundaryState {
  readonly crashedError: unknown | null;
}

export class PluginErrorBoundary extends React.Component<
  PluginErrorBoundaryProps,
  PluginErrorBoundaryState
> {
  override state: PluginErrorBoundaryState = { crashedError: null };

  static getDerivedStateFromError(error: unknown): PluginErrorBoundaryState {
    return { crashedError: error };
  }

  override componentDidCatch(error: unknown): void {
    this.props.onError?.(this.props.pluginId, error);
  }

  override render(): React.ReactNode {
    if (this.state.crashedError !== null) {
      const detail =
        this.state.crashedError instanceof Error
          ? this.state.crashedError.message
          : String(this.state.crashedError);
      return (
        <Stack paddingY={1}>
          <StatusAlert
            variant="danger"
            title={`Falha inesperada isolada no plugin "${this.props.pluginId}"`}
            message={detail}
            hint="Erro capturado pelo Host Boundary e registrado na telemetria. Pressione Esc para sair."
          />
        </Stack>
      );
    }

    return this.props.children;
  }
}
