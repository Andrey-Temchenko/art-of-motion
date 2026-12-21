/**
 * Reports an import of a generated language file ('@/locales/generated/ru.json'), in every form: static, dynamic
 * and re-export. A client component that imports one puts that whole language into the browser's JavaScript.
 */

const GENERATED_LOCALES = /(?:^|\/)locales\/generated(?:\/|$)/;

/**
 * The path an import names; for a template literal, its fixed parts.
 *
 * @param {import('estree').Node | null | undefined} source
 * @returns {string}
 */
function getImportPath(source) {
  if (source?.type === 'Literal') return String(source.value);
  if (source?.type === 'TemplateLiteral') return source.quasis.map(quasi => quasi.value.cooked ?? '').join('');
  return '';
}

/** @type {import('eslint').Rule.RuleModule} */
export const noGeneratedLocaleImport = {
  meta: {
    type: 'problem',
    docs: {description: 'Disallow imports of the generated language files'},
    messages: {
      generatedLocale:
        "Do not import a generated language file. In a client component, call useDictionary() from '@/providers/dictionaryProvider'; on the server, call getDictionary(locale) from '@/lib/i18n/getDictionary'."
    },
    schema: []
  },
  create(context) {
    /** @param {{source?: import('estree').Node | null} & import('estree').Node} node */
    function check(node) {
      if (GENERATED_LOCALES.test(getImportPath(node.source))) {
        context.report({node, messageId: 'generatedLocale'});
      }
    }

    return {
      ImportDeclaration: check,
      ImportExpression: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check
    };
  }
};
