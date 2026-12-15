// Run with `npm test` (builds first).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const q = require('../dist/nodes/FourAllDb/query.js');
const { advance } = require('../dist/nodes/FourAllDbTrigger/watermark.js');
const { resources } = require('../dist/nodes/FourAllDb/actions/index.js');

const INJECTIONS = ["a'; DROP COLLECTION x", 'a b', 'a;', '1a', '', 'a"', 'a)', 'a$', 'x'.repeat(65)];

test('names that cannot be parameters are validated', () => {
	for (const bad of INJECTIONS) {
		assert.throws(() => q.ident(bad), /Invalid/, bad);
		assert.throws(() => q.indexPath(bad), /Invalid/, bad);
		assert.throws(() => q.fieldRef(bad), /Invalid/, bad);
		assert.throws(() => q.projection([bad || '.']), /Invalid/, bad);
		assert.throws(() => q.scope(bad, new q.Params()), /Invalid/, bad);
	}
	assert.equal(q.fieldRef('author.name'), 'DOC.author.name');
	assert.equal(q.fieldRef('meta.updated'), 'META.updated');
});

test('filter values travel as parameters', () => {
	const p = new q.Params();
	const evil = "x' OR DOC.a = 1";
	const text = q.where(
		p,
		[
			{ field: 'title', operator: 'eq', value: evil },
			{ field: 'year', operator: 'gt', type: 'number', value: '1965' },
			{ field: 'tags', operator: 'in', value: '["a","b"]' },
			{ field: 'draft', operator: 'notExists' },
		],
		'OR',
		'DOC.z = 1',
		['ID = $x'],
	);
	assert.ok(!text.includes(evil));
	assert.equal(
		text,
		'ID = $x AND (DOC.title = $p0 OR DOC.year > $p1 OR DOC.tags IN [$p2, $p3] OR NOT DOC.draft EXISTS) AND (DOC.z = 1)',
	);
	assert.deepEqual(p.values, { p0: evil, p1: 1965, p2: 'a', p3: 'b' });
	assert.throws(() => q.condition({ field: 'a', operator: '; DROP', value: 1 }, p), /operator/);
});

test('no option value starts with "=", which n8n would read as an expression', () => {
	const walk = (node) => {
		if (Array.isArray(node)) return node.forEach(walk);
		if (!node || typeof node !== 'object') return;
		for (const key of ['value', 'default']) {
			assert.ok(!(typeof node[key] === 'string' && node[key].startsWith('=')), node.name);
		}
		Object.values(node).forEach(walk);
	};
	walk(resources.flatMap((r) => r.operations.map((o) => o.properties)));
});

test('scope: one, many, all, pattern', () => {
	const p = new q.Params();
	assert.equal(q.scope('books, films', p), 'books, films');
	assert.equal(q.scope('*', p), '*');
	assert.equal(q.scope("liv*'", p), '$p0');
});

test('values keep their type', () => {
	assert.equal(q.coerce('1', 'number'), 1);
	assert.equal(q.coerce('False', 'boolean'), false);
	assert.equal(q.coerce('x', 'null'), null);
	assert.throws(() => q.coerce('', 'number'));
	assert.throws(() => q.coerce('yes', 'boolean'));
});

const row = (id, created, updated) => ({ id, doc: { _created: created, _updated: updated } });

test('trigger mark: no repeats, same millisecond, created against updated', () => {
	let mark = { updated: '', ids: [] };
	let out = advance(mark, [row('a', 't1', 't1')], 'both');
	assert.deepEqual(out.wanted.map((r) => r.id), ['a']);
	mark = out.mark;
	// The next poll sees "a" again, and "b" written in the same millisecond.
	out = advance(mark, [row('a', 't1', 't1'), row('b', 't1', 't1')], 'created');
	assert.deepEqual(out.wanted.map((r) => r.id), ['b']);
	assert.deepEqual(out.mark, { updated: 't1', ids: ['a', 'b'] });
	mark = out.mark;
	const next = [row('a', 't1', 't2'), row('c', 't3', 't3')];
	assert.deepEqual(advance(mark, next, 'created').wanted.map((r) => r.id), ['c']);
	assert.deepEqual(advance(mark, next, 'updated').wanted.map((r) => r.id), ['a']);
	assert.deepEqual(advance(mark, next, 'both').mark, { updated: 't3', ids: ['c'] });
});

test('every operation is described and can run', () => {
	for (const resource of resources) {
		const seen = new Set();
		for (const operation of resource.operations) {
			const where = `${resource.value}.${operation.value}`;
			assert.ok(!seen.has(operation.value), where);
			seen.add(operation.value);
			assert.ok(operation.description && operation.action, where);
			assert.equal(typeof (operation.run ?? operation.runAll), 'function', where);
		}
	}
});

test('enterprise resources are gated', () => {
	for (const resource of resources.filter((r) => r.name.includes('(Enterprise)'))) {
		for (const operation of resource.operations) assert.ok(operation.capability, operation.value);
	}
});
