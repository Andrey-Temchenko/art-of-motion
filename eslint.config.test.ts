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
  it.each([
    "import {format} from 'date-fns';\n\nexport const show = (date: Date): string => format(date, FORMAT);\n",
    "import {formatInTimeZone} from 'date-fns-tz';\n\nexport const show = (date: Date): string => formatInTimeZone(date, ZONE, FORMAT);\n"
  ])('reports a direct date-fns formatter import outside the date utils: %s', async code => {
    expect(await lint(code, 'src/components/Example.tsx')).toEqual(['no-restricted-imports']);
  });

  it('allows other date-fns helpers anywhere', async () => {
    const code =
      "import {addMinutes} from 'date-fns';\n\nexport const later = (date: Date): Date => addMinutes(date, 5);\n";

    expect(await lint(code, 'src/components/Example.tsx')).toEqual([]);
  });

  it.each(['src/lib/utils/date.ts', 'src/lib/utils/timezone.ts'])('allows date-fns format in %s', async filePath => {
    const code =
      "import {format} from 'date-fns';\n\nexport const show = (date: Date): string => format(date, FORMAT);\n";

    expect(await lint(code, filePath)).toEqual([]);
  });

  it.each(['yyyy-MM-dd', 'PPP', 'dd.MM.yyyy HH:mm', 'HH:mm', 'EEEE, d MMMM', 'dd MMM yyyy, HH:mm', 'MMM'])(
    'reports the literal format string %s',
    async format => {
      const code = `export const show = (date: Date): string => formatKyivTime(date, '${format}');\n`;

      expect(await lint(code, 'src/components/Example.tsx')).toEqual(['local/no-date-format-literal']);
    }
  );

  it('reports a format string written as a template literal', async () => {
    const code = 'export const show = (date: Date): string => formatKyivTime(date, `dd.MM.yyyy`);\n';

    expect(await lint(code, 'src/components/Example.tsx')).toEqual(['local/no-date-format-literal']);
  });

  it.each(['add', 'p', 'a', 'mass', 'Hello', 'yes', 'is-mobile', 'sm'])(
    'does not report the ordinary string %s',
    async text => {
      const code = `export const label = '${text}';\n`;

      expect(await lint(code, 'src/components/Example.tsx')).toEqual([]);
    }
  );

  it.each(['src/constants/dateFormats.ts', 'src/lib/utils/date.test.ts'])(
    'allows format strings in %s',
    async filePath => {
      expect(await lint("export const ISO_DATE = 'yyyy-MM-dd';\n", filePath)).toEqual([]);
    }
  );
});
