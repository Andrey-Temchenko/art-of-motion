import {noDateFormatLiteral} from './noDateFormatLiteral.mjs';
import {noEmDash} from './noEmDash.mjs';
import {noGeneratedLocaleImport} from './noGeneratedLocaleImport.mjs';

/** Project-specific ESLint rules, used in eslint.config.mjs under the `local` prefix. */
const localPlugin = {
  meta: {name: 'local'},
  rules: {
    'no-date-format-literal': noDateFormatLiteral,
    'no-em-dash': noEmDash,
    'no-generated-locale-import': noGeneratedLocaleImport
  }
};

export default localPlugin;
