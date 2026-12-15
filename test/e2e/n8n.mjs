// A throwaway n8n (real image) with the built package installed as a community node.
// Needs Docker on Linux (host network). N8N_IMAGE, N8N_PORT and BINARY_MODE are optional.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const { BASE_URL, PASSWORD } = process.env;
assert.ok(BASE_URL && PASSWORD, 'set BASE_URL and PASSWORD');
export const IMAGE = process.env.N8N_IMAGE ?? 'n8nio/n8n:3.5.8';
export const suffix = randomBytes(3).toString('hex');
const PORT = process.env.N8N_PORT ?? '25678';

export const credential = {
	id: 'e2ecred',
	name: 'e2e 4allDB',
	type: 'fourAllDbApi',
	data: {
		url: BASE_URL,
		authentication: 'password',
		user: 'admin',
		password: PASSWORD,
		database: 'default',
		language: 'en-US',
	},
};

export const byName = (value) => ({ __rl: true, mode: 'name', value });

export function fourAllDb(name, x, resource, operation, parameters, extra) {
	return {
		id: name,
		name,
		position: [x, 0],
		type: '@apolosan/n8n-nodes-4alldb.fourAllDb',
		typeVersion: 1,
		parameters: { resource, operation, ...parameters },
		credentials: { fourAllDbApi: { id: credential.id, name: credential.name } },
		...extra,
	};
}

export function chain(id, nodes) {
	const connections = Object.fromEntries(
		nodes
			.slice(0, -1)
			.map((n, i) => [n.name, { main: [[{ node: nodes[i + 1].name, type: 'main', index: 0 }]] }]),
	);
	return { id, name: id, nodes, connections, active: false, settings: { executionOrder: 'v1' } };
}

export async function startN8n(workflow, { files = {} } = {}) {
	const root = join(import.meta.dirname, '..', '..');
	const work = mkdtempSync(join(tmpdir(), 'n8n-e2e-'));
	const home = join(work, 'home');
	const pkg = join(home, '.n8n', 'nodes', 'node_modules', '@apolosan', 'n8n-nodes-4alldb');
	mkdirSync(pkg, { recursive: true });
	cpSync(join(root, 'dist'), join(pkg, 'dist'), { recursive: true });
	cpSync(join(root, 'package.json'), join(pkg, 'package.json'));
	mkdirSync(join(home, '.n8n-files'), { recursive: true });
	for (const [name, content] of Object.entries(files)) {
		writeFileSync(join(home, '.n8n-files', name), content);
	}
	writeFileSync(join(home, 'credential.json'), JSON.stringify([credential]));
	writeFileSync(join(home, 'workflow.json'), JSON.stringify([workflow]));
	execFileSync('chown', ['-R', '1000:1000', home]);
	chmodSync(work, 0o755);

	const container = `n8n-e2e-${suffix}`;
	const docker = (args) =>
		execFileSync('docker', args, {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'pipe'],
			maxBuffer: 64 << 20,
		});
	// n8n 3 creates its encryption key when the server starts, so the CLI runs beside a live server.
	docker([
		'run', '-d', '--name', container, '--network', 'host',
		'-v', `${home}:/home/node/`,
		'-e', `N8N_PORT=${PORT}`,
		'-e', 'N8N_ENCRYPTION_KEY=e2e-only-key',
		'-e', 'N8N_DIAGNOSTICS_ENABLED=false',
		'-e', 'N8N_UNVERIFIED_PACKAGES_ENABLED=true',
		'-e', 'N8N_RUNNERS_BROKER_PORT=25679',
		'-e', `N8N_DEFAULT_BINARY_DATA_MODE=${process.env.BINARY_MODE ?? 'filesystem'}`,
		IMAGE,
	]);
	const stop = () => {
		docker(['rm', '-f', container]);
		rmSync(work, { recursive: true, force: true });
	};
	// The CLI shares the SQLite file with the live server: retry while it is locked.
	const n8n = (...args) => {
		for (let attempt = 1; ; attempt++) {
			try {
				return docker(['exec', '-e', 'N8N_RUNNERS_BROKER_PORT=25681', container, 'n8n', ...args]);
			} catch (error) {
				if (attempt >= 6 || !`${error.stdout}${error.stderr}`.includes('SQLITE_BUSY')) throw error;
				Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000);
			}
		}
	};
	const ready = async () => {
		for (let i = 0; i < 600; i++) {
			const ok = await fetch(`http://127.0.0.1:${PORT}/healthz/readiness`).then(
				(r) => r.ok,
				() => false,
			);
			if (ok) return;
			await new Promise((r) => setTimeout(r, 1000));
		}
		throw new Error(docker(['logs', '--tail', '50', container]));
	};

	try {
		await ready();
		n8n('import:credentials', '--input=/home/node/credential.json');
		n8n('import:workflow', '--input=/home/node/workflow.json');
	} catch (error) {
		stop();
		throw error;
	}

	const importWorkflow = (other) => {
		writeFileSync(join(home, 'other.json'), JSON.stringify([other]));
		n8n('import:workflow', '--input=/home/node/other.json');
	};

	/** Runs a workflow once and returns the result of each node. */
	const execute = (id = workflow.id) => {
		let output;
		try {
			output = n8n('execute', `--id=${id}`, '--rawOutput');
		} catch (error) {
			output = `${error.stdout}\n${error.stderr}`;
		}
		const start = output.indexOf('{\n');
		assert.ok(start >= 0, output.slice(-4000));
		const run = JSON.parse(output.slice(start, output.lastIndexOf('}') + 1)).data.resultData;
		assert.ok(!run.error, JSON.stringify(run.error, null, 1)?.slice(0, 3000));
		const output_of = (name) => {
			const result = run.runData[name]?.[0];
			assert.ok(result && !result.error, `${name}: ${JSON.stringify(result?.error)?.slice(0, 1500)}`);
			return result.data.main[0].map((i) => i.json);
		};
		output_of.runData = run.runData;
		return output_of;
	};

	const publish = async () => {
		n8n('publish:workflow', `--id=${workflow.id}`);
		docker(['restart', container]);
		await ready();
	};

	return { container, docker, execute, importWorkflow, publish, stop };
}
