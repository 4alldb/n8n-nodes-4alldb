// Run with `npm test` (builds first).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const q = require('../dist/nodes/FourAllDb/query.js');
const { advance } = require('../dist/nodes/FourAllDbTrigger/watermark.js');
const { resources, findOperation } = require('../dist/nodes/FourAllDb/actions/index.js');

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
const okResult = (extra = {}) => ({
	status: 'ok',
	counts: {},
	elapsed_ms: 0,
	warnings: [],
	ids: [],
	columns: [],
	rows: [],
	...extra,
});

test('0.4 features: optional graph, modifiers, derived graph, evidence and discovery', async () => {
	const createBodies = async (overrides) => {
		const sent = [];
		const found = findOperation('record', 'create');
		const params = {
			collection: 'books',
			document: '{"title":"Dune"}',
			note: 'desert',
			graph: '',
			requireMatch: false,
			noAuto: false,
			attachBinary: false,
			batchSize: 1,
			...overrides,
		};
		const fn = {
			getInputData: () => [{ json: {} }],
			getNode: () => ({ name: '4allDB', type: 'fourAllDb', typeVersion: 1, parameters: {} }),
			getNodeParameter: (name, _i, fallback) =>
				name in params
					? params[name]
					: (found.properties.find((p) => p.name === name)?.default ?? fallback),
			getCredentials: async () => ({
				url: 'http://localhost',
				database: 'default',
				language: 'en-US',
				ignoreSslIssues: false,
			}),
			continueOnFail: () => false,
			helpers: {
				httpRequestWithAuthentication: async (_c, options) => {
					sent.push(typeof options.body === 'string' ? JSON.parse(options.body) : options.body);
					return { statusCode: 200, headers: {}, body: okResult({ ids: ['id1'] }) };
				},
			},
		};
		await found.runAll(fn);
		return sent[0];
	};
	const generated = await createBodies({});
	assert.equal(generated.text, 'INSERT INTO books DOC $p0 NOTE $p1');
	const explicit = await createBodies({
		graph: 'SET self:Book',
		requireMatch: true,
		noAuto: true,
	});
	assert.equal(
		explicit.text,
		'INSERT INTO books DOC $p0 NOTE $p1 GRAPH $p2 REQUIRE MATCH NO AUTO',
	);

	const capture = async (resource, operation, overrides = {}) => {
		const found = findOperation(resource, operation);
		const sent = [];
		const params = {};
		for (const p of found.properties) if ('default' in p) params[p.name] = p.default;
		Object.assign(params, overrides);
		const ctx = {
			i: 0,
			get: (name, fallback) => (name in params ? params[name] : fallback),
			send: async (statement) => {
				sent.push(statement);
				return okResult({ extra: { evidence: { public_key: 'k' } } });
			},
			fail: (message) => new Error(message),
		};
		await found.run(ctx);
		return sent[0];
	};

	const search = await capture('record', 'search', {
		collection: 'books',
		searchText: 'desert',
		graphMatch: '(self)-[:HAS_author]->(e)',
		withDerived: true,
	});
	assert.match(search.text, /GRAPH MATCH \(self\)-\[:HAS_author\]->\(e\) WITH DERIVED/);

	const update = await capture('record', 'update', {
		collection: 'books',
		selection: 'id',
		recordId: 'r1',
		changes: { graph: 'SET self:Book', graphRequireMatch: true, graphNoAuto: true },
	});
	assert.match(update.text, /GRAPH \$\w+ REQUIRE MATCH NO AUTO$/);

	const graph = await capture('graph', 'query', { cypher: 'MATCH (n) RETURN n', withDerived: true });
	assert.equal(graph.text, 'CYPHER $p0 WITH DERIVED');

	const prove = await capture('evidence', 'proveRecord', {
		collection: 'books',
		recordId: 'r1',
		withPayload: true,
	});
	assert.equal(prove.text, 'PROVE RECORD FROM books ID $p0 WITH PAYLOAD');
	assert.deepEqual(prove.params, { p0: 'r1' });

	const discover = await capture('discovery', 'discover', {
		collectionName: 'books',
		kind: 'entity',
		top: 5,
	});
	assert.equal(discover.text, 'DISCOVER ON books KIND entity TOP 5');

	const secret = await capture('discovery', 'markSecret', {
		collection: 'books',
		secretPath: 'author.token',
	});
	assert.equal(secret.text, 'MARK SECRET books (author.token)');

	const proveFind = await capture('evidence', 'proveFind', {
		collection: 'books',
		limit: 5,
		fields: 'ID, title',
		withPayload: false,
		filters: { filter: [{ field: 'year', operator: 'ge', type: 'number', value: '1900' }] },
	});
	assert.equal(proveFind.text, 'PROVE FIND IN books WHERE DOC.year >= $p0 RETURN ID, DOC.title LIMIT 5');
	assert.deepEqual(proveFind.params, { p0: 1900 });
});
