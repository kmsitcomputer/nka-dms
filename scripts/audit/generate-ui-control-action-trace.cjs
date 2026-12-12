#!/usr/bin/env node
/* Static JSX event-to-local-call/API trace. This is a source inventory, not runtime proof. */
const fs = require('node:fs');
const path = require('node:path');
const ts = require('../../node_modules/typescript');

const root = path.resolve(__dirname, '../..');
const doc = path.join(root, 'doc/13-AUDIT-VERIFICATION');
const menuFile = path.join(doc, 'UI-MENU-SOURCE-MAP.csv');
const callTraceFile = path.join(doc, 'FUNCTIONAL-UI-ACTION-TRACE.csv');
const outFile = path.join(doc, 'UI-CONTROL-ACTION-TRACE.csv');
const apiRouteMapFile = path.join(doc, 'API-ROUTE-HANDLER-MAP.json');

function parseCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/);
  const parseLine = (line) => {
    const cells = []; let value = ''; let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"' && quoted && line[i + 1] === '"') { value += '"'; i++; }
      else if (c === '"') quoted = !quoted;
      else if (c === ',' && !quoted) { cells.push(value); value = ''; }
      else value += c;
    }
    cells.push(value); return cells;
  };
  const fields = parseLine(lines.shift());
  return lines.filter(Boolean).map((line) => Object.fromEntries(parseLine(line).map((v, i) => [fields[i], v])));
}
function csv(value) { const s = String(value ?? ''); return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; }
function sourceFor(menu) {
  if (menu.Platform === 'Android+iOS') {
    const p = path.join(root, menu['Screen component/source']);
    return fs.existsSync(p) ? p : null;
  }
  const app = fs.readFileSync(path.join(root, 'apps/web/src/App.tsx'), 'utf8');
  const routeLine = app.split(/\r?\n/).find((line) => line.includes(`path="${menu.Route}"`));
  const components = routeLine ? [...routeLine.matchAll(/<([A-Z][A-Za-z0-9_]*)\b/g)].map((m) => m[1]).filter((n) => n !== 'Navigate') : [];
  const component = components.at(-1) || menu['Screen component/source'];
  const pages = path.join(root, 'apps/web/src/pages');
  const candidate = path.join(pages, `${component}.tsx`);
  if (fs.existsSync(candidate)) return candidate;
  const files = fs.readdirSync(pages).filter((f) => f.endsWith('.tsx'));
  for (const file of files) {
    if (file === `${component}.tsx`) return path.join(pages, file);
  }
  return null;
}
function lineOf(sf, node) { return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1; }
function expressionName(node) {
  if (ts.isIdentifier(node)) return node.text;
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (ts.isElementAccessExpression(node)) return expressionName(node.expression);
  return '';
}
function apiOperation(node, sf, bindings = new Map()) {
  if (!ts.isCallExpression(node)) return null;
  const name = expressionName(node.expression);
  if (!['apiFetch', 'fetch', 'apiGet', 'apiPost', 'apiPut', 'apiPatch', 'apiDelete'].includes(name)) return null;
  const first = node.arguments[0];
  if (!first || !(ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first) || ts.isTemplateExpression(first))) return null;
  let endpoint = first.getText(sf).replace(/^['"`]|['"`]$/g, '');
  if (ts.isTemplateExpression(first)) {
    endpoint = first.head.text;
    for (const span of first.templateSpans) {
      const expression = span.expression;
      const value = ts.isIdentifier(expression) ? bindings.get(expression.text) : undefined;
      endpoint += value === undefined ? `\${${expression.getText(sf)}}` : value;
      endpoint += span.literal.text;
    }
  }
  endpoint = endpoint.replace(/^\$\{API_BASE\}/, '');
  if (!endpoint.includes('/api/v1/')) return null;
  let method = ({ apiGet: 'GET', apiPost: 'POST', apiPut: 'PUT', apiPatch: 'PATCH', apiDelete: 'DELETE' })[name] || 'GET';
  const init = node.arguments[1];
  if (init && ts.isObjectLiteralExpression(init)) {
    for (const prop of init.properties) {
      if (ts.isPropertyAssignment(prop) && prop.name?.getText(sf).replaceAll(/["']/g, '') === 'method' && ts.isStringLiteral(prop.initializer)) method = prop.initializer.text.toUpperCase();
      else if (ts.isSpreadAssignment(prop) && ts.isIdentifier(prop.expression) && bindings.has(`${prop.expression.text}.__method`)) method = bindings.get(`${prop.expression.text}.__method`);
    }
  }
  if (init && ts.isIdentifier(init) && bindings.has(`${init.text}.__method`)) method = bindings.get(`${init.text}.__method`);
  return { method, endpoint, line: lineOf(sf, node) };
}

function normalizeEndpoint(endpoint) {
  return endpoint.replace(/^\$\{API_BASE\}/, '').replace(/\$\{[^}]+\}/g, '{id}').replace(/\$\{[^}]*\}/g, '{id}')
    .replace(/\{id\}\/\$\{[^}]+\}/g, '{id}')
    .replace(/\{id\}\/\{id\}/g, '{id}');
}

const menus = parseCsv(fs.readFileSync(menuFile, 'utf8'));
const existingCalls = parseCsv(fs.readFileSync(callTraceFile, 'utf8'));
const apiRouteMap = JSON.parse(fs.readFileSync(apiRouteMapFile, 'utf8')).routes || [];
function routeSegments(value) {
  const source = String(value ?? '');
  let templateDepth = 0; let queryIndex = source.length;
  for (let i = 0; i < source.length; i++) {
    if (source.startsWith('${', i)) { templateDepth++; i++; continue; }
    if (source[i] === '}' && templateDepth > 0) { templateDepth--; continue; }
    if (source[i] === '?' && templateDepth === 0) { queryIndex = i; break; }
  }
  return source.slice(0, queryIndex)
    .replace(/^\$\{API_BASE\}/, '')
    .replace(/^\/api\/v1/, '')
    .replace(/\$\{[^}]+\}/g, '{}')
    .replace(/\{[^}]+\}/g, '{}')
    .split('/').filter(Boolean);
}
function apiHandlerSources(endpoint, method) {
  const target = routeSegments(endpoint);
  return apiRouteMap.filter((route) => {
    if (route.method !== method) return false;
    const candidate = routeSegments(route.path);
    if (candidate.length !== target.length) return false;
    return candidate.every((segment, index) => {
      const actual = target[index];
      if (segment === '{}' || actual === '{}' || segment === actual) return true;
      return index === candidate.length - 1 && actual === `${segment}{}`;
    });
  }).map((route) => `${route.handler} @ ${route.handlerSource || route.routeSource}; ${route.routeSource}`);
}
const mounts = [];
const serverFile = path.join(root, 'apps/api/internal/server/server.go');
for (const [index, line] of fs.readFileSync(serverFile, 'utf8').split(/\r?\n/).entries()) {
  const mount = line.match(/priv\.Mount\("([^"]+)",\s*(.*)\)/);
  if (!mount) continue;
  const [, prefix, expression] = mount;
  const permissionGroups = [...expression.matchAll(/\[\]string\{([^}]*)\}/g)].map((m) => [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]));
  const denied = [...expression.matchAll(/"([A-Z_]+)"/g)].map((m) => m[1]).filter((role) => ['CENTRAL','BRANCH_OWNER','BRANCH_ADMIN','WAREHOUSE','SALES','SALES_RETAIL','PARTNER'].includes(role));
  const kind = expression.includes('syncPermissionMethods(') ? 'sync' : expression.includes('manifestPermissionMethods(') ? 'manifest' : expression.includes('permissionMethods(') && permissionGroups.length >= 2 ? 'permissions' : 'authenticated';
  mounts.push({ prefix, kind, read: permissionGroups[0] || [], write: permissionGroups[1] || [], denied, source: `apps/api/internal/server/server.go:${index + 1}` });
}
mounts.push({ prefix: '/auth', kind: 'public_auth', read: [], write: [], denied: [], source: 'apps/api/internal/server/server.go:48' });
const roleGrants = new Map();
for (const line of fs.readFileSync(path.join(doc, 'ACTION-LEVEL-PERMISSION-REGISTRY.md'), 'utf8').split(/\r?\n/)) {
  const cells = line.split('|').map((x) => x.trim());
  if (!['CENTRAL','BRANCH_OWNER','BRANCH_ADMIN','WAREHOUSE','SALES','SALES_RETAIL','PARTNER'].includes(cells[1])) continue;
  roleGrants.set(cells[1], cells[1] === 'CENTRAL' ? ['*'] : [...(cells[2] || '').matchAll(/`([^`]+)`/g)].map((m) => m[1]));
}
if (roleGrants.get('BRANCH_ADMIN')?.length === 0 && roleGrants.has('BRANCH_OWNER')) roleGrants.set('BRANCH_ADMIN', roleGrants.get('BRANCH_OWNER'));
function roleValue(file, role) {
  const info = moduleInfo(file);
  const declarations = new Map();
  function collect(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) declarations.set(node.name.text, node.initializer);
    ts.forEachChild(node, collect);
  }
  collect(info.sf);
  function evaluate(expr, seen = new Set()) {
    if (ts.isParenthesizedExpression(expr)) return evaluate(expr.expression, seen);
    if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) return expr.text;
    if (expr.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (expr.kind === ts.SyntaxKind.FalseKeyword) return false;
    if (ts.isIdentifier(expr)) {
      if (expr.text === 'roleCode' || expr.text === 'role') return role;
      if (seen.has(expr.text) || !declarations.has(expr.text)) return null;
      const next = new Set(seen); next.add(expr.text);
      return evaluate(declarations.get(expr.text), next);
    }
    if (ts.isPropertyAccessExpression(expr) && expr.name.text === 'roleCode' && ts.isIdentifier(expr.expression) && ['user','me','sessionUser'].includes(expr.expression.text)) return role;
    if (ts.isPropertyAccessExpression(expr) && expr.name.text === 'data' && ts.isIdentifier(expr.expression)) {
      const query = declarations.get(expr.expression.text);
      if (query && ts.isCallExpression(query) && expressionName(query.expression) === 'useQuery') {
        const options = query.arguments[0];
        if (options && ts.isObjectLiteralExpression(options)) {
          const enabled = options.properties.find((p) => ts.isPropertyAssignment(p) && expressionName(p.name) === 'enabled');
          if (enabled && ts.isPropertyAssignment(enabled)) {
            const queryEnabled = evaluate(enabled.initializer, seen);
            if (queryEnabled === false) return false;
          }
        }
      }
      return null;
    }
    if (ts.isArrayLiteralExpression(expr)) return expr.elements.map((item) => evaluate(item, seen));
    if (ts.isPrefixUnaryExpression(expr) && expr.operator === ts.SyntaxKind.ExclamationToken) {
      const value = evaluate(expr.operand, seen); return typeof value === 'boolean' ? !value : null;
    }
    if (ts.isBinaryExpression(expr)) {
      const left = evaluate(expr.left, seen), right = evaluate(expr.right, seen);
      if ([ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken].includes(expr.operatorToken.kind)) return left === null || right === null ? null : left === right;
      if ([ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(expr.operatorToken.kind)) return left === null || right === null ? null : left !== right;
      if (expr.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return left === false || right === false ? false : left === true && right === true ? true : null;
      if (expr.operatorToken.kind === ts.SyntaxKind.BarBarToken) return left === true || right === true ? true : left === false && right === false ? false : null;
      if (expr.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) return left === null ? right : left;
    }
    if (ts.isCallExpression(expr) && ts.isPropertyAccessExpression(expr.expression) && expr.expression.name.text === 'includes') {
      const list = evaluate(expr.expression.expression, seen), value = expr.arguments[0] ? evaluate(expr.arguments[0], seen) : null;
      return Array.isArray(list) && value !== null ? list.includes(value) : null;
    }
    if (ts.isConditionalExpression(expr)) {
      const condition = evaluate(expr.condition, seen); return typeof condition === 'boolean' ? evaluate(condition ? expr.whenTrue : expr.whenFalse, seen) : null;
    }
    return null;
  }
  return evaluate;
}
function sourcePermissionTrace(endpoint, method, role) {
  const normalized = normalizeEndpoint(endpoint).split('?', 1)[0].replace(/^\/api\/v1/, '') || '/';
  const candidates = mounts.filter((m) => normalized === m.prefix || normalized.startsWith(`${m.prefix.replace(/\/$/, '')}/`)).sort((a, b) => b.prefix.length - a.prefix.length);
  const mount = candidates[0];
  if (!mount) return 'No API mount matched; review endpoint/source';
  if (mount.kind === 'public_auth') return `Public authentication route; handler-specific auth flow; ${mount.source}`;
  if (mount.denied.includes(role)) return `DENIED_BY_MOUNT; ${mount.source}`;
  if (mount.kind === 'authenticated') {
    const route = normalized;
    if (mount.prefix === '/customer-reassignments') return role === 'CENTRAL'
      ? `${method}: customer.write; GRANTED; CENTRAL-only handler; ${mount.source}; handlers_sales.go:transferCustomer`
      : `${method}: DENIED_AT_HANDLER (CENTRAL only; customer.write); ${mount.source}; handlers_sales.go:transferCustomer`;
    if (mount.prefix === '/notifications') return `Authenticated; per-user notification/device-token scope (user_id); ${mount.source}; handlers_platform.go:notification handlers`;
    if (mount.prefix === '/announcements') {
      if (method !== 'GET' && !['CENTRAL','BRANCH_ADMIN'].includes(role)) return `${method}: DENIED_AT_HANDLER (CENTRAL or BRANCH_ADMIN only); ${mount.source}; handlers_platform.go:publishAnnouncement`;
      return `${method}: authenticated; ${method === 'GET' ? 'branch- and target-role-filtered' : 'Central-wide or Admin own-branch publish scope'}; ${mount.source}; handlers_platform.go:announcement handlers`;
    }
    if (mount.prefix === '/files') return `Authenticated; ${route.endsWith('/upload') ? 'upload records actor as uploader' : 'download scoped to Central, uploader, active product photo permission, or same branch'}; ${mount.source}; handlers_platform.go:file handlers`;
    return `Authenticated mount; handler-specific resource scope; ${mount.source}`;
  }
  let required;
  if (mount.kind === 'sync') required = method === 'GET' ? ['customer.read','sales.read','sales.own','inventory.read','biop.read','mitra.order','sync.resolve'] : ['customer.write','sales.write','inventory.write','biop.write','mitra.order','sync.resolve'];
  else if (mount.kind === 'manifest') {
    const route = normalized.replace(/^\//, '');
    const isReturnConfirmation = /\/confirm-return$/.test(route);
    const isVerifyOrClose = /\/(verify|close)$/.test(route);
    required = ['GET','HEAD'].includes(method) ? ['inventory.read','sales.own'] : isVerifyOrClose ? ['inventory.write'] : ['inventory.write','sales.own'];
    const grants = roleGrants.get(role) || [];
    const middlewareGrant = grants.includes('*') || required.some((permission) => grants.includes(permission));
    if (!middlewareGrant) return `${method}: any(${required.join(',')}): NO_SEEDED_GRANT; ${mount.source}`;
    if (isReturnConfirmation && role !== 'WAREHOUSE') return `${method}: any(${required.join(',')}): GRANTED_AT_MOUNT; HANDLER_DENY (WAREHOUSE only); ${mount.source}; handlers_operations.go:confirmManifestReturn`;
    let action = 'manifest handler';
    if (method === 'GET' && route === 'sales-manifests') action = 'listManifests: Sales own employee + branch; other non-Central roles branch-scoped';
    else if (method === 'GET' && route === 'sales-manifests/sales-options') action = 'listManifestSalesOptions: active Sales employees; non-Central roles own-branch only';
    else if (method === 'GET' && /^sales-manifests\/\{id\}$/.test(route)) action = 'getManifest: branch-scoped; Sales additionally own employee; Central cross-branch';
    else if (method === 'POST' && route === 'sales-manifests') action = 'createManifest: Sales self-assignment; other roles choose active same-branch Sales; active SKU and quantity validation; starts open';
    else if (method === 'PATCH' && /^sales-manifests\/\{id\}\/items\/\{id\}$/.test(route)) action = 'updateManifestItem: branch-scoped; Sales own employee; open-only; item membership and nonnegative quantities';
    else if (isReturnConfirmation) action = 'confirmManifestReturn: Warehouse own-branch only; open/verified state; every SKU required';
    else if (route.endsWith('/verify')) action = 'verifyManifest: manifestInScope; open-only; reconcile before verify';
    else if (route.endsWith('/close')) action = 'closeManifest: Central or same-branch; verified and open only';
    return `${method}: any(${required.join(',')}): GRANTED_AT_MOUNT; ${action}; ${mount.source}; handlers_operations.go`;
  }
  else required = ['GET','HEAD'].includes(method) ? mount.read : mount.write;
  const grants = roleGrants.get(role) || [];
  const grant = grants.includes('*') || required.some((permission) => grants.includes(permission)) ? 'GRANTED' : 'NO_SEEDED_GRANT';
  return `${method}: any(${required.join(',')}); ${grant}; ${mount.source}`;
}
const rows = [];
const unresolved = [];
const eventNames = new Set(['onClick', 'onPress', 'onSubmit', 'onChange', 'onChangeText', 'onValueChange', 'onBlur', 'onFocus', 'onLongPress', 'onEndEditing']);
const moduleCache = new Map();
function resolveModule(fromFile, specifier) {
  if (!specifier.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), specifier);
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, `${base}.jsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}
function moduleInfo(file) {
  if (moduleCache.has(file)) return moduleCache.get(file);
  const text = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, /\.tsx?$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.JS);
  const functions = new Map();
  const imports = new Map();
  for (const statement of sf.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name) functions.set(statement.name.text, statement);
    if (ts.isVariableStatement(statement)) for (const decl of statement.declarationList.declarations) {
      if (ts.isIdentifier(decl.name) && decl.initializer && (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer))) functions.set(decl.name.text, decl.initializer);
    }
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      const target = resolveModule(file, statement.moduleSpecifier.text);
      const clause = statement.importClause;
      if (!target || !clause) continue;
      if (clause.name) imports.set(clause.name.text, { file: target, imported: 'default' });
      const bindings = clause.namedBindings;
      if (bindings && ts.isNamespaceImport(bindings)) imports.set(bindings.name.text, { file: target, imported: '*' });
      if (bindings && ts.isNamedImports(bindings)) for (const element of bindings.elements) imports.set(element.name.text, { file: target, imported: (element.propertyName || element.name).text });
    }
  }
  function collectNestedDefinitions(node) {
    if (ts.isFunctionDeclaration(node) && node.name) functions.set(node.name.text, node);
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))) functions.set(node.name.text, node.initializer);
    ts.forEachChild(node, collectNestedDefinitions);
  }
  collectNestedDefinitions(sf);
  const info = { sf, functions, imports };
  moduleCache.set(file, info);
  return info;
}

function controlVisibility(file, attr, role) {
  const info = moduleInfo(file);
  const declarations = new Map();
  function collect(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) declarations.set(node.name.text, node.initializer);
    ts.forEachChild(node, collect);
  }
  collect(info.sf);
  function contains(ancestor, target) {
    return ancestor === target || (ancestor.getStart(info.sf) <= target.getStart(info.sf) && ancestor.end >= target.end);
  }
  function evaluate(expr, seen = new Set()) {
    if (ts.isParenthesizedExpression(expr)) return evaluate(expr.expression, seen);
    if (ts.isStringLiteral(expr)) return expr.text;
    if (expr.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (expr.kind === ts.SyntaxKind.FalseKeyword) return false;
    if (ts.isIdentifier(expr)) {
      if (expr.text === 'roleCode' || expr.text === 'role') return role;
      if (seen.has(expr.text)) return null;
      const initializer = declarations.get(expr.text);
      if (!initializer) return null;
      const next = new Set(seen); next.add(expr.text);
      return evaluate(initializer, next);
    }
    if (ts.isPropertyAccessExpression(expr) && expr.name.text === 'roleCode' && ts.isIdentifier(expr.expression) && ['user','me','sessionUser'].includes(expr.expression.text)) return role;
    if (ts.isPropertyAccessExpression(expr) && expr.name.text === 'data' && ts.isIdentifier(expr.expression)) {
      const query = declarations.get(expr.expression.text);
      if (query && ts.isCallExpression(query) && expressionName(query.expression) === 'useQuery') {
        const options = query.arguments[0];
        if (options && ts.isObjectLiteralExpression(options)) {
          const enabled = options.properties.find((p) => ts.isPropertyAssignment(p) && expressionName(p.name) === 'enabled');
          if (enabled && ts.isPropertyAssignment(enabled)) {
            const queryEnabled = evaluate(enabled.initializer, seen);
            if (queryEnabled === false) return false;
          }
        }
      }
      return null;
    }
    if (ts.isArrayLiteralExpression(expr)) return expr.elements.map((item) => evaluate(item, seen));
    if (ts.isPrefixUnaryExpression(expr) && expr.operator === ts.SyntaxKind.ExclamationToken) {
      const value = evaluate(expr.operand, seen); return typeof value === 'boolean' ? !value : null;
    }
    if (ts.isBinaryExpression(expr)) {
      const left = evaluate(expr.left, seen), right = evaluate(expr.right, seen);
      if (expr.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken) return left === null || right === null ? null : left === right;
      if (expr.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken) return left === null || right === null ? null : left !== right;
      if (expr.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return left === false || right === false ? false : left === true && right === true ? true : null;
      if (expr.operatorToken.kind === ts.SyntaxKind.BarBarToken) return left === true || right === true ? true : left === false && right === false ? false : null;
      if (expr.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) return left === null ? right : left;
    }
    if (ts.isCallExpression(expr) && ts.isPropertyAccessExpression(expr.expression) && expr.expression.name.text === 'includes') {
      const list = evaluate(expr.expression.expression, seen), value = expr.arguments[0] ? evaluate(expr.arguments[0], seen) : null;
      return Array.isArray(list) && value !== null ? list.includes(value) : null;
    }
    if (ts.isConditionalExpression(expr)) {
      const test = evaluate(expr.condition, seen); return typeof test === 'boolean' ? evaluate(test ? expr.whenTrue : expr.whenFalse, seen) : null;
    }
    return null;
  }
  function guardsFor(target) {
    const found = []; let child = target;
    for (let parent = target.parent; parent; child = parent, parent = parent.parent) {
      const expr = ts.isJsxExpression(parent) ? parent.expression : parent;
      if (!expr) continue;
      if (ts.isConditionalExpression(expr)) {
        if (contains(expr.whenTrue, child)) found.push({ expression: expr.condition, negated: false });
        else if (contains(expr.whenFalse, child)) found.push({ expression: expr.condition, negated: true });
      } else if (ts.isBinaryExpression(expr) && [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken].includes(expr.operatorToken.kind)) {
        if (contains(expr.right, child)) found.push({ expression: expr.left, negated: expr.operatorToken.kind === ts.SyntaxKind.BarBarToken });
      }
    }
    return found;
  }
  const componentGuards = new Map();
  function findComponentInvocations(node) {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && ts.isIdentifier(node.tagName) && info.functions.has(node.tagName.text)) {
      componentGuards.set(node.tagName.text, [...(componentGuards.get(node.tagName.text) || []), ...guardsFor(node)]);
    }
    ts.forEachChild(node, findComponentInvocations);
  }
  findComponentInvocations(info.sf);
  let ownerFunction = '';
  for (let parent = attr.parent; parent; parent = parent.parent) {
    if ((ts.isFunctionDeclaration(parent) || ts.isFunctionExpression(parent)) && parent.name && ts.isIdentifier(parent.name)) { ownerFunction = parent.name.text; break; }
    if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name) && parent.initializer && (ts.isArrowFunction(parent.initializer) || ts.isFunctionExpression(parent.initializer))) { ownerFunction = parent.name.text; break; }
  }
  const guards = [...(componentGuards.get(ownerFunction) || []), ...guardsFor(attr)];
  const rendered = guards.map(({ expression, negated }) => `${negated ? '!' : ''}(${expression.getText(info.sf)})`);
  const values = guards.map(({ expression, negated }) => { const value = evaluate(expression); return typeof value === 'boolean' ? (negated ? !value : value) : null; });
  const visible = values.includes(false) ? false : values.includes(null) ? null : true;
  return { guard: rendered.join(' && ') || 'unconditional', visible: visible === null ? 'unresolved' : visible ? 'yes' : 'no' };
}
function resolveFunction(file, call, parentBindings = new Map()) {
  let target = null;
  const info = moduleInfo(file);
  if (ts.isIdentifier(call.expression)) {
    const name = call.expression.text;
    if (info.functions.has(name)) target = { file, name, node: info.functions.get(name) };
    const imported = info.imports.get(name);
    if (!target && imported && imported.imported !== '*') target = { file: imported.file, name: imported.imported };
  }
  if (ts.isPropertyAccessExpression(call.expression) && ts.isIdentifier(call.expression.expression)) {
    const imported = info.imports.get(call.expression.expression.text);
    if (imported?.imported === '*') target = { file: imported.file, name: call.expression.name.text };
  }
  if (!target) return null;
  const definition = target.node || moduleInfo(target.file).functions.get(target.name);
  const bindings = new Map();
  if (definition && ts.isFunctionLike(definition)) {
    definition.parameters.forEach((parameter, index) => {
      if (!ts.isIdentifier(parameter.name) || !call.arguments[index]) return;
      const argument = call.arguments[index];
      let value;
      if (ts.isStringLiteral(argument) || ts.isNoSubstitutionTemplateLiteral(argument)) value = argument.text;
      else if (ts.isIdentifier(argument) && parentBindings.has(argument.text)) value = parentBindings.get(argument.text);
      if (value !== undefined) bindings.set(parameter.name.text, value);
      if (ts.isObjectLiteralExpression(argument)) {
        const method = argument.properties.find((property) => ts.isPropertyAssignment(property) && expressionName(property.name) === 'method');
        if (method && ts.isPropertyAssignment(method) && ts.isStringLiteral(method.initializer)) bindings.set(`${parameter.name.text}.__method`, method.initializer.text.toUpperCase());
      }
    });
  }
  return { ...target, bindings };
}

function resolveMutation(file, call, module, parentBindings = new Map()) {
  if (!ts.isPropertyAccessExpression(call.expression) || !['mutate', 'mutateAsync'].includes(call.expression.name.text)) return null;
  const receiver = call.expression.expression;
  if (!ts.isIdentifier(receiver)) return null;
  const info = moduleInfo(file);
  const owner = receiver.text;
  let mutation = null;
  function find(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === owner && node.initializer && ts.isCallExpression(node.initializer) && expressionName(node.initializer.expression) === 'useMutation') mutation = node.initializer;
    ts.forEachChild(node, find);
  }
  find(info.sf);
  if (!mutation) return null;
  const config = mutation.arguments[0];
  if (!config || !ts.isObjectLiteralExpression(config)) return null;
  const property = config.properties.find((p) => ts.isPropertyAssignment(p) && expressionName(p.name) === 'mutationFn');
  if (!property || !ts.isPropertyAssignment(property)) return null;
  const value = property.initializer;
  let target;
  if (ts.isArrowFunction(value) || ts.isFunctionExpression(value)) target = { file, name: `${owner}.mutationFn`, node: value };
  else if (ts.isIdentifier(value)) target = resolveFunction(file, { expression: value });
  if (target) {
    const definition = target.node || moduleInfo(target.file).functions.get(target.name);
    const bindings = new Map(target.bindings || []);
    if (definition && ts.isFunctionLike(definition)) definition.parameters.forEach((parameter, index) => {
      if (!ts.isIdentifier(parameter.name) || !call.arguments[index]) return;
      const argument = call.arguments[index]; let resolved;
      if (ts.isStringLiteral(argument) || ts.isNoSubstitutionTemplateLiteral(argument)) resolved = argument.text;
      else if (ts.isIdentifier(argument) && parentBindings.has(argument.text)) resolved = parentBindings.get(argument.text);
      if (resolved !== undefined) bindings.set(parameter.name.text, resolved);
    });
    return { ...target, bindings };
  }
  return null;
}

for (const menu of menus) {
  const file = sourceFor(menu);
  if (!file) { unresolved.push(`${menu.Platform}|${menu.Role}|${menu.Route}|${menu['Screen component/source']}`); continue; }
  const { sf, functions } = moduleInfo(file);
  const evaluateRoleExpression = roleValue(file, menu.Role);
  function callsWithin(node, sourceFile = sf, bindings = new Map()) {
    const calls = [];
    function evaluate(n, seen = new Set()) {
      if (ts.isIdentifier(n) && bindings.has(n.text)) return bindings.get(n.text);
      return evaluateRoleExpression(n, seen);
    }
    function visit(n) {
      if (ts.isConditionalExpression(n)) {
        visit(n.condition);
        const value = evaluate(n.condition);
        if (typeof value === 'boolean') visit(value ? n.whenTrue : n.whenFalse);
        else { visit(n.whenTrue); visit(n.whenFalse); }
        return;
      }
      if (ts.isBinaryExpression(n) && [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken].includes(n.operatorToken.kind)) {
        visit(n.left);
        const left = evaluate(n.left);
        if (n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && left === false) return;
        if (n.operatorToken.kind === ts.SyntaxKind.BarBarToken && left === true) return;
        visit(n.right);
        return;
      }
      if (ts.isCallExpression(n)) calls.push(n);
      ts.forEachChild(n, visit);
    }
    visit(node); return calls;
  }
  function apiWithin(node, sourceFile = sf) {
    const calls = [];
    function visit(n) { const op = apiOperation(n, sourceFile); if (op) calls.push(op); ts.forEachChild(n, visit); }
    visit(node); return calls;
  }
  function labelNear(attr) {
    const jsx = attr.parent?.parent;
    if (!jsx || !ts.isJsxOpeningElement(jsx) && !ts.isJsxSelfClosingElement(jsx)) return '';
    const label = jsx.attributes.properties.find((p) => ts.isJsxAttribute(p) && ['accessibilityLabel', 'aria-label', 'title', 'testID', 'accessibilityHint'].includes(p.name.getText(sf)));
    return label && ts.isJsxAttribute(label) ? label.initializer?.getText(sf).slice(0, 160) ?? '' : '';
  }
  function visitControls(node) {
    if (ts.isJsxAttribute(node) && eventNames.has(node.name.getText(sf)) && node.initializer && ts.isJsxExpression(node.initializer) && node.initializer.expression) {
      const handler = node.initializer.expression;
      const visibility = controlVisibility(file, node, menu.Role);
      const handlerCalls = callsWithin(handler);
      const queue = handlerCalls.map((call) => resolveMutation(file, call) || resolveFunction(file, call, new Map())).filter(Boolean); const seen = new Set(); const foundApis = new Map();
      for (const api of handlerCalls.map((call) => apiOperation(call, sf)).filter(Boolean)) foundApis.set(`${api.method}|${api.endpoint}`, api);
      while (queue.length) {
        const target = queue.shift();
        const bindingKey = [...(target.bindings || [])].map(([k, v]) => `${k}=${v}`).sort().join('&');
        const key = `${target.file}::${target.name}::${bindingKey}`;
        if (seen.has(key)) continue; seen.add(key);
        const targetInfo = moduleInfo(target.file);
        const def = target.node || targetInfo.functions.get(target.name); if (!def) continue;
        const reachableCalls = callsWithin(def, targetInfo.sf, target.bindings || new Map());
        for (const call of reachableCalls) {
          const api = apiOperation(call, targetInfo.sf, target.bindings || new Map());
          if (api) foundApis.set(`${api.method}|${api.endpoint}`, { ...api, file: target.file });
        }
        for (const child of reachableCalls) {
          const next = resolveMutation(target.file, child, undefined, target.bindings || new Map()) || resolveFunction(target.file, child, target.bindings || new Map());
          if (next) queue.push(next);
        }
      }
      const calls = [...foundApis.values()];
      if (calls.length) for (const api of calls) {
        const traced = sourcePermissionTrace(api.endpoint, api.method, menu.Role);
        rows.push({ ...menu, 'Control event': node.name.getText(sf), 'Control label/test ID': labelNear(node), 'Handler source': `${path.relative(root, file)}:${lineOf(sf, node)}`, 'Visible for role (static)': visibility.visible, 'JSX visibility guard': visibility.guard, 'Reachable local functions': [...seen].map((value) => value.replace(`${root}/`, '')).join('; '), 'HTTP method': api.method, 'API operation': api.endpoint, 'API source': `${path.relative(root, api.file || file)}:${api.line}`, 'Canonical API handler / route source': apiHandlerSources(api.endpoint, api.method).join(' | '), 'Permission trace (middleware/grant)': traced, 'Trace scope': 'Static JSX event + local/imported named function call graph; handler mapped from Go Chi source; runtime reachability and object data not established' });
      } else rows.push({ ...menu, 'Control event': node.name.getText(sf), 'Control label/test ID': labelNear(node), 'Handler source': `${path.relative(root, file)}:${lineOf(sf, node)}`, 'Visible for role (static)': visibility.visible, 'JSX visibility guard': visibility.guard, 'Reachable local functions': [...seen].map((value) => value.replace(`${root}/`, '')).join('; '), 'HTTP method': '', 'API operation': '', 'API source': '', 'Permission trace (middleware/grant)': '', 'Trace scope': 'Static event control; no canonical endpoint found in local/imported named function call graph (local state, navigation, hook callback or dynamic helper may apply)' });
    }
    ts.forEachChild(node, visitControls);
  }
  visitControls(sf);
}
const fields = ['Platform','Role','Menu label','Route','Screen component/source','Control event','Control label/test ID','Handler source','Visible for role (static)','JSX visibility guard','Reachable local functions','HTTP method','API operation','API source','Canonical API handler / route source','Permission trace (middleware/grant)','Trace scope'];
fs.writeFileSync(outFile, '\uFEFF' + fields.join(',') + '\n' + rows.map((r) => fields.map((f) => csv(r[f])).join(',')).join('\n') + '\n');
console.log(JSON.stringify({ menuRows: menus.length, controlRows: rows.length, controlsWithCanonicalApi: rows.filter((r) => r['API operation']).length, controlsWithoutSameFileApi: rows.filter((r) => !r['API operation']).length, unresolvedScreens: unresolved }, null, 2));
