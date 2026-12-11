import {describe, expect, it} from 'vitest';

import {stripGeneratorDifferences} from './checkProdDbTypes';

// Both inputs are already formatted with the project's Prettier config, as in the script.
const COMMITTED = `export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '14.5';
  };
  public: {
    Tables: {
      bookings: {
        Row: {
          id: string;
        };
        Insert: {
          id?: string;
        };
      };
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;
`;

const PRODUCTION = `export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '14.18';
  };
  public: {
    Tables: {
      bookings: {
        Row: {
          id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
        };
      };
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;
`;

describe('stripGeneratorDifferences', () => {
  it('makes local and hosted output equal when only the PostgREST version and ComputedFields differ', () => {
    expect(stripGeneratorDifferences(PRODUCTION)).toBe(stripGeneratorDifferences(COMMITTED));
  });

  it('removes the PostgREST version block and keeps the rest of the Database type', () => {
    const stripped = stripGeneratorDifferences(COMMITTED);

    expect(stripped).not.toContain('PostgrestVersion');
    expect(stripped).not.toContain('Allows to automatically instantiate');
    expect(stripped.startsWith('export type Database = {\n  public: {\n')).toBe(true);
    // The helper type that names the block must survive: it is part of the schema file.
    expect(stripped).toContain("Omit<Database, '__InternalSupabase'>");
  });

  it('removes the PostgREST version block when Prettier put it on one line', () => {
    const collapsed = COMMITTED.replace(
      "  __InternalSupabase: {\n    PostgrestVersion: '14.5';\n  };\n",
      "  __InternalSupabase: {PostgrestVersion: '14.5'};\n"
    );

    expect(stripGeneratorDifferences(collapsed)).toBe(stripGeneratorDifferences(COMMITTED));
  });

  it('still reports a real schema difference, such as a column missing in production', () => {
    const productionWithoutColumn = PRODUCTION.replace('          id: string;\n', '');

    expect(stripGeneratorDifferences(productionWithoutColumn)).not.toBe(stripGeneratorDifferences(COMMITTED));
  });

  it('keeps ComputedFields that are not never, so real computed fields are compared', () => {
    const withComputed = PRODUCTION.replace('ComputedFields: never;', 'ComputedFields: {full_name: string};');

    expect(stripGeneratorDifferences(withComputed)).toContain('ComputedFields: {full_name: string};');
  });

  it('treats CRLF and LF line endings the same', () => {
    expect(stripGeneratorDifferences(COMMITTED.replace(/\n/g, '\r\n'))).toBe(stripGeneratorDifferences(COMMITTED));
  });
});
