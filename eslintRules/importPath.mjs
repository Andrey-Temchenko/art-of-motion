/**
 * The path an import names; where the path is put together from parts, the parts that are fixed.
 *
 * @param {import('estree').Node | null | undefined} source
 * @returns {string}
 */
export function getImportPath(source) {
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
