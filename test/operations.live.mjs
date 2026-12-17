// Runs every operation of the node against a throwaway server, with a minimal stand-in for n8n.
//
//   npm run build && BASE_URL=... PASSWORD=... WORK_DIR=... node --test test/operations.live.mjs
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { Readable } from 'node:stream';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { FourAllDb } = require('../dist/nodes/FourAllDb/FourAllDb.node.js');
const { resources } = require('../dist/nodes/FourAllDb/actions/index.js');

const { BASE_URL, PASSWORD, WORK_DIR } = process.env;
assert.ok(BASE_URL && PASSWORD && WORK_DIR, 'set BASE_URL, PASSWORD and WORK_DIR');

const credentials = { url: BASE_URL, database: 'default', language: 'en-US', ignoreSslIssues: false };
const node = new FourAllDb();
const ran = new Set();

async function request(_credential, options) {
	const body =
		options.body && !Buffer.isBuffer(options.body) && typeof options.body !== 'string'
			? JSON.stringify(options.body)
			: options.body;
	const res = await fetch(options.url, {
		method: options.method,
		body,
		headers: {
			...options.headers,
			Authorization: `Basic ${Buffer.from(`admin:${PASSWORD}`).toString('base64')}`,
		},
	});
	const bytes = Buffer.from(await res.arrayBuffer());
	let parsed = bytes.toString();
	if (options.encoding === 'stream') parsed = Readable.from([bytes]);
	else if (options.json && bytes.length) parsed = JSON.parse(parsed);
	return { statusCode: res.status, headers: Object.fromEntries(res.headers), body: parsed };
}

const toBuffer = async (stream) => Buffer.concat(await stream.toArray());

/** Executes one operation on one input item and returns the output JSON (and binary). */
async function run(resource, operation, parameters = {}, binary) {
	const found = resources.find((r) => r.value === resource)?.operations.find((o) => o.value === operation);
	assert.ok(found, `${resource}.${operation}`);
	ran.add(`${resource}.${operation}`);
	const all = { resource, operation, ...parameters };
	const fn = {
		getInputData: () => [{ json: {}, binary }],
		getNode: () => ({ name: '4allDB', type: 'fourAllDb', typeVersion: 1, parameters: {} }),
		getNodeParameter: (name, _i, fallback) =>
			all[name] ?? found.properties.find((p) => p.name === name)?.default ?? fallback,
		getCredentials: async () => credentials,
		continueOnFail: () => false,
		helpers: {
			httpRequestWithAuthentication: request,
			assertBinaryData: (_i, name) => binary[name],
			getBinaryDataBuffer: async (_i, name) => Buffer.from(binary[name].data, 'base64'),
			binaryToBuffer: toBuffer,
			prepareBinaryData: async (stream, fileName, mimeType) => ({
				data: (await toBuffer(stream)).toString('base64'),
				fileName,
				mimeType,
			}),
		},
	};
	const [items] = await node.execute.call(fn);
	return items;
}

const suffix = randomBytes(3).toString('hex');
const name = `ops_${suffix}`;
const collection = name;
const dir = (what) => `${WORK_DIR}/${what}-${suffix}`;

test('every operation of the community set', async () => {
	await run('collection', 'create', { name });
	await run('collection', 'setCompression', { collection, level: 'high' });
	assert.ok((await run('collection', 'getAll')).some((i) => i.json.name === name));

	const [created] = await run('record', 'create', {
		collection,
		document: '{"title":"Dune","year":1965}',
		note: 'Desert politics.',
		graph: `SET self:Book_${suffix} MERGE (a:Author_${suffix} {name: 'H'}) CREATE (self)-[:BY]->(a)`,
		attachBinary: true,
		binaryProperty: 'data',
	}, { data: { data: Buffer.from('hello').toString('base64'), fileName: 'a b+c.txt' } });
	const recordId = created.json.id;
	await run('collection', 'get', { collection });

	assert.equal((await run('record', 'get', { collection, recordId }))[0].json.title, 'Dune');
	const filters = { filter: [{ field: 'year', operator: 'ge', type: 'number', value: '1900' }] };
	for (const extra of [{}, { returnAll: true, sortBy: 'year', sortDirection: 'DESC' }, { output: 'selected', fields: 'ID, title' }, { output: 'raw', include: ['NOTE', 'GRAPH', 'BINARY'] }, { otherScope: '*' }]) {
		await run('record', 'getAll', { collection, filters, returnAll: false, limit: 5, ...extra });
	}
	await run('record', 'search', { collection, searchText: 'desert', graphMatch: `(self:Book_${suffix})`, withDerived: true, filters, limit: 3 });

	const set = { field: [{ field: 'year', type: 'number', value: '1966' }] };
	await run('record', 'update', { collection, recordId, set, unset: 'draft', changes: { note: 'n2', ifVersion: 1 } });
	await run('record', 'update', { collection, recordId, changes: { graph: `SET self:Book_${suffix} MERGE (a:Author_${suffix} {name: 'H'}) CREATE (self)-[:BY]->(a)`, graphNoAuto: true } });
	assert.equal((await run('record', 'update', { collection, selection: 'filter', filters, set }))[0].json.wouldAffect, 1);
	await run('record', 'update', { collection, selection: 'filter', filters, set, dryRun: false, maxAffected: 1 });
	await run('record', 'update', { collection, selection: 'all', set, dryRun: false, maxAffected: 1 });

	await run('binary', 'set', { collection, recordId, binaryProperty: 'data' }, { data: { data: Buffer.from('second').toString('base64'), fileName: 'b.txt' } });
	const [file] = await run('binary', 'download', { collection, recordId });
	assert.equal(Buffer.from(file.binary.data.data, 'base64').toString(), 'second');
	const [part] = await run('binary', 'download', { collection, recordId, partial: true, start: 0, end: 3 });
	assert.equal(part.json.size, 3);
	await run('binary', 'remove', { collection, recordId });
	await assert.rejects(run('binary', 'download', { collection, recordId }), /BIN-NONE/);

	await run('index', 'create', { collection, field: 'year', name: 'ix_y' });
	assert.equal((await run('index', 'getAll', { collection })).length, 1);
	await run('index', 'rebuild', { collection, index: 'ix_y' });
	await run('index', 'delete', { collection, index: 'ix_y' });

	const [evStatus] = await run('evidence', 'status');
	assert.ok(evStatus.json.evidence?.public_key);
	const [checkpoint] = await run('evidence', 'checkpoint');
	assert.ok(checkpoint.json.evidence?.checkpoint);
	await run('evidence', 'check', { collectionName: name });
	const [proved] = await run('evidence', 'proveRecord', { collection, recordId, withPayload: true });
	assert.ok(proved.json.evidence?.proofs?.length);
	await run('evidence', 'proveFind', { collection, filters, limit: 5, fields: 'ID, title', withPayload: false });

	await run('graph', 'query', { cypher: `MATCH (b:Book_${suffix}) RETURN count(b) AS n`, withDerived: true });
	await run('graph', 'write', { cypher: `MATCH (a:Author_${suffix}) SET a.seen = true`, force: true });
	await run('graph', 'write', { cypher: `MATCH (a:Author_${suffix}) SET a.seen = true`, force: true, expect: '1' });

	for (const table of ['BINARIES', 'CHUNKS', 'COLLECTIONS', 'INDEXES', 'NODES', 'PASSAGES', 'RELATIONSHIPS']) {
		await run('systemTable', 'getAll', { table, limit: 3 });
	}
	await run('systemTable', 'getAll', { table: 'COLLECTIONS', filters: { filter: [{ field: 'name', operator: 'eq', value: name }] }, columns: 'name, records', limit: 3 });

	await run('query', 'execute', { statement: `FIND IN ${name} WHERE DOC.year = $y`, parameters: '{"y":1966}' });

	const disc = `${name}_disc`;
	await run('collection', 'create', { name: disc });
	const [d1] = await run('record', 'create', { collection: disc, document: '{"title":"A","author":"Ada"}', note: 'first', graph: '' });
	await run('record', 'create', { collection: disc, document: '{"title":"B","author":"Ada"}', note: 'second', graph: `SET self:Item_${suffix}`, noAuto: true });
	await run('record', 'create', { collection: disc, document: '{"title":"C","author":"Bob"}', note: 'third', graph: '' });
	const insights = await run('discovery', 'discover', { collectionName: disc, kind: 'all', top: 5 });
	const rules = await run('discovery', 'showRules', { collectionName: disc });
	const insightId = insights.find((i) => i.json.id)?.json.id ?? rules.find((r) => r.json.path)?.json.path;
	const rulePath = rules.find((r) => r.json.kind === 'entity')?.json.path ?? rules.find((r) => r.json.path)?.json.path;
	assert.ok(insightId && rulePath, 'discovery produced no insight/rule to prove or pin');
	await run('discovery', 'related', { collection: disc, recordId: d1.json.id, top: 5 });
	await run('discovery', 'proveInsight', { collection: disc, insightId });
	await run('discovery', 'deriveStatus');
	await run('discovery', 'deriveRebuild', { collectionName: disc });
	await run('discovery', 'pinRule', { collection: disc, rulePath });
	await run('discovery', 'dropRule', { collection: disc, rulePath });
	await run('discovery', 'regenerateGraph', { collectionName: disc });
	await run('discovery', 'markSecret', { collection: disc, secretPath: 'author' });
	await run('discovery', 'showSecrets', { collectionName: disc });
	await run('discovery', 'unmarkSecret', { collection: disc, secretPath: 'author' });
	await run('collection', 'delete', { collection: disc, confirm: disc });

	const [token] = await run('token', 'create', { username: 'admin', expires: '2030-01-01T00:00:00Z' });
	await run('token', 'getAll', {});
	await run('token', 'revoke', { tokenId: token.json.token_id });

	for (const op of ['stats', 'compact', 'slow', 'serverInfo']) await run('administration', op);
	await run('administration', 'help', { topic: 'FIND' });
	await run('administration', 'help', {});
	await run('administration', 'reindex', { reindexCollection: name });
	await run('administration', 'backup', { directory: dir('backup') });
	await run('administration', 'export', { directory: dir('export'), collections: name });
	await run('administration', 'import', { directory: dir('export') });
	await run('administration', 'changePassword', { username: 'admin', password: PASSWORD });

	await run('record', 'delete', { collection, recordId });
	const [absence] = await run('evidence', 'proveAbsence', { collection, recordId });
	assert.ok(absence.json.evidence?.kind === 'absence');
	await run('record', 'delete', { collection, selection: 'all' });
});

test('enterprise operations, or a clear refusal', async (t) => {
	const [info] = await run('administration', 'serverInfo');
	const db = `opsdb_${suffix}`;
	const username = `opsu_${suffix}`;
	const password = 'long-enough-password-1';
	if (info.json.edition === 'Community') {
		for (const resource of resources) {
			for (const operation of resource.operations.filter((o) => o.capability)) {
				await assert.rejects(
					run(resource.value, operation.value, { collection, databaseName: db }),
					/requires 4allDB Enterprise/,
				);
			}
		}
		await assert.rejects(
			run('query', 'execute', { statement: 'SHOW USERS' }),
			/requires 4allDB Enterprise/,
		);
		return t.diagnostic('community: refusals checked');
	}
	await run('database', 'create', { name: db });
	await run('database', 'getAll');
	await run('user', 'create', { username, password, role: 'read' });
	await run('user', 'getAll');
	await run('user', 'setRole', { username, role: 'write' });
	await run('user', 'grant', { username, databaseName: db, role: 'write' });
	await run('user', 'revoke', { username, databaseName: db });
	await run('user', 'delete', { username });

	await run('mask', 'create', { maskName: 'm', collection, rules: 'year integer' });
	await run('mask', 'getAll', { collection });
	await run('mask', 'check', { collection });
	await run('collection', 'setStrict', { collection, strict: false });
	await run('mask', 'delete', { maskName: 'm', collection });

	await run('dump', 'create', { directory: dir('dump'), content: 'all' });
	await run('dump', 'create', { directory: dir('dump-some'), content: 'collections', collections: name });
	await run('dump', 'create', { directory: dir('dump-current') });
	await run('administration', 'backupBinaries', { directory: dir('bk'), binaries: dir('bins') });
	await assert.rejects(run('database', 'delete', { databaseName: db, confirm: 'no' }), /Type/);
	await run('database', 'delete', { databaseName: db, confirm: db });
});

test('the "From List" searches of the editor', async () => {
	const fn = {
		getNode: () => ({ name: '4allDB', type: 'fourAllDb', typeVersion: 1, parameters: {} }),
		getNodeParameter: () => collection,
		getCredentials: async () => credentials,
		helpers: { httpRequestWithAuthentication: request },
	};
	const values = async (method, filter) =>
		(await node.methods.listSearch[method].call(fn, filter)).results.map((r) => r.value);
	assert.ok((await values('getCollections', suffix.toUpperCase())).includes(collection));
	await run('index', 'create', { collection, field: 'year', name: 'ix_list' });
	assert.deepEqual(await values('getIndexes'), ['ix_list']);
	const [info] = await run('administration', 'serverInfo');
	if (info.json.edition === 'Enterprise') await values('getDatabases');
	else await assert.rejects(values('getDatabases'), /requires 4allDB Enterprise/);
});

test('cleanup, and nothing was left untested', async () => {
	await assert.rejects(run('collection', 'delete', { collection, confirm: 'x' }), /Type/);
	await run('collection', 'delete', { collection, confirm: collection });
	const [info] = await run('administration', 'serverInfo');
	const expected = resources.flatMap((r) =>
		r.operations
			.filter((o) => !o.capability || info.json.edition === 'Enterprise')
			.map((o) => `${r.value}.${o.value}`),
	);
	assert.deepEqual(expected.filter((o) => !ran.has(o)), []);
});
