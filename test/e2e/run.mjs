// Every resource of the node in one workflow, in the real n8n image.
//
//   npm run build && BASE_URL=http://127.0.0.1:16181 PASSWORD=... node test/e2e/run.mjs
import assert from 'node:assert/strict';
import { byName, chain, fourAllDb, IMAGE, startN8n, suffix } from './n8n.mjs';

const books = `e2e_books_${suffix}`;
const content = 'olá, 4allDB';

const idOf = "={{ $('create').first().json.id }}";

/** [node name, resource, operation, parameters, extra node settings] */
const steps = [
	['collection', 'collection', 'create', { name: books }],
	[
		'create',
		'record',
		'create',
		{
			collection: byName(books),
			document: '{"title":"Dune","year":1965}',
			note: 'Politics and ecology on a desert planet.',
			graph: `SET self:Book_${suffix}`,
		},
	],
	['get', 'record', 'get', { collection: byName(books), recordId: idOf }],
	[
		'filter',
		'record',
		'getAll',
		{
			collection: byName(books),
			filters: { filter: [{ field: 'year', operator: 'eq', type: 'number', value: '1965' }] },
		},
	],
	[
		'search',
		'record',
		'search',
		{ collection: byName(books), searchText: 'desert planet', limit: 5 },
	],
	[
		'dryRun',
		'record',
		'delete',
		{ collection: byName(books), selection: 'all' },
	],
	[
		'update',
		'record',
		'update',
		{
			collection: byName(books),
			recordId: idOf,
			set: { field: [{ field: 'year', type: 'number', value: '1966' }] },
		},
	],
	['file', null],
	['set', 'binary', 'set', { collection: byName(books), recordId: idOf }],
	['download', 'binary', 'download', { collection: byName(books), recordId: idOf }],
	['index', 'index', 'create', { collection: byName(books), field: 'year' }],
	['graph', 'graph', 'query', { cypher: `MATCH (b:Book_${suffix}) RETURN count(b) AS n` }],
	[
		'tables',
		'systemTable',
		'getAll',
		{ table: 'BINARIES', columns: 'name, size', limit: 5 },
	],
	['execute', 'query', 'execute', { statement: `FIND IN ${books} WHERE DOC.year = $y`, parameters: '{"y":1966}' }],
	['info', 'administration', 'serverInfo', {}],
	['stats', 'administration', 'stats', {}],
	['token', 'token', 'create', { username: 'admin' }],
	['revoke', 'token', 'revoke', { tokenId: "={{ $('token').first().json.token_id }}" }],
	['databases', 'database', 'getAll', {}, { onError: 'continueRegularOutput' }],
	['missing', 'record', 'get', { collection: byName('nope_x'), recordId: idOf }, { onError: 'continueRegularOutput' }],
	['delete', 'record', 'delete', { collection: byName(books), recordId: idOf }],
	['drop', 'collection', 'delete', { collection: byName(books), confirm: books }],
];

const nodes = [
	{
		id: 'start',
		name: 'start',
		type: 'n8n-nodes-base.manualTrigger',
		typeVersion: 1,
		position: [0, 0],
		parameters: {},
	},
	...steps.map(([name, resource, operation, parameters, extra], i) => {
		const options = { executeOnce: true, ...extra };
		if (resource) return fourAllDb(name, (i + 1) * 200, resource, operation, parameters, options);
		// A small text file as binary input for "set".
		return {
			id: name,
			name,
			position: [(i + 1) * 200, 0],
			...options,
			type: 'n8n-nodes-base.convertToFile',
			typeVersion: 1.1,
			parameters: {
				operation: 'toText',
				sourceProperty: 'title',
				options: { fileName: 'relatório 1+1.txt' },
			},
		};
	}),
];
// convertToFile reads a property of its input item, so give it one.
const fileAt = nodes.findIndex((n) => n.name === 'file');
nodes.splice(fileAt, 0, {
	id: 'text',
	name: 'text',
	position: [fileAt * 200, 200],
	type: 'n8n-nodes-base.set',
	typeVersion: 3.4,
	parameters: {
		assignments: { assignments: [{ id: 't', name: 'title', value: content, type: 'string' }] },
	},
});

const app = await startN8n(chain('e2eworkflow', nodes));
try {
	const out = app.execute();
	const id = out('create')[0].id;
	assert.match(id, /^[0-9a-f-]{36}$/);
	assert.equal(out('get')[0].title, 'Dune');
	assert.equal(out('filter')[0].id, id);
	assert.ok(out('search')[0].SCORE > 0, JSON.stringify(out('search')));
	assert.deepEqual([out('dryRun')[0].dryRun, out('dryRun')[0].wouldAffect], [true, 1]);
	assert.equal(out('set')[0].success, true);
	assert.equal(out('download')[0].fileName, 'relatório 1+1.txt');
	assert.equal(out('download')[0].size, Buffer.byteLength(content));
	assert.equal(out('graph')[0].n, 1);
	assert.equal(out('tables')[0].name, 'relatório 1+1.txt');
	assert.equal(out('execute').length, 1);
	assert.equal(out('info')[0].product, '4alldb');
	assert.ok(out('stats').length > 5);
	assert.ok(out('token')[0].token);
	assert.equal(out('revoke')[0].success, true);
	const edition = out('info')[0].edition;
	if (edition === 'Community') {
		assert.match(out('databases')[0].error, /requires 4allDB Enterprise/);
	} else {
		assert.ok(out('databases').length >= 1);
	}
	assert.match(out('missing')[0].error, /COLL-NOT-FOUND/);
	assert.deepEqual(out('delete')[0], { deleted: true, count: 1 });
	assert.equal(out('drop')[0].success, true);
	console.log(`e2e ok: ${steps.length} steps on ${edition} with ${IMAGE}`);
} finally {
	app.stop();
}
