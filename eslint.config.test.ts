// @vitest-environment node
import {ESLint} from 'eslint';
import {beforeAll, describe, expect, it} from 'vitest';

const eslint = new ESLint();

/**
 * Lints a snippet through the real project config, as if it lived at `filePath`.
 * Returns the rule ids (or directive messages) ESLint reports for it.
 */
async function lint(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, {filePath});
  return result.messages.map(message => message.ruleId ?? message.message);
}

// Loading the config and its plugins takes several seconds: do it once, before the timed tests.
beforeAll(async () => {
  await lint('', 'src/warmup.ts');
}, 60_000);

describe('eslint config: suppression comments', () => {
  it('ignores eslint-disable comments and reports them', async () => {
    const problems = await lint(
      '// eslint-disable-next-line @typescript-eslint/no-explicit-any\nexport const value: any = 1;\n',
      'src/lib/example.ts'
    );

    expect(problems).toContain('@typescript-eslint/no-explicit-any');
    expect(problems.some(problem => problem.includes('noInlineConfig'))).toBe(true);
  });

  it('reports @ts-expect-error even with a description', async () => {
    const problems = await lint(
      '// @ts-expect-error - indexing dynamic dictionary structure\nexport const value = 1;\n',
      'src/lib/example.ts'
    );

    expect(problems).toContain('@typescript-eslint/ban-ts-comment');
  });
});

describe('eslint config: em-dash', () => {
  it.each([
    ['a comment', '// Build the slot \u2014 then save it\nexport const value = 1;\n'],
    ['a string', "export const label = 'Slots \u2014 week';\n"],
    ['JSX text', 'export const Title = (): React.ReactNode => <h1>Slots \u2014 week</h1>;\n']
  ])('reports an em-dash in %s', async (_place, code) => {
    expect(await lint(code, 'src/components/Example.tsx')).toEqual(['local/no-em-dash']);
  });

  it('reports an em-dash in the dictionary', async () => {
    const dictionary = '{\n  "title": {"uk": "Розклад \u2014 тиждень", "ru": "a", "en": "b"}\n}\n';

    expect(await lint(dictionary, 'locales/dictionary.json')).toEqual(['local/no-em-dash']);
  });

  it('allows a dictionary with plain hyphens', async () => {
    expect(await lint('{\n  "title": {"uk": "a - b", "ru": "a", "en": "b"}\n}\n', 'locales/dictionary.json')).toEqual(
      []
    );
  });
});

describe('eslint config: React imports', () => {
  it('reports a namespace import of react', async () => {
    const problems = await lint(
      "import * as React from 'react';\n\nexport const Empty = React.Fragment;\n",
      'src/components/Example.tsx'
    );

    expect(problems).toEqual(['no-restricted-syntax']);
  });

  it('reports hooks called through the React object', async () => {
    const problems = await lint(
      "import React from 'react';\n\nexport function useFlag(): boolean {\n  const [flag] = React.useState(false);\n  return flag;\n}\n",
      'src/hooks/useFlag.ts'
    );

    expect(problems).toEqual(['no-restricted-syntax']);
  });

  it('allows the default import with named hooks', async () => {
    const problems = await lint(
      "import React, {useState} from 'react';\n\nexport const Empty = React.Fragment;\n\nexport function useFlag(): boolean {\n  const [flag] = useState(false);\n  return flag;\n}\n",
      'src/hooks/useFlag.ts'
    );

    expect(problems).toEqual([]);
  });
});

describe('eslint config: environment variables', () => {
  const readsEnv = 'export const url = process.env.NEXT_PUBLIC_SUPABASE_URL;\n';

  it('reports process.env outside src/env.ts', async () => {
    expect(await lint(readsEnv, 'src/lib/supabase/storage.ts')).toEqual(['no-restricted-properties']);
  });

  it('allows process.env in src/env.ts', async () => {
    expect(await lint(readsEnv, 'src/env.ts')).toEqual([]);
  });

  it('allows process.env in the root error boundary, which must render even when env validation fails', async () => {
    expect(await lint(readsEnv, 'src/app/global-error.tsx')).toEqual([]);
  });
});

describe('eslint config: date formatting', () => {
  const formatsDate =
    "import {format} from 'date-fns';\n\nexport const show = (date: Date): string => format(date, FORMAT);\n";

  it.each([
    formatsDate,
    "import {format} from 'date-fns/format';\n\nexport const show = (date: Date): string => format(date, FORMAT);\n"
  ])('reports a direct date-fns formatter import outside the Kyiv time module: %s', async code => {
    expect(await lint(code, 'src/components/Example.tsx')).toEqual(['no-restricted-imports']);
  });

  it.each([
    "import {toZonedTime} from 'date-fns-tz';\n\nexport const shift = (date: Date): Date => toZonedTime(date, ZONE);\n",
    "import {formatInTimeZone} from 'date-fns-tz';\n\nexport const show = (date: Date): string => formatInTimeZone(date, ZONE, FORMAT);\n",
    "import * as zones from 'date-fns-tz';\n\nexport const shift = (date: Date): Date => zones.toZonedTime(date, ZONE);\n",
    "import {toZonedTime} from 'date-fns-tz/toZonedTime';\n\nexport const shift = (date: Date): Date => toZonedTime(date, ZONE);\n",
    "import {tz} from '@date-fns/tz';\n\nexport const zone = tz(ZONE);\n",
    "import {tz} from '@date-fns/tz/tz';\n\nexport const zone = tz(ZONE);\n"
  ])('reports a time zone library outside the Kyiv time module: %s', async code => {
    expect(await lint(code, 'src/services/example.ts')).toEqual(['no-restricted-imports']);
  });

  it.each(['e2e/example.spec.ts', 'scripts/example.ts', 'supabase/tests/example.test.ts'])(
    'reports a time zone library in %s',
    async filePath => {
      const code = "import {toZonedTime} from 'date-fns-tz';\n\nexport const shift = toZonedTime;\n";

      expect(await lint(code, filePath)).toEqual(['no-restricted-imports']);
    }
  );

  it.each([formatsDate, "import {toZonedTime} from 'date-fns-tz';\n\nexport const shift = toZonedTime;\n"])(
    'points to the Kyiv time module: %s',
    async code => {
      const [result] = await eslint.lintText(code, {filePath: 'src/services/example.ts'});

      expect(result.messages.map(({message}) => message)).toEqual([expect.stringContaining("'@/lib/utils/kyivTime'")]);
    }
  );

  it('allows other date-fns helpers anywhere', async () => {
    const code =
      "import {addMinutes} from 'date-fns';\n\nexport const later = (date: Date): Date => addMinutes(date, 5);\n";

    expect(await lint(code, 'src/components/Example.tsx')).toEqual([]);
  });

  it.each([formatsDate, "import {tz} from '@date-fns/tz';\n\nexport const zone = tz(ZONE);\n"])(
    'allows the formatter and the time zone library in the Kyiv time module: %s',
    async code => {
      expect(await lint(code, 'src/lib/utils/kyivTime.ts')).toEqual([]);
    }
  );

  it.each(['yyyy-MM-dd', 'PPP', 'dd.MM.yyyy HH:mm', 'HH:mm', 'EEEE, d MMMM', 'dd MMM yyyy, HH:mm', 'MMM'])(
    'reports the literal format string %s',
    async format => {
      const code = `export const show = (date: Date): string => formatKyivMoment(date, '${format}');\n`;

      expect(await lint(code, 'src/components/Example.tsx')).toEqual(['local/no-date-format-literal']);
    }
  );

  it('reports a format string written as a template literal', async () => {
    const code = 'export const show = (date: Date): string => formatKyivMoment(date, `dd.MM.yyyy`);\n';

    expect(await lint(code, 'src/components/Example.tsx')).toEqual(['local/no-date-format-literal']);
  });

  it.each(['add', 'p', 'a', 'mass', 'Hello', 'yes', 'is-mobile', 'sm'])(
    'does not report the ordinary string %s',
    async text => {
      const code = `export const label = '${text}';\n`;

      expect(await lint(code, 'src/components/Example.tsx')).toEqual([]);
    }
  );

  it.each(['src/constants/dateFormats.ts', 'src/lib/utils/kyivTime.test.ts'])(
    'allows format strings in %s',
    async filePath => {
      expect(await lint("export const ISO_DATE = 'yyyy-MM-dd';\n", filePath)).toEqual([]);
    }
  );
});

describe('eslint config: language files', () => {
  const importsRussian = "import ru from '@/locales/generated/ru.json';\n\nexport const title = ru.meta.siteName;\n";

  it.each([
    ['an import', importsRussian],
    [
      'an import by a relative path',
      "import ru from '../../locales/generated/ru.json';\n\nexport const title = ru.meta.siteName;\n"
    ],
    ['a dynamic import', "export const load = () => import('@/locales/generated/ru.json');\n"],
    [
      'a dynamic import with the language in the path',
      'export const load = (locale: string) => import(`@/locales/generated/${locale}.json`);\n'
    ],
    [
      'a dynamic import with the path put together',
      "export const load = (locale: string) => import('@/locales/generated/' + locale + '.json');\n"
    ],
    ['a re-export', "export {default as ru} from '@/locales/generated/ru.json';\n"],
    [
      'an import of the source dictionary, which holds every language,',
      "import source from '@/locales/dictionary.json';\n\nexport const title = source.meta.siteName;\n"
    ]
  ])('reports %s in a component', async (_form, code) => {
    expect(await lint(code, 'src/components/Example.tsx')).toEqual(['local/no-generated-locale-import']);
  });

  it('points to the hooks and to the dictionary loader of the server', async () => {
    const [result] = await eslint.lintText(importsRussian, {filePath: 'src/components/Example.tsx'});

    expect(result.messages.map(({message}) => message)).toEqual([
      expect.stringMatching(/useDictionary.*'@\/providers\/dictionaryProvider'.*getDictionary/)
    ]);
  });

  it.each([
    'src/lib/i18n/getDictionary.ts',
    'src/app/global-error.tsx',
    'src/lib/telegram/messages.ts',
    'src/components/Example.test.tsx',
    'src/testing/renderWithDictionary.tsx',
    'supabase/tests/example.test.ts',
    'e2e/example.spec.ts'
  ])('allows the import in %s', async filePath => {
    expect(await lint(importsRussian, filePath)).toEqual([]);
  });

  it('allows the import of the source dictionary for its type', async () => {
    const code = "import type source from '@/locales/dictionary.json';\n\nexport type Source = typeof source;\n";

    expect(await lint(code, 'src/lib/i18n/types.ts')).toEqual([]);
  });
});

describe('eslint config: casts through unknown', () => {
  it.each(['src/lib/example.ts', 'src/lib/example.test.ts', 'supabase/tests/example.test.ts', 'scripts/example.ts'])(
    'reports `as unknown as` in %s',
    async filePath => {
      const code = 'export const count = (value: string): number => value as unknown as number;\n';

      expect(await lint(code, filePath)).toEqual(['no-restricted-syntax']);
    }
  );

  it('reports the same cast in angle brackets', async () => {
    const code = 'export const count = (value: string): number => <number>(<unknown>value);\n';

    expect(await lint(code, 'src/lib/example.ts')).toEqual(['no-restricted-syntax']);
  });

  it('allows a single cast', async () => {
    const code =
      'export const hide = (value: string): unknown => value as unknown;\nexport const show = (value: unknown): string => value as string;\n';

    expect(await lint(code, 'src/lib/example.ts')).toEqual([]);
  });
});

describe('eslint config: repository imports', () => {
  const importsRegistry =
    "import {getRepositories} from '@/repositories';\n\nexport const load = () => getRepositories();\n";

  it.each([
    'src/app/[locale]/admin/page.tsx',
    'src/components/Example.tsx',
    'src/actions/example.ts',
    'src/hooks/useExample.ts',
    'src/lib/example.ts'
  ])('reports the registry in %s', async filePath => {
    expect(await lint(importsRegistry, filePath)).toEqual(['local/no-repository-import']);
  });

  it.each([
    [
      'a type import',
      "import type {RawBookingData} from '@/repositories/types';\n\nexport type Row = RawBookingData;\n"
    ],
    [
      'an import by a relative path',
      "import {getRepositories} from '../repositories';\n\nexport const load = () => getRepositories();\n"
    ],
    ['a dynamic import', "export const load = () => import('@/repositories');\n"],
    ['a re-export', "export {getRepositories} from '@/repositories';\n"]
  ])('reports %s', async (_form, code) => {
    expect(await lint(code, 'src/actions/example.ts')).toEqual(['local/no-repository-import']);
  });

  it.each([
    'src/services/example.ts',
    'src/services/example.test.ts',
    'src/repositories/example.ts',
    'src/lib/supabase/session.ts',
    'supabase/tests/example.test.ts'
  ])('allows the registry in %s', async filePath => {
    expect(await lint(importsRegistry, filePath)).toEqual([]);
  });

  it('keeps the ban on date-fns formatters in the same files', async () => {
    const code =
      "import {format} from 'date-fns';\n\nimport {getRepositories} from '@/repositories';\n\nexport const load = () => format(getRepositories(), FORMAT);\n";

    expect((await lint(code, 'src/actions/example.ts')).sort()).toEqual([
      'local/no-repository-import',
      'no-restricted-imports'
    ]);
  });
});

describe('eslint config: palette colors', () => {
  it.each([
    'text-red-500',
    'flex bg-gray-50 p-4',
    'dark:hover:bg-emerald-950/20',
    '!border-t-taupe-300',
    'bg-[var(--color-red-500)]'
  ])('reports the class %s', async classes => {
    const code = `export const Box = (): React.ReactNode => <div className="${classes}" />;\n`;

    expect(await lint(code, 'src/components/Example.tsx')).toEqual(['local/no-palette-color']);
  });

  it.each([
    ['a constant', "export const COLOR = {error: 'text-red-500'};\n"],
    ['a template literal', 'export const color = (size: string): string => `text-red-500 ${size}`;\n']
  ])('reports a palette color in %s', async (_place, code) => {
    expect(await lint(code, 'src/components/Example.tsx')).toEqual(['local/no-palette-color']);
  });

  it('reports a palette color in a Shadcn component', async () => {
    expect(await lint("export const color = 'text-red-500';\n", 'src/components/ui/example.tsx')).toEqual([
      'local/no-palette-color'
    ]);
  });

  it.each(['text-destructive', 'bg-brand-mfr/90 text-white', 'bg-black/50', 'bg-[#111111]', 'duration-500 z-50'])(
    'allows the classes %s',
    async classes => {
      expect(await lint(`export const color = '${classes}';\n`, 'src/components/Example.tsx')).toEqual([]);
    }
  );
});
