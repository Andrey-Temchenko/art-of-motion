import {getImportPath} from './importPath.mjs';

/**
 * Reports an import from `src/repositories/`: static, dynamic, a re-export or only a type. Only services talk to
 * repositories; the other layers take both their data and their types from services.
 */

const REPOSITORIES = /^(?:@|\.{1,2}(?:\/[^/]+)*)\/repositories(?:\/|$)/;

/** @type {import('eslint').Rule.RuleModule} */
export const noRepositoryImport = {
  meta: {
    type: 'problem',
    docs: {description: 'Disallow imports of the repositories outside the services'},
    messages: {
      repository:
        "Only services use repositories. Call a function from '@/services/' and take types from '@/services/types'."
    },
    schema: []
  },
  create(context) {
    /** @param {any} node An import or an export. */
    function check(node) {
      if (REPOSITORIES.test(getImportPath(node.source))) {
        context.report({node, messageId: 'repository'});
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
