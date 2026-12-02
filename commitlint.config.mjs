/**
 * Conventional commits para toda a POC.
 * Tipos válidos: feat fix perf refactor test docs style chore ci build revert.
 * Escopos ficam livres (o histórico usa escopos múltiplos, ex.: feat(core,components,cli)).
 */
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'header-max-length': [2, 'always', 100],
    'subject-empty': [2, 'never'],
    'type-empty': [2, 'never'],
    'subject-full-stop': [2, 'never', '.'],
  },
};
