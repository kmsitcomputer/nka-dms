#!/usr/bin/env node
/* Finds interactive React controls with no explicit handler or structural action. */
const fs = require('node:fs');
const path = require('node:path');
const ts = require('../../node_modules/typescript');
const root = path.resolve(__dirname, '../..');
const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file);
    else if (/\.(tsx|jsx)$/.test(entry.name)) files.push(file);
  }
}
for (const dir of ['apps/web/src', 'apps/mobile/app']) walk(path.join(root, dir));
const supported = new Set(['button', 'Pressable', 'TouchableOpacity', 'TouchableHighlight', 'Button']);
const result = { scope: ['apps/web/src', 'apps/mobile/app'], supportedElements: [...supported], totalElements: 0, withoutExplicitHandler: 0, structurallyHandled: 0, unresolved: [] };
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  function visit(node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(sf).split('.').pop();
      if (supported.has(tag)) {
        result.totalElements++;
        const attrs = node.attributes.properties;
        const explicit = attrs.some((a) => ts.isJsxAttribute(a) && ['onClick', 'onPress', 'href'].includes(a.name.getText(sf)));
        const submit = tag === 'button' && attrs.some((a) => ts.isJsxAttribute(a) && a.name.getText(sf) === 'type' && a.initializer?.getText(sf).includes('submit'));
        const spread = attrs.some(ts.isJsxSpreadAttribute);
        if (!explicit && !submit && !spread) {
          result.withoutExplicitHandler++;
          let parent = node.parent; let structural = '';
          while (parent) {
            if (ts.isJsxElement(parent)) {
              structural = parent.openingElement.tagName.getText(sf).split('.').pop();
              if (['form', 'Link', 'TouchableWithoutFeedback'].includes(structural)) break;
            }
            parent = parent.parent;
          }
          const record = { source: `${path.relative(root, file)}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}`, element: tag, structuralParent: structural || 'none' };
          if (['form', 'Link', 'TouchableWithoutFeedback'].includes(structural)) result.structurallyHandled++;
          else result.unresolved.push(record);
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
}
result.result = result.unresolved.length ? 'REVIEW_REQUIRED' : 'PASS_STATIC_STRUCTURE_ONLY';
console.log(JSON.stringify(result, null, 2));
if (result.unresolved.length) process.exitCode = 1;
