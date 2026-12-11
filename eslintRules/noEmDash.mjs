const EM_DASH = '\u2014';

/**
 * Reports every em-dash in the file: code, comments, strings and JSX alike.
 * Reads the raw text, so it works for JavaScript/TypeScript and for JSON (via @eslint/json).
 *
 * @type {import('eslint').Rule.RuleModule}
 */
export const noEmDash = {
  meta: {
    type: 'suggestion',
    docs: {description: 'Disallow the em-dash character; use a plain hyphen'},
    messages: {emDash: 'Use a plain hyphen (-) instead of an em-dash.'},
    schema: []
  },
  create(context) {
    const {sourceCode} = context;

    function reportEmDashes() {
      const {text} = sourceCode;
      for (let index = text.indexOf(EM_DASH); index !== -1; index = text.indexOf(EM_DASH, index + 1)) {
        context.report({
          loc: {start: sourceCode.getLocFromIndex(index), end: sourceCode.getLocFromIndex(index + 1)},
          messageId: 'emDash'
        });
      }
    }

    // `Program` is the root node of JavaScript/TypeScript, `Document` the root node of JSON.
    return {Program: reportEmDashes, Document: reportEmDashes};
  }
};
