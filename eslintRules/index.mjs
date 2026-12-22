import {noDateFormatLiteral} from './noDateFormatLiteral.mjs';
import {noEmDash} from './noEmDash.mjs';
import {noGeneratedLocaleImport} from './noGeneratedLocaleImport.mjs';
import {noPaletteColor} from './noPaletteColor.mjs';
import {noRepositoryImport} from './noRepositoryImport.mjs';

/** Project-specific ESLint rules, used in eslint.config.mjs under the `local` prefix. */
const localPlugin = {
  meta: {name: 'local'},
  rules: {
    'no-date-format-literal': noDateFormatLiteral,
    'no-em-dash': noEmDash,
    'no-generated-locale-import': noGeneratedLocaleImport,
    'no-palette-color': noPaletteColor,
    'no-repository-import': noRepositoryImport
  }
};

export default localPlugin;
