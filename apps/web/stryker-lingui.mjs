// What a Lingui macro is given is copy, which the catalogs translate, and
// its form is the macro's own: a mutant inside it (an empty string, an
// empty object of plural forms) is no change of the app's logic, and the
// macro refuses to compile it. No mutant is placed there
// (stryker.config.mjs).

/** Whether an identifier names a macro: imported from a Lingui macro module, or taken from its `useLingui()`. */
function isMacro(path, name) {
  const binding = path.scope.getBinding(name);
  if (!binding) return false;
  const declaration = binding.path;
  if (binding.kind === "module") {
    return fromMacros(declaration.parentPath);
  }
  // `const { t } = useLingui()`, the hook of `@lingui/react/macro`.
  const declarator = declaration.isVariableDeclarator()
    ? declaration
    : declaration.findParent((parent) => parent.isVariableDeclarator());
  const init = declarator?.node.init;
  return (
    init?.type === "CallExpression" &&
    init.callee.type === "Identifier" &&
    isMacro(declarator, init.callee.name)
  );
}

function fromMacros(importDeclaration) {
  const source = importDeclaration?.node?.source?.value;
  return typeof source === "string" && /^@lingui\/[a-z]+\/macro$/.test(source);
}

export const strykerPlugins = [
  {
    kind: "Ignore",
    name: "lingui-macros",
    value: {
      shouldIgnore(path) {
        const { node } = path;
        const name =
          node.type === "TaggedTemplateExpression" &&
          node.tag.type === "Identifier"
            ? node.tag.name
            : node.type === "CallExpression" &&
                node.callee.type === "Identifier"
              ? node.callee.name
              : undefined;
        return name !== undefined && isMacro(path, name)
          ? "A Lingui macro's copy, translated by the catalogs"
          : undefined;
      },
    },
  },
];
