import React from 'react';
import { StatusAlert } from '../data-display/StatusAlert.js';
import { Stack } from '../layout/Stack.js';

export interface AddonErrorBoundaryProps {
  readonly addonId: string;
  readonly onError?: (addonId: string, error: unknown) => void;
  readonly children: React.ReactNode;
}

interface AddonErrorBoundaryState {
  readonly crashedError: unknown | null;
}

export class AddonErrorBoundary extends React.Component<
  AddonErrorBoundaryProps,
  AddonErrorBoundaryState
> {
  override state: AddonErrorBoundaryState = { crashedError: null };

  static getDerivedStateFromError(error: unknown): AddonErrorBoundaryState {
    return { crashedError: error };
  }

  override componentDidCatch(error: unknown): void {
    this.props.onError?.(this.props.addonId, error);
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
            title={`Falha inesperada isolada no addon "${this.props.addonId}"`}
            message={detail}
            hint="Erro capturado pelo Host Boundary e registrado na telemetria. Pressione Esc para sair."
          />
        </Stack>
      );
    }

    return this.props.children;
  }
}
