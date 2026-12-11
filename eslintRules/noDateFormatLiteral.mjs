/**
 * Reports string literals that look like date-fns format strings ('dd.MM.yyyy', 'HH:mm', 'PPP').
 * Format strings live in `src/constants/dateFormats.ts` as `DATE_FORMATS`.
 */

// One date-fns token (https://date-fns.org/docs/format), or a quoted literal such as 'at'.
const TOKEN =
  /^(?:y{1,4}|M{1,5}|L{1,5}|d{1,2}|do|D{1,3}|E{1,6}|H{1,2}|h{1,2}|k{1,2}|K{1,2}|m{1,2}|s{1,2}|S{1,4}|a{1,5}|P{1,4}|p{1,4}|X{1,5}|x{1,5}|z{1,4}|Q{1,5}|w{1,2}|'[^']*')$/;

// Tokens that rarely appear in ordinary text; a string needs at least one of them.
const DISTINCTIVE_TOKEN = /^(?:y{2,4}|M{2,5}|d{1,2}|do|E{3,6}|H{1,2}|h{1,2}|m{2}|s{2}|P{1,4})$/;

const SEPARATORS = /[\s.,:/-]+/;

/**
 * @param {string} text
 * @returns {boolean}
 */
function looksLikeDateFormat(text) {
  if (text.length < 2) return false;
  const parts = text.split(SEPARATORS).filter(Boolean);
  return parts.length > 0 && parts.every(part => TOKEN.test(part)) && parts.some(part => DISTINCTIVE_TOKEN.test(part));
}

/** @type {import('eslint').Rule.RuleModule} */
export const noDateFormatLiteral = {
  meta: {
    type: 'suggestion',
    docs: {description: 'Disallow literal date format strings outside DATE_FORMATS'},
    messages: {
      literal: "Use a DATE_FORMATS constant from '@/constants/dateFormats' instead of the literal '{{format}}'."
    },
    schema: []
  },
  create(context) {
    /**
     * @param {import('estree').Node} node
     * @param {string} text
     */
    function check(node, text) {
      if (looksLikeDateFormat(text)) {
        context.report({node, messageId: 'literal', data: {format: text}});
      }
    }

    return {
      Literal(node) {
        if (typeof node.value === 'string') check(node, node.value);
      },
      TemplateLiteral(node) {
        if (node.expressions.length === 0) check(node, node.quasis[0].value.cooked ?? '');
      }
    };
  }
};
