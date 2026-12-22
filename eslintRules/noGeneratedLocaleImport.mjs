/**
 * Reports an import of a generated language file ('@/locales/generated/ru.json'): static, dynamic or a re-export.
 * A client component that imports one puts that whole language into the browser's JavaScript. The source,
 * '@/locales/dictionary.json', holds every language, so only its type may be imported.
 */

const LANGUAGE_FILES = /(?:^|\/)locales\/(?:generated(?:\/|$)|dictionary\.json$)/;

/**
 * The path an import names; where the path is put together from parts, the parts that are fixed.
 *
 * @param {import('estree').Node | null | undefined} source
 * @returns {string}
 */
function getImportPath(source) {
  switch (source?.type) {
    case 'Literal':
      return String(source.value);
    case 'TemplateLiteral':
      return source.quasis.map(quasi => quasi.value.cooked ?? '').join('');
    case 'BinaryExpression':
      return getImportPath(source.left) + getImportPath(source.right);
    default:
      return '';
  }
}

/** @type {import('eslint').Rule.RuleModule} */
export const noGeneratedLocaleImport = {
  meta: {
    type: 'problem',
    docs: {description: 'Disallow imports of the generated language files and of their source'},
    messages: {
      languageFile:
        "Do not import a language file. In a client component, call useDictionary() from '@/providers/dictionaryProvider'; on the server, call getDictionary(locale) from '@/lib/i18n/getDictionary'."
    },
    schema: []
  },
  create(context) {
    /** @param {any} node An import or an export; the TypeScript parser adds `importKind` and `exportKind`. */
    function check(node) {
      const isTypeOnly = node.importKind === 'type' || node.exportKind === 'type';
      if (!isTypeOnly && LANGUAGE_FILES.test(getImportPath(node.source))) {
        context.report({node, messageId: 'languageFile'});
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
