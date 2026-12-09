const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const openApiSpec = require('./openapi.json');

const serverDirectory = __dirname;
const routeFiles = [
  path.join(serverDirectory, 'index.js'),
  path.join(serverDirectory, 'modules', 'reports', 'reports.routes.js'),
];
const httpMethods = new Set(['get', 'post', 'put', 'patch', 'delete']);

function resolveReference(reference) {
  assert.ok(reference.startsWith('#/'), `Expected a local OpenAPI ref, received ${reference}`);
  return reference
    .slice(2)
    .split('/')
    .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'))
    .reduce((current, part) => {
      assert.ok(current && Object.prototype.hasOwnProperty.call(current, part), `Unresolved ref: ${reference}`);
      return current[part];
    }, openApiSpec);
}

function getDocumentedRouteParameters(parameterDefinitions) {
  return parameterDefinitions.map((parameter) =>
    parameter.$ref ? resolveReference(parameter.$ref) : parameter
  );
}

test('OpenAPI spec covers every Express endpoint and references resolve', () => {
  assert.equal(openApiSpec.openapi, '3.0.3');

  const documentedOperations = new Set();
  for (const [routePath, pathItem] of Object.entries(openApiSpec.paths)) {
    for (const [method, operation] of Object.entries(pathItem)) {
      if (!httpMethods.has(method)) continue;
      assert.ok(operation.operationId, `Missing operationId: ${method.toUpperCase()} ${routePath}`);
      assert.ok(!documentedOperations.has(operation.operationId), `Duplicate operationId: ${operation.operationId}`);
      documentedOperations.add(operation.operationId);

      const pathVariables = [...routePath.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]);
      const parameters = getDocumentedRouteParameters([
        ...(pathItem.parameters || []),
        ...(operation.parameters || []),
      ]);
      for (const variable of pathVariables) {
        assert.ok(
          parameters.some((parameter) =>
            parameter.in === 'path' && parameter.name === variable && parameter.required
          ),
          `Missing required path parameter ${variable} on ${method.toUpperCase()} ${routePath}`
        );
      }
    }
  }

  const routePattern = /(?:app|router)\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/g;
  for (const routeFile of routeFiles) {
    const source = fs.readFileSync(routeFile, 'utf8');
    for (const match of source.matchAll(routePattern)) {
      const method = match[1];
      const routePath = match[2];
      if (routePath.startsWith('/api-docs')) continue;
      const openApiPath = routePath.replace(/:([A-Za-z0-9_]+)/g, '{$1}');

      assert.ok(openApiSpec.paths[openApiPath], `Undocumented route: ${method.toUpperCase()} ${routePath}`);
      assert.ok(
        openApiSpec.paths[openApiPath][method],
        `Undocumented operation: ${method.toUpperCase()} ${routePath}`
      );
    }
  }

  function visitReferences(value) {
    if (!value || typeof value !== 'object') return;
    if (typeof value.$ref === 'string') resolveReference(value.$ref);
    for (const child of Object.values(value)) visitReferences(child);
  }

  visitReferences(openApiSpec);
});
