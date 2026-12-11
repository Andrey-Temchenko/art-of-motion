import {noDateFormatLiteral} from './noDateFormatLiteral.mjs';
import {noEmDash} from './noEmDash.mjs';

/** Project-specific ESLint rules, used in eslint.config.mjs under the `local` prefix. */
const localPlugin = {
  meta: {name: 'local'},
  rules: {
    'no-date-format-literal': noDateFormatLiteral,
    'no-em-dash': noEmDash
  }
};

export default localPlugin;
