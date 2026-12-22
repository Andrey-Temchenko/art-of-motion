import json from '@eslint/json';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import prettier from 'eslint-config-prettier/flat';
import perfectionist from 'eslint-plugin-perfectionist';
import {defineConfig, globalIgnores} from 'eslint/config';

import local from './eslintRules/index.mjs';

const SCRIPT_FILES = ['**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}'];

const DATE_FORMAT_MESSAGE =
  "Format dates and times with formatKyivDate or formatKyivMoment from '@/lib/utils/kyivTime', not with date-fns.";
const TIME_ZONE_MESSAGE =
  "Convert times with the Kyiv time module, '@/lib/utils/kyivTime', not with a time zone library.";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: SCRIPT_FILES,
    plugins: {
      perfectionist
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': [
        'error',
        {prefer: 'type-imports', fixStyle: 'separate-type-imports'}
      ],
      'perfectionist/sort-imports': [
        'error',
        {
          type: 'natural',
          order: 'asc',
          newlinesBetween: 1,
          groups: [
            ['type-react/next', 'react/next'],
            ['type-builtin', 'builtin'],
            ['type-external', 'external'],
            ['type-config', 'config'],
            ['type-constants', 'constants'],
            ['type-types', 'types'],
            ['type-lib', 'lib'],
            ['type-providers', 'providers'],
            ['type-repositories', 'repositories'],
            ['type-services', 'services'],
            ['type-actions', 'actions'],
            ['type-store', 'store'],
            ['type-hooks', 'hooks'],
            ['type-locales', 'locales'],
            ['type-components', 'components'],
            ['type-parent', 'parent', 'type-sibling', 'sibling'],
            ['type-index', 'index'],
            'unknown'
          ],
          customGroups: [
            {groupName: 'react/next', elementNamePattern: '^react$|^react-dom$|^next(?:/.*)?$'},
            {
              groupName: 'type-react/next',
              elementNamePattern: '^react$|^react-dom$|^next(?:/.*)?$',
              modifiers: ['type']
            },
            {groupName: 'config', elementNamePattern: '^@/config(?:/.*)?$'},
            {groupName: 'type-config', elementNamePattern: '^@/config(?:/.*)?$', modifiers: ['type']},
            {groupName: 'constants', elementNamePattern: '^@/constants(?:/.*)?$'},
            {groupName: 'type-constants', elementNamePattern: '^@/constants(?:/.*)?$', modifiers: ['type']},
            {groupName: 'types', elementNamePattern: '^@/types(?:/.*)?$'},
            {groupName: 'type-types', elementNamePattern: '^@/types(?:/.*)?$', modifiers: ['type']},
            {groupName: 'lib', elementNamePattern: '^@/lib(?:/.*)?$'},
            {groupName: 'type-lib', elementNamePattern: '^@/lib(?:/.*)?$', modifiers: ['type']},
            {groupName: 'providers', elementNamePattern: '^@/providers(?:/.*)?$'},
            {groupName: 'type-providers', elementNamePattern: '^@/providers(?:/.*)?$', modifiers: ['type']},
            {groupName: 'repositories', elementNamePattern: '^@/repositories(?:/.*)?$'},
            {groupName: 'type-repositories', elementNamePattern: '^@/repositories(?:/.*)?$', modifiers: ['type']},
            {groupName: 'services', elementNamePattern: '^@/services(?:/.*)?$'},
            {groupName: 'type-services', elementNamePattern: '^@/services(?:/.*)?$', modifiers: ['type']},
            {groupName: 'actions', elementNamePattern: '^@/actions(?:/.*)?$'},
            {groupName: 'type-actions', elementNamePattern: '^@/actions(?:/.*)?$', modifiers: ['type']},
            {groupName: 'store', elementNamePattern: '^@/store(?:/.*)?$'},
            {groupName: 'type-store', elementNamePattern: '^@/store(?:/.*)?$', modifiers: ['type']},
            {groupName: 'hooks', elementNamePattern: '^@/hooks(?:/.*)?$'},
            {groupName: 'type-hooks', elementNamePattern: '^@/hooks(?:/.*)?$', modifiers: ['type']},
            {groupName: 'locales', elementNamePattern: '^@/locales(?:/.*)?$'},
            {groupName: 'type-locales', elementNamePattern: '^@/locales(?:/.*)?$', modifiers: ['type']},
            {groupName: 'components', elementNamePattern: '^@/components(?:/.*)?$'},
            {groupName: 'type-components', elementNamePattern: '^@/components(?:/.*)?$', modifiers: ['type']}
          ]
        }
      ]
    }
  },
  // Project rules from AGENTS.md, enforced instead of described.
  {
    files: SCRIPT_FILES,
    // Inline `eslint-disable` comments have no effect and are reported.
    linterOptions: {noInlineConfig: true},
    plugins: {local},
    rules: {
      'local/no-em-dash': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        {'ts-expect-error': true, 'ts-ignore': true, 'ts-nocheck': true, 'ts-check': false}
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "ImportDeclaration[source.value='react'] > ImportNamespaceSpecifier",
          message: "Import React as `import React, {useState} from 'react'`, not as a namespace."
        },
        {
          selector: "MemberExpression[object.name='React'][property.name=/^use[A-Z]/]",
          message: "Import hooks by name (`import {useState} from 'react'`) instead of calling `React.useX`."
        },
        {
          selector:
            ':matches(TSAsExpression, TSTypeAssertion) > :matches(TSAsExpression, TSTypeAssertion).expression > TSUnknownKeyword.typeAnnotation',
          message:
            'Do not cast through `unknown`: it turns type checking off. Fix the type at its source; type query results with the generated types and `QueryData<typeof query>`.'
        }
      ]
    }
  },
  {
    files: ['src/**'],
    // global-error.tsx is the last-resort error page: it must not depend on env validation, which can be what failed.
    ignores: ['src/env.ts', 'src/app/global-error.tsx'],
    rules: {
      'no-restricted-properties': [
        'error',
        {
          object: 'process',
          property: 'env',
          message: "Read environment variables from the validated `env` object in '@/env'."
        }
      ]
    }
  },
  {
    files: SCRIPT_FILES,
    // The module that owns Kyiv time.
    ignores: ['src/lib/utils/kyivTime.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {name: 'date-fns', importNames: ['format', 'formatDate', 'lightFormat'], message: DATE_FORMAT_MESSAGE},
            {name: 'date-fns-tz', message: TIME_ZONE_MESSAGE},
            {name: '@date-fns/tz', message: TIME_ZONE_MESSAGE}
          ],
          patterns: [
            {
              group: ['date-fns/format', 'date-fns/formatDate', 'date-fns/lightFormat'],
              message: DATE_FORMAT_MESSAGE
            },
            {group: ['date-fns-tz/*', '@date-fns/tz/*'], message: TIME_ZONE_MESSAGE}
          ]
        }
      ]
    }
  },
  {
    files: ['src/**'],
    // Tests may pass explicit format strings to check the formatters themselves.
    ignores: ['src/constants/dateFormats.ts', 'src/**/*.test.{ts,tsx}'],
    rules: {
      'local/no-date-format-literal': 'error'
    }
  },
  {
    files: SCRIPT_FILES,
    ignores: [
      // The server's dictionary loader.
      'src/lib/i18n/getDictionary.ts',
      // The last-resort error page replaces the root layout, and the dictionary provider with it.
      'src/app/global-error.tsx',
      // May import the Russian file: the messages are in Russian for every client, and the loader is `server-only`,
      // which throws in the tests that run the services.
      'src/lib/telegram/messages.ts',
      '**/*.{test,spec}.{ts,tsx}',
      'src/testing/**'
    ],
    rules: {
      'local/no-generated-locale-import': 'error'
    }
  },
  {
    files: ['src/**'],
    ignores: [
      'src/services/**',
      'src/repositories/**',
      // Reads the profile of the signed-in person for the access checks.
      'src/lib/supabase/session.ts'
    ],
    rules: {
      'local/no-repository-import': 'error'
    }
  },
  {
    files: ['src/**'],
    rules: {
      'local/no-palette-color': 'error'
    }
  },
  {
    files: ['locales/dictionary.json'],
    language: 'json/json',
    plugins: {json, local},
    rules: {
      'local/no-em-dash': 'error'
    }
  },
  prettier,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    // Playwright generated files:
    'playwright-report/**',
    'test-results/**',
    'playwright/.auth/**',
    // Supabase generated files (database tests are ours and stay linted)
    'supabase/*',
    '!supabase/tests/',
    // Generated database types
    'src/types/database.types.ts'
  ])
]);

export default eslintConfig;
