export type CliErrorCategory =
  | 'VALIDATION'
  | 'AUTH'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'NETWORK'
  | 'CANCELLED'
  | 'INTERNAL';

export const ERROR_EXIT_CODES: Readonly<Record<CliErrorCategory, number>> = {
  INTERNAL: 1,
  VALIDATION: 2,
  AUTH: 3,
  NOT_FOUND: 4,
  CONFLICT: 5,
  NETWORK: 6,
  CANCELLED: 130,
};
