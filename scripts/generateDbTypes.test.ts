import {describe, expect, it} from 'vitest';

import {parsePostgrestVersion, withPostgrestVersion} from './generateDbTypes';

// Shape of the local CLI output, including the whitespace-only line it prints after the opening brace.
const LOCAL_OUTPUT = `export type Json = string | number

export type Database = {

  public: {
    Tables: {}
  }
}
`;

describe('withPostgrestVersion', () => {
  it('adds the PostgREST version block the hosted generator writes, right after the Database type opens', () => {
    expect(withPostgrestVersion(LOCAL_OUTPUT, '14.5')).toBe(`export type Json = string | number

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {}
  }
}
`);
  });

  it('still adds the block when the helper types below already mention __InternalSupabase', () => {
    const withHelpers = `${LOCAL_OUTPUT}\ntype DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">\n`;

    expect(withPostgrestVersion(withHelpers, '14.5')).toContain('PostgrestVersion: "14.5"');
  });

  it('keeps output that already names a PostgREST version unchanged', () => {
    const hosted = withPostgrestVersion(LOCAL_OUTPUT, '14.18');

    expect(withPostgrestVersion(hosted, '14.5')).toBe(hosted);
  });

  it('refuses output that is not a Database type, such as an error the CLI printed instead', () => {
    const cliError = '{"_tag":"Error","error":{"code":"GenTypesUnexpectedStatusError"}}';

    expect(() => withPostgrestVersion(cliError, '14.5')).toThrow(/did not produce database types/);
  });
});

describe('parsePostgrestVersion', () => {
  it('reads the version from the Server header of the local REST API', () => {
    expect(parsePostgrestVersion('postgrest/14.5')).toBe('14.5');
  });

  it('fails when the response does not come from PostgREST', () => {
    expect(() => parsePostgrestVersion(null)).toThrow(/PostgREST version/);
    expect(() => parsePostgrestVersion('nginx/1.25')).toThrow(/PostgREST version/);
  });
});
