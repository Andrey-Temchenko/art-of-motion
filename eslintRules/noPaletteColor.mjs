/**
 * Reports a color of the Tailwind palette ('text-red-500', 'dark:hover:bg-gray-100/20', 'var(--color-red-500)') in any
 * string. `black`, `white` and colors in brackets are allowed.
 */

const PALETTE_COLOR =
  /[\w-]*-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone|mauve|olive|mist|taupe)-(?:50|[1-9]00|950)(?![\w-])/;

/** @type {import('eslint').Rule.RuleModule} */
export const noPaletteColor = {
  meta: {
    type: 'suggestion',
    docs: {description: 'Disallow Tailwind palette colors in favor of the semantic tokens'},
    messages: {
      palette:
        "Use a semantic token from src/app/globals.css (such as 'text-destructive' or 'bg-success/10') instead of the palette color '{{color}}'."
    },
    schema: []
  },
  create(context) {
    /**
     * @param {import('estree').Node} node
     * @param {string} text
     */
    function check(node, text) {
      const color = PALETTE_COLOR.exec(text)?.[0];
      if (color) context.report({node, messageId: 'palette', data: {color}});
    }

    return {
      Literal(node) {
        if (typeof node.value === 'string') check(node, node.value);
      },
      TemplateElement(node) {
        check(node, node.value.cooked ?? '');
      }
    };
  }
};
