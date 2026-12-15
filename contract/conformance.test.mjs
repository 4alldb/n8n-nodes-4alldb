// Black-box conformance of the 4alldb HTTP API v1 (contract/openapi.yaml).
// Creates and drops its own objects: point it at a throwaway server, never at real data.
//
//   BASE_URL=http://127.0.0.1:16181 PASSWORD=... node --test contract/conformance.test.mjs
//
// Optional: DB_USER (admin), WORK_DIR (directory the *server* can write, enables backup/export/
// import/dump), CLI (path of the `4alldb` client) with CLI_PORT, to compare against TCP.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { before, describe, test } from 'node:test';

const BASE = process.env.BASE_URL;
const USER = process.env.DB_USER ?? 'admin';
const PASSWORD = process.env.PASSWORD;
const WORK = process.env.WORK_DIR;
assert.ok(BASE && PASSWORD, 'set BASE_URL and PASSWORD');

const run = randomBytes(3).toString('hex');
const books = `c_books_${run}`;
const films = `c_films_${run}`;
const basic = `Basic ${Buffer.from(`${USER}:${PASSWORD}`).toString('base64')}`;
let auth = basic;
let info;

async function call(method, path, { body, headers = {}, authorization = auth } = {}) {
	const res = await fetch(BASE + path, {
		method,
		body,
		headers: { ...(authorization && { Authorization: authorization }), ...headers },
	});
	const bytes = Buffer.from(await res.arrayBuffer());
	// A download is told apart by X-4alldb-Hash, never by Content-Type (it is the file's own type).
	const isFile = res.headers.has('x-4alldb-hash');
	let json;
	if (!isFile && bytes.length) json = JSON.parse(bytes.toString());
	return { status: res.status, headers: res.headers, bytes, json };
}

const query = (text, params, extra = {}, opts = {}) =>
	call('POST', '/v1/query', {
		body: JSON.stringify({ text, params, ...extra }),
		headers: { 'Content-Type': 'application/json' },
		...opts,
	});

async function ok(text, params, extra, opts) {
	const r = await query(text, params, extra, opts);
	assert.equal(r.status, 200, `${text} -> ${r.status} ${r.bytes.toString().slice(0, 400)}`);
	assert.ok(['ok', 'partial'].includes(r.json.status), `${text}: status ${r.json.status}`);
	for (const k of ['counts', 'elapsed_ms', 'warnings', 'ids', 'columns', 'rows']) {
		assert.ok(k in r.json, `${text}: missing "${k}"`);
	}
	return r.json;
}

async function fails(status, code, text, params, extra, opts) {
	const r = await query(text, params, extra, opts);
	assert.equal(r.status, status, `${text} -> ${r.status} ${r.bytes.toString().slice(0, 400)}`);
	assert.equal(r.json.status, 'error');
	if (code) assert.match(r.json.code, code, `${text}: ${r.json.message}`);
	for (const k of ['message', 'line', 'column', 'fragment', 'hint']) {
		assert.ok(k in r.json, `${text}: error without "${k}"`);
	}
	return r.json;
}

const upload = (name, bytes, opts = {}) =>
	call('POST', `/v1/uploads?name=${encodeURIComponent(name)}`, {
		body: bytes,
		headers: { 'Content-Type': 'application/octet-stream' },
		...opts,
	});

async function uploaded(name, bytes, opts) {
	const r = await upload(name, bytes, opts);
	assert.equal(r.status, 201, r.bytes.toString());
	assert.equal(r.json.size, bytes.length);
	assert.ok(r.json.expires);
	return `upload:${r.json.upload_id}/${name}`;
}

const insert = (coll, doc, note, graph = 'SET self:Item', extra) =>
	ok(`INSERT INTO ${coll} DOC $d NOTE $n GRAPH $g`, { d: doc, n: note, g: graph }, extra);

before(async () => {
	const r = await call('GET', '/v1/server');
	assert.equal(r.status, 200, r.bytes.toString());
	info = r.json;
});

describe('server information and authentication', () => {
	test('GET /v1/server has the documented fields', () => {
		assert.equal(info.product, '4alldb');
		assert.equal(info.api, 1);
		assert.ok(['Community', 'Enterprise'].includes(info.edition));
		assert.equal(info.user, USER);
		assert.equal(info.database, 'default');
		assert.ok(Array.isArray(info.capabilities));
		for (const k of [
			'max_statement_bytes',
			'max_request_bytes',
			'max_upload_bytes',
			'max_result_rows',
			'query_timeout_secs',
		]) {
			assert.equal(typeof info.limits[k], 'number', k);
		}
		assert.equal(info.capabilities.length > 0, info.edition === 'Enterprise');
	});

	test('every route refuses missing and wrong credentials, with a delay', async () => {
		for (const [method, path] of [
			['GET', '/v1/server'],
			['POST', '/v1/query'],
			['POST', '/v1/uploads?name=a'],
			['DELETE', '/v1/uploads/x'],
		]) {
			const none = await call(method, path, { authorization: '' });
			assert.equal(none.status, 401, path);
			assert.equal(none.json.code, 'AUTH-REQUIRED');
			assert.equal(none.headers.get('www-authenticate'), 'Bearer');
			const t = performance.now();
			const bad = await call(method, path, { authorization: 'Bearer nope' });
			assert.equal(bad.status, 401);
			assert.equal(bad.json.code, 'AUTH-FAILED');
			assert.ok(performance.now() - t >= 290, 'no delay');
		}
	});

	test('unknown route, wrong content type, malformed body', async () => {
		assert.equal((await call('GET', '/v1/nothing')).json.code, 'API-NOT-FOUND');
		const text = await call('POST', '/v1/query', { body: '{"text":"STATS"}' });
		assert.deepEqual([text.status, text.json.code], [400, 'API-REQUEST']);
		const broken = await call('POST', '/v1/query', {
			body: '{',
			headers: { 'Content-Type': 'application/json' },
		});
		assert.deepEqual([broken.status, broken.json.code], [400, 'API-REQUEST']);
	});

	test('stateless: SET, USE and FETCH ... TO are refused', async () => {
		await fails(400, /^API-REQUEST$/, "SET LANGUAGE 'pt-BR'");
		await fails(400, /^(API-REQUEST|4QL-)/, 'USE DATABASE other');
		await fails(400, /^API-REQUEST$/, `FETCH BINARY FROM ${books} ID $id TO 'x'`, { id: 'a' });
	});

	test('language of messages follows the request', async () => {
		const en = await fails(404, /4QL-COLL-NOT-FOUND/, 'DESCRIBE nope_x', {}, { language: 'en-US' });
		const pt = await fails(404, /4QL-COLL-NOT-FOUND/, 'DESCRIBE nope_x', {}, { language: 'pt-BR' });
		assert.notEqual(en.message, pt.message);
	});
});

describe('collections, indexes, records', () => {
	let id;

	test('CREATE, ALTER, SHOW, DESCRIBE COLLECTION', async () => {
		await ok(`CREATE COLLECTION ${books} COMPRESSION fast`);
		await ok(`CREATE COLLECTION ${films}`);
		await ok(`CREATE COLLECTION IF NOT EXISTS ${books}`);
		await fails(409, /4QL-COLL-EXISTS/, `CREATE COLLECTION ${books}`);
		await ok(`ALTER COLLECTION ${books} SET COMPRESSION high`);
		const list = await ok('SHOW COLLECTIONS');
		assert.ok(list.rows.some((r) => r.name === books && r.compression === 'high'));
		await ok(`DESCRIBE ${books}`);
	});

	test('INSERT one and many, GET, FIND with parameters, order and paging', async () => {
		const one = await insert(
			books,
			{ title: 'Dune', year: 1965, tags: ['sf'] },
			'Politics and ecology on a desert planet.',
			"SET self:Book MERGE (a:Author_x {name: 'Herbert'}) CREATE (self)-[:WRITTEN_BY]->(a)",
		);
		id = one.ids[0];
		const two = await ok(
			`INSERT INTO ${books} DOC $d1 NOTE $n1 GRAPH $g, DOC $d2 NOTE $n2 GRAPH $g`,
			{
				d1: { title: 'Emma', year: 1815 },
				n1: 'Matchmaking in a village.',
				d2: { title: 'Ulysses', year: 1922 },
				n2: 'One day in Dublin.',
				g: 'SET self:Book',
			},
		);
		assert.equal(two.ids.length, 2);
		const got = await ok(`GET FROM ${books} ID $id`, { id });
		assert.equal(got.rows[0].doc.title, 'Dune');
		// Not an error: no rows plus a warning.
		const none = await ok(`GET FROM ${books} ID $id`, {
			id: '018f3c2e-7a41-7c3b-9d52-4e8a1b6f0c27',
		});
		assert.deepEqual([none.rows.length, none.warnings[0]?.code], [0, 'REC-NOT-FOUND']);
		await fails(400, /4QL-VALUE/, `INSERT INTO ${books} DOC {} NOTE 'n' GRAPH 'SET self:Record'`);
		const found = await ok(
			`FIND IN ${books} WHERE DOC.year > $p0 RETURN DOC.title ORDER BY ID SKIP $s LIMIT $l`,
			{ p0: 1900, s: 1, l: 1 },
		);
		assert.equal(found.rows.length, 1);
		await ok(`FIND IN ${books} WHERE DOC.tags CONTAINS $p OR DOC.year IN [1815]`, { p: 'sf' });
		await ok(`EXPLAIN FIND IN ${books} WHERE DOC.year = 1965`);
	});

	test('search: hybrid, vector, lexical, graph match', async () => {
		for (const mode of ['HYBRID', 'VECTOR', 'LEXICAL']) {
			const r = await ok(
				`FIND IN ${books} WHERE NOTE NEAR $q USING ${mode} MIN SCORE 0 TOP 10 RETURN DOC.title, SCORE`,
				{ q: 'desert planet' },
			);
			assert.ok(r.rows.length >= 1, mode);
		}
		const g = await ok(`FIND IN ${books} WHERE GRAPH MATCH (self)-[:WRITTEN_BY]->(:Author_x)`);
		assert.equal(g.rows.length, 1);
	});

	test('trigger query: filter and order by META.updated', async () => {
		const all = await ok(
			`FIND IN ${books} RETURN ID, META.updated ORDER BY META.updated DESC, ID LIMIT 1`,
		);
		const mark = Object.values(all.rows[0]).find((v) => String(v).includes('T'));
		const since = await ok(`FIND IN ${books} WHERE META.updated >= $m RETURN DOC.title`, {
			m: mark,
		});
		assert.ok(since.rows.length >= 1 && since.rows.length < 4);
	});

	test('indexes', async () => {
		await ok(`CREATE INDEX ix_year ON ${books} (year)`);
		await ok(`CREATE UNIQUE INDEX ON ${books} (title)`);
		await fails(409, /4QL-INDEX-EXISTS/, `CREATE INDEX ix_year ON ${books} (year)`);
		await fails(409, /4QL-INDEX-UNIQUE/, `INSERT INTO ${books} DOC $d NOTE 'x' GRAPH 'SET self:B'`, {
			d: { title: 'Dune' },
		});
		await ok(`REBUILD INDEX ix_year ON ${books}`);
		assert.equal((await ok(`SHOW INDEXES ON ${books}`)).rows.length, 2);
		await ok(`DROP INDEX ix_year ON ${books}`);
		await fails(404, /4QL-INDEX-NOT-FOUND/, `DROP INDEX ix_year ON ${books}`);
	});

	test('UPDATE actions and version conflict', async () => {
		await ok(`UPDATE ${books} ID $id SET DOC.year = $y, UNSET DOC.tags`, { id, y: 1966 });
		await ok(`UPDATE ${books} ID $id NOTE $n`, { id, n: 'Spice and sandworms.' });
		await ok(`UPDATE ${books} ID $id GRAPH $g`, { id, g: 'SET self:Novel' });
		await ok(`UPDATE ${books} ID $id REPLACE DOC $d`, { id, d: { title: 'Dune', year: 1965 } });
		await fails(409, /REC-VERSION-CONFLICT/, `UPDATE ${books} ID $id IF VERSION 1 SET DOC.a = 1`, {
			id,
		});
	});

	test('mass writes: single collection commits without EXPECT, multi scope is a dry run', async () => {
		await insert(films, { t: 'a', old: true }, 'x');
		const dry = await ok(`UPDATE ${books}, ${films} WHERE DOC.old = true SET DOC.seen = true`);
		assert.ok(dry.extra?.dry_run, JSON.stringify(dry));
		assert.equal(
			(await ok(`FIND IN ${films} WHERE DOC.seen = true`)).rows.length,
			0,
			'dry run wrote',
		);
		await ok(`UPDATE ${films} WHERE DOC.old = true SET DOC.seen = true`);
		assert.equal((await ok(`FIND IN ${films} WHERE DOC.seen = true`)).rows.length, 1);
		await fails(409, /4QL-EXPECT-MISMATCH/, `DELETE FROM ${films} ALL EXPECT 9`);
		await fails(400, /4QL-UNSAFE-DELETE/, `DELETE FROM ${films}`);
		await ok(`DELETE FROM ${films} ALL`);
	});

	test('errors keep position and hint; a missing parameter is named', async () => {
		const e = await fails(400, /4QL-SYNTAX/, 'FIND INN x');
		assert.equal(typeof e.line, 'number');
		await fails(400, /4QL-PARAM-MISSING/, `GET FROM ${books} ID $id`);
		await fails(400, /4QL-SYNTAX-005/, 'STATS; STATS');
	});

	test('system tables', async () => {
		for (const kind of [
			'COLLECTIONS',
			'BINARIES',
			'INDEXES',
			'NODES',
			'RELATIONSHIPS',
			'PASSAGES',
			'CHUNKS',
		]) {
			await ok(`FIND ${kind} LIMIT 5`);
		}
	});

	test('CYPHER and GRAPH WRITE (dry run without EXPECT)', async () => {
		await insert(books, { title: 'Graph' }, 'n', "SET self:Book MERGE (a:Author_x {name: 'Herbert'})");
		const r = await ok("CYPHER $$ MATCH (a:Author_x {name: 'Herbert'}) RETURN a.name $$");
		assert.equal(r.rows.length, 1);
		await fails(400, /4QL-CYPHER-READONLY/, 'CYPHER $$ CREATE (a:Zed) $$');
		const w = "GRAPH WRITE $$ MATCH (a:Author_x {name: 'Herbert'}) SET a.born = 1920 $$";
		// The node belongs to a record: changing it needs FORCE (admin).
		await fails(400, /4QL-GRAPH-OWNERSHIP/, w);
		await ok(`${w} FORCE`);
		const born = "CYPHER $$ MATCH (a:Author_x) RETURN a.born AS born $$";
		assert.equal((await ok(born)).rows[0].born ?? null, null, 'dry run wrote');
		await ok(`${w} EXPECT 1 FORCE`);
		assert.equal((await ok(born)).rows[0].born, 1920);
	});

	test('rendering options', async () => {
		const full = await ok(`GET FROM ${books} ID $id`, { id }, { verbosity: 'full' });
		assert.ok(full.rows[0].note && full.rows[0].graph);
		await ok(`GET FROM ${books} ID $id`, { id }, { verbosity: 'quiet' });
		await ok(`FIND IN ${books}`, {}, { verbosity: 'debug' });
	});
});

describe('binaries', () => {
	const data = randomBytes(3 << 20);
	// Space, plus and accents: what a naive query-string encoder gets wrong.
	const name = 'relatório 1+1 final.bin';
	let id;

	test('upload, insert, download, range', async () => {
		const f = await uploaded(name, data);
		const r = await ok(`INSERT INTO ${books} DOC {} NOTE 'n' GRAPH 'SET self:File' BINARY STREAM $f`, {
			f,
		});
		id = r.ids[0];
		const d = await query(`FETCH BINARY FROM ${books} ID $id`, { id });
		assert.equal(d.status, 200);
		assert.ok(d.bytes.equals(data));
		assert.equal(decodeURIComponent(d.headers.get('x-4alldb-name')), name);
		assert.equal(Number(d.headers.get('content-length')), data.length);
		assert.ok(d.headers.get('x-4alldb-hash'));
		const part = await query(`FETCH BINARY FROM ${books} ID $id RANGE 10..30`, { id });
		assert.ok(part.bytes.equals(data.subarray(10, 30)));
		const past = await query(`FETCH BINARY FROM ${books} ID $id RANGE 0..999999999`, { id });
		assert.match(past.headers.get('x-4alldb-warnings') ?? '', /BIN-RANGE-TRUNCATED/);
	});

	test('a stored JSON file is still recognised as a file', async () => {
		const json = Buffer.from('{"status":"error"}');
		const f = await uploaded('data.json', json);
		await ok(`UPDATE ${books} ID $id BINARY STREAM $f`, { id, f });
		const d = await query(`FETCH BINARY FROM ${books} ID $id`, { id });
		assert.ok(d.bytes.equals(json));
		assert.ok(d.headers.get('x-4alldb-hash'));
	});

	test('an upload is used once, survives a failed statement and can be discarded', async () => {
		const f = await uploaded('a.txt', Buffer.from('a'));
		await fails(404, /4QL-COLL-NOT-FOUND/, `UPDATE nope_x ID $id BINARY STREAM $f`, { id, f });
		await ok(`UPDATE ${books} ID $id BINARY STREAM $f`, { id, f });
		await fails(404, /BIN-UPLOAD-NOT-FOUND/, `UPDATE ${books} ID $id BINARY STREAM $f`, { id, f });
		const g = await uploaded('b.txt', Buffer.from('b'));
		const gid = g.slice(7).split('/')[0];
		assert.equal((await call('DELETE', `/v1/uploads/${gid}`)).status, 204);
		assert.equal((await call('DELETE', `/v1/uploads/${gid}`)).status, 404);
		await ok(`UPDATE ${books} ID $id REMOVE BINARY`, { id });
		await fails(404, /BIN-NONE|4QL|BIN/, `FETCH BINARY FROM ${books} ID $id`, { id }).catch(
			async () => fails(400, /BIN-NONE/, `FETCH BINARY FROM ${books} ID $id`, { id }),
		);
	});

	test('names with directories are refused', async () => {
		for (const bad of ['../x', 'a/b', '..', '']) {
			const r = await upload(bad, Buffer.from('x'));
			assert.equal(r.status, 400, bad);
		}
	});
});

describe('administration', () => {
	test('STATS, HELP, SHOW SLOW, REINDEX, COMPACT, password', async () => {
		assert.ok((await ok('STATS')).rows.length > 5);
		await ok('HELP');
		await ok('HELP FIND');
		await ok('SHOW SLOW');
		await ok(`REINDEX ${books}`);
		await ok('COMPACT');
		await ok(`ALTER USER ${USER} SET PASSWORD $pw`, { pw: PASSWORD });
	});

	test('tokens: create, use as Bearer, show, revoke', async () => {
		const made = await ok(`CREATE TOKEN FOR ${USER}`);
		const { token_id, token } = made.rows[0];
		const bearer = `Bearer ${token}`;
		assert.equal((await call('GET', '/v1/server', { authorization: bearer })).status, 200);
		const list = await ok(`SHOW TOKENS FOR ${USER}`);
		assert.ok(list.rows.some((r) => r.token_id === token_id && !JSON.stringify(r).includes(token)));
		await ok('REVOKE TOKEN $id', { id: token_id });
		assert.equal((await call('GET', '/v1/server', { authorization: bearer })).status, 401);
	});

	test('backup, export, import', { skip: !WORK && 'set WORK_DIR' }, async () => {
		await ok(`BACKUP TO '${WORK}/backup-${run}'`);
		await ok(`EXPORT ${books} TO '${WORK}/export-${run}'`);
		await ok(`IMPORT FROM '${WORK}/export-${run}' DRY RUN`);
		await ok(`IMPORT FROM '${WORK}/export-${run}' RENAME COLLECTION ${books} TO ${books}_copy`);
		await ok(`DROP COLLECTION ${books}_copy`);
	});

	test('same answer as the TCP client', { skip: !process.env.CLI && 'set CLI' }, async () => {
		const text = `FIND IN ${books} RETURN DOC.title ORDER BY ID`;
		const out = execFileSync(
			process.env.CLI,
			['--port', process.env.CLI_PORT, '--json', '-c', text],
			{ env: { ...process.env, FOURALLDB_USER: USER, FOURALLDB_PASSWORD: PASSWORD } },
		);
		assert.deepEqual((await ok(text)).rows, JSON.parse(out.toString()).rows);
	});
});

describe('enterprise', () => {
	const statements = [
		`CREATE DATABASE d_${run}`,
		'SHOW DATABASES',
		`DROP DATABASE d_${run} CONFIRM 'd_${run}'`,
		`CREATE USER u_${run} PASSWORD $pw ROLE read`,
		'SHOW USERS',
		`DROP USER u_${run}`,
		`GRANT read ON DATABASE d_${run} TO u_${run}`,
		`REVOKE ON DATABASE d_${run} FROM u_${run}`,
		'CREATE MASK m ON x (a string)',
		'SHOW MASKS ON x',
		'CHECK MASK ON x',
		'DROP MASK m ON x',
		'ALTER COLLECTION x SET STRICT',
		"DUMP TO '/nonexistent/x'",
		"BACKUP TO '/nonexistent/x' BINARIES TO '/nonexistent/y'",
	];

	test('community refuses every enterprise statement and database', async (t) => {
		if (info.edition !== 'Community') return t.skip();
		const seen = {};
		for (const s of statements) {
			const r = await query(s, { pw: 'long-enough-password-1' });
			assert.notEqual(r.status, 200, s);
			seen[s.replaceAll(run, '')] = `${r.status} ${r.json.code}`;
		}
		t.diagnostic(JSON.stringify(seen, null, 1));
		await fails(403, /4QL-EDITION/, 'STATS', {}, { database: 'other' });
	});

	test('databases, users, roles, grants, masks, dump', async (t) => {
		if (info.edition !== 'Enterprise') return t.skip();
		const db = `d_${run}`;
		const user = `u_${run}`;
		const password = 'long-enough-password-1';
		const as = (p) => ({ authorization: `Basic ${Buffer.from(`${user}:${p}`).toString('base64')}` });

		await ok(`CREATE DATABASE ${db}`);
		assert.ok(JSON.stringify((await ok('SHOW DATABASES')).rows).includes(db));
		await ok('CREATE COLLECTION orders', {}, { database: db });
		await ok(`CREATE USER ${user} PASSWORD $pw ROLE read`, { pw: password });
		await ok('SHOW USERS');
		const who = await call('GET', '/v1/server', as(password));
		assert.deepEqual([who.status, who.json.role], [200, 'read']);
		await fails(403, /FORBIDDEN/, 'CREATE COLLECTION mine', {}, {}, as(password));
		assert.equal((await upload('a', Buffer.from('a'), as(password))).status, 403);
		await ok(`GRANT write ON DATABASE ${db} TO ${user}`);
		await ok(
			"INSERT INTO orders DOC {} NOTE 'n' GRAPH 'SET self:O'",
			{},
			{ database: db },
			as(password),
		);
		await ok(`REVOKE ON DATABASE ${db} FROM ${user}`);
		await ok(`ALTER USER ${user} SET ROLE write`);
		await ok(`ALTER USER ${user} SET PASSWORD $pw`, { pw: `${password}x` });
		await ok(`CREATE TOKEN FOR ${user}`);
		await ok(`DROP USER ${user}`);

		const at = { database: db };
		await ok('CREATE MASK m ON orders (number integer REQUIRED, KEY (number))', {}, at).catch(
			// Existing records are checked when the mask is created.
			async () => {
				await ok('DELETE FROM orders ALL', {}, at);
				await ok('CREATE MASK m ON orders (number integer REQUIRED, KEY (number))', {}, at);
			},
		);
		await ok('SHOW MASKS ON orders', {}, at);
		await ok('CHECK MASK ON orders', {}, at);
		await ok('ALTER COLLECTION orders SET STRICT', {}, at);
		await fails(422, /MASK-VIOLATION/, "INSERT INTO orders DOC {} NOTE 'n' GRAPH 'SET self:O'", {}, at);
		await ok('ALTER COLLECTION orders SET NOT STRICT', {}, at);
		if (WORK) {
			await ok(`DUMP ALL DATABASES TO '${WORK}/dump-${run}'`);
			await ok(`BACKUP TO '${WORK}/backup-bin-${run}' BINARIES TO '${WORK}/bin-${run}'`);
		}
		await ok('DROP MASK m ON orders', {}, at);
		await ok(`DROP DATABASE ${db} CONFIRM '${db}'`);
	});
});

describe('limits and robustness', () => {
	test('oversized statement and request', async () => {
		const big = 'x'.repeat(info.limits.max_statement_bytes + 1);
		await fails(413, /SRV-STATEMENT-LIMIT/, `FIND IN ${books} WHERE DOC.a = '${big}'`);
		const r = await query('STATS', { p: 'x'.repeat(info.limits.max_request_bytes) }).catch(
			(e) => e,
		);
		// Either the documented 413 or a broken pipe while still sending (trap G3).
		assert.ok(r.status === 413 || r instanceof Error, String(r.status));
	});

	// Idle keep-alive connections hold a slot (shared with TCP) for up to 10 s.
	test('a burst only ever fails with SRV-CONN-LIMIT and the server recovers', async (t) => {
		const all = await Promise.all(Array.from({ length: 200 }, () => query(`FIND IN ${books}`)));
		const bad = all.filter((r) => r.status !== 200 && r.json.code !== 'SRV-CONN-LIMIT');
		assert.equal(bad.length, 0, bad[0]?.bytes.toString());
		t.diagnostic(`SRV-CONN-LIMIT: ${all.filter((r) => r.status === 503).length} of 200`);
		await new Promise((r) => setTimeout(r, 11_000));
		await ok('STATS');
	});

	test('a client that leaves mid-upload leaves the server healthy', async () => {
		const stop = new AbortController();
		const body = new ReadableStream({
			start(c) {
				c.enqueue(new Uint8Array(1 << 20));
				setTimeout(() => stop.abort(), 100);
			},
		});
		await assert.rejects(
			fetch(`${BASE}/v1/uploads?name=half`, {
				method: 'POST',
				body,
				duplex: 'half',
				signal: stop.signal,
				headers: { Authorization: auth },
			}),
		);
		await ok('STATS');
	});

	test('cleanup', async () => {
		await ok(`DROP COLLECTION ${books}`);
		await ok(`DROP COLLECTION IF EXISTS ${films}`);
		await fails(404, /4QL-COLL-NOT-FOUND/, `DROP COLLECTION ${films}`);
		assert.equal((await ok('FIND COLLECTIONS')).rows.filter((r) => r.name.endsWith(run)).length, 0);
	});
});
