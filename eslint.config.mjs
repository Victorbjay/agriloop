import { FlatCompat } from '@eslint/eslintrc';

const compat = new FlatCompat({ baseDirectory: import.meta.dirname });

export default [
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    // Tracked cleanup, not a gate: remaining `any` types live in legacy listing
    // and Firebase helper code. Promote back to 'error' once they are typed.
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      'react/no-unescaped-entities': 'warn',
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/app/actions/**', 'src/app/api/**', 'src/ai/flows/**', 'src/lib/server/**'],
    rules: {
      // Server-only modules must never be imported from client code.
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/lib/server/*'],
              message: 'Server-only module: import it only from server actions or route handlers.',
            },
          ],
        },
      ],
    },
  },
];
