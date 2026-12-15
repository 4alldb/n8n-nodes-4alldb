// The documentation and the examples follow the node.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { resources, findOperation } = require('../dist/nodes/FourAllDb/actions/index.js');
const root = new URL('..', import.meta.url);
const page = (value) => `${value.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}.md`;

test('every operation is documented in both languages', () => {
	for (const resource of resources) {
		for (const language of ['en', 'pt-BR']) {
			const file = new URL(`docs/${language}/${page(resource.value)}`, root);
			assert.ok(existsSync(file), file.pathname);
			const text = readFileSync(file, 'utf8');
			for (const operation of resource.operations) {
				const name = operation.name.replace(' (Enterprise)', '');
				assert.ok(text.includes(name), `${language}/${page(resource.value)}: ${name}`);
			}
		}
	}
});

test('examples use operations and parameters that exist', () => {
	for (const file of readdirSync(new URL('examples', root))) {
		const workflow = JSON.parse(readFileSync(new URL(`examples/${file}`, root), 'utf8'));
		const names = new Set(workflow.nodes.map((n) => n.name));
		for (const [from, outputs] of Object.entries(workflow.connections)) {
			assert.ok(names.has(from), `${file}: ${from}`);
			for (const links of Object.values(outputs).flat(2)) assert.ok(names.has(links.node), file);
		}
		for (const node of workflow.nodes) {
			if (!/\.fourAllDb(Tool)?$/.test(node.type)) continue;
			const { resource, operation, descriptionType, toolDescription, ...parameters } = node.parameters;
			const found = findOperation(resource, operation);
			assert.ok(found, `${file}: ${resource}.${operation}`);
			const known = new Set(found.properties.map((p) => p.name));
			for (const name of Object.keys(parameters)) assert.ok(known.has(name), `${file}: ${name}`);
		}
	}
});
