// Behaviour a client of the HTTP API has to cope with (traps G3-G5) and large binaries.
// Throwaway server only.
//
//   BASE_URL=... PASSWORD=... [SERVER_PID=...] [LARGE_MB=500] node --test contract/traps.test.mjs
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import { test } from 'node:test';

const BASE = process.env.BASE_URL;
const PASSWORD = process.env.PASSWORD;
assert.ok(BASE && PASSWORD, 'set BASE_URL and PASSWORD');
const auth = `Basic ${Buffer.from(`admin:${PASSWORD}`).toString('base64')}`;
const coll = `c_traps_${randomBytes(3).toString('hex')}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** node:http, like the client n8n uses; `body` may be a Buffer or an async iterable. */
function send(method, path, { body, headers = {}, agent = false, authorization = auth } = {}) {
	return new Promise((resolve, reject) => {
		let answered = false;
		const req = http.request(
			BASE + path,
			{ method, agent, headers: { Authorization: authorization, ...headers } },
			(res) => {
				answered = true;
				const chunks = [];
				res.on('data', (c) => chunks.push(c));
				res.on('end', () =>
					resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }),
				);
				res.on('error', reject);
			},
		);
		req.on('error', (e) => answered || reject(e));
		if (!body || Buffer.isBuffer(body)) return req.end(body);
		(async () => {
			for await (const c of body) {
				if (req.destroyed || answered) break;
				if (!req.write(c)) await new Promise((r) => (req.once('drain', r), req.once('close', r)));
			}
			req.end();
		})().catch(reject);
	});
}

const query = async (text, params, opts = {}) => {
	const r = await send('POST', '/v1/query', {
		body: Buffer.from(JSON.stringify({ text, params, ...opts.payload })),
		headers: { 'Content-Type': 'application/json' },
		...opts,
	});
	return { ...r, json: r.headers['x-4alldb-hash'] ? undefined : JSON.parse(r.body) };
};

test('G5: wrongly typed params and database are ignored, not refused', async () => {
	const p = await query('STATS', [1, 2]);
	assert.equal(p.status, 200);
	const d = await query('STATS', {}, { payload: { database: 5 } });
	assert.equal(d.status, 200);
});

for (const [label, authorization] of [
	['401 with a large body', 'Bearer nope'],
	['413 above max_upload_bytes', auth],
]) {
	test(`G3: ${label} - answer or broken pipe?`, async (t) => {
		const seen = {};
		for (const declared of [true, false]) {
			for (let i = 0; i < 5; i++) {
				const size = 8 << 20;
				const chunk = Buffer.alloc(64 << 10);
				async function* body() {
					for (let n = 0; n < size; n += chunk.length) yield chunk;
				}
				const key = declared ? 'content-length' : 'chunked';
				const out = await send('POST', '/v1/uploads?name=a', {
					authorization,
					body: body(),
					headers: declared ? { 'Content-Length': size } : {},
				}).then(
					(r) => String(r.status),
					(e) => e.code ?? e.message,
				);
				(seen[key] ??= []).push(out);
			}
		}
		t.diagnostic(JSON.stringify(seen));
	});
}

test('G4: reusing a keep-alive connection around the 10 s idle limit', async (t) => {
	const seen = [];
	for (const idle of [8000, 9900, 9990, 10000, 10010, 10100, 11000]) {
		const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
		await query('STATS', {}, { agent });
		await sleep(idle);
		const out = await query('STATS', {}, { agent }).then(
			(r) => r.status,
			(e) => e.code ?? e.message,
		);
		seen.push(`${idle}ms:${out}`);
		agent.destroy();
	}
	t.diagnostic(seen.join(' '));
});

const rss = () =>
	process.env.SERVER_PID &&
	Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${process.env.SERVER_PID}/status`))[1]) >> 10;

test('a large binary goes up and comes back intact', async (t) => {
	const mb = Number(process.env.LARGE_MB ?? 64);
	assert.equal((await query(`CREATE COLLECTION ${coll} COMPRESSION fast`)).status, 200);
	const sent = createHash('sha256');
	async function* body() {
		for (let i = 0; i < mb; i++) {
			const c = randomBytes(1 << 20);
			sent.update(c);
			yield c;
		}
	}
	let peak = rss() || 0;
	const before = peak;
	const watch = setInterval(() => (peak = Math.max(peak, rss() || 0)), 200);
	try {
		const up = await send('POST', '/v1/uploads?name=big.bin', {
			body: body(),
			headers: { 'Content-Length': mb << 20 },
		});
		assert.equal(up.status, 201, up.body.toString());
		const r = await query(
			`INSERT INTO ${coll} DOC {} NOTE 'n' GRAPH 'SET self:Big' BINARY STREAM $f`,
			{ f: `upload:${JSON.parse(up.body).upload_id}/big.bin` },
		);
		assert.equal(r.status, 200, r.body.toString());
		const down = await query(`FETCH BINARY FROM ${coll} ID $id`, { id: r.json.ids[0] });
		assert.equal(down.status, 200);
		assert.equal(createHash('sha256').update(down.body).digest('hex'), sent.digest('hex'));
		if (before) t.diagnostic(`${mb} MiB; server RSS ${before} -> peak ${peak} MiB`);
	} finally {
		clearInterval(watch);
		await query(`DROP COLLECTION IF EXISTS ${coll}`);
	}
});
