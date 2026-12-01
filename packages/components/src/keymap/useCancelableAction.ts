import { useCallback, useId, useState } from 'react';
import { useKeymap } from './useKeymap.js';

export interface CancelableActionController {
  readonly isRunning: boolean;
  readonly wasCancelled: boolean;
  readonly runCancelable: <TResult>(
    label: string,
    task: (signal: AbortSignal) => Promise<TResult>,
  ) => Promise<{ readonly cancelled: true } | { readonly cancelled: false; readonly result: TResult }>;
}

/**
 * Binds an async task to the platform's Level-1 `Esc` handler:
 * while `task` is running, pressing `Esc` aborts `signal` without exiting the screen.
 */
export function useCancelableAction(): CancelableActionController {
  const actionId = useId();
  const { registerCancelableAction } = useKeymap();
  const [isRunning, setIsRunning] = useState(false);
  const [wasCancelled, setWasCancelled] = useState(false);

  const runCancelable = useCallback(
    async <TResult,>(
      label: string,
      task: (signal: AbortSignal) => Promise<TResult>,
    ): Promise<
      | { readonly cancelled: true }
      | { readonly cancelled: false; readonly result: TResult }
    > => {
      const controller = new AbortController();
      setIsRunning(true);
      setWasCancelled(false);

      const unregister = registerCancelableAction({
        id: actionId,
        label,
        abort: () => {
          setWasCancelled(true);
          controller.abort();
        },
      });

      try {
        const result = await task(controller.signal);
        if (controller.signal.aborted) {
          return { cancelled: true };
        }
        return { cancelled: false, result };
      } finally {
        unregister();
        setIsRunning(false);
      }
    },
    [actionId, registerCancelableAction],
  );

  return { isRunning, wasCancelled, runCancelable };
}
