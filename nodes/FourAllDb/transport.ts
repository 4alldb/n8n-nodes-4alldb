import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	IN8nHttpFullResponse,
	IPollFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';
import type { Statement } from './query';

export type Fn = IExecuteFunctions | ILoadOptionsFunctions | IPollFunctions;

export type ServerInfo = {
	server: string;
	edition: string;
	user: string;
	role: string;
	capabilities: string[];
	limits: {
		max_statement_bytes: number;
		max_request_bytes: number;
		max_upload_bytes: number;
		max_result_rows: number;
	};
};

export type Result = {
	status: string;
	counts: IDataObject;
	elapsed_ms: number;
	warnings: Array<{ code: string; message: string }>;
	summary?: string;
	ids: string[];
	columns: string[];
	rows: IDataObject[];
	plan?: IDataObject;
	extra?: IDataObject;
};

type ErrorBody = { code?: string; message?: string; hint?: string; fragment?: string };

type Credentials = {
	url: string;
	database: string;
	language: string;
	ignoreSslIssues: boolean;
};

async function request(
	fn: Fn,
	options: Omit<IHttpRequestOptions, 'url'> & { path: string },
): Promise<IN8nHttpFullResponse> {
	const c = await fn.getCredentials<Credentials>('fourAllDbApi');
	const { path, ...rest } = options;
	return (await fn.helpers.httpRequestWithAuthentication.call(fn, 'fourAllDbApi', {
		...rest,
		url: `${c.url.replace(/\/+$/, '')}${path}`,
		skipSslCertificateValidation: c.ignoreSslIssues,
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	})) as IN8nHttpFullResponse;
}

export function apiError(
	fn: Fn,
	status: number,
	body: ErrorBody,
	itemIndex?: number,
	operation = 'This statement',
): NodeApiError {
	const code = body?.code ?? `HTTP ${status}`;
	const message =
		code === '4QL-EDITION'
			? `${operation} requires 4allDB Enterprise. The connected server is Community.`
			: (body?.message ?? 'Unexpected answer from the server');
	const description = [body?.hint, body?.fragment && `Near: ${body.fragment}`]
		.filter(Boolean)
		.join(' ');
	return new NodeApiError(fn.getNode(), (body ?? {}) as JsonObject, {
		message: `${code}: ${message}`,
		description,
		httpCode: String(status),
		itemIndex,
	});
}

const succeeded = (r: IN8nHttpFullResponse) => r.statusCode >= 200 && r.statusCode < 300;

export async function serverInfo(fn: Fn): Promise<ServerInfo> {
	const r = await request(fn, { path: '/v1/server', method: 'GET', json: true });
	if (!succeeded(r)) throw apiError(fn, r.statusCode, r.body as ErrorBody);
	return r.body as unknown as ServerInfo;
}

export type QueryOptions = {
	verbosity?: string;
	itemIndex?: number;
	operation?: string;
	database?: string;
};

async function queryRequest(fn: Fn, statement: Statement, options: QueryOptions) {
	const c = await fn.getCredentials<Credentials>('fourAllDbApi');
	return {
		path: '/v1/query',
		method: 'POST' as const,
		headers: { 'Content-Type': 'application/json' },
		body: {
			text: statement.text,
			params: statement.params,
			language: c.language,
			database: options.database || c.database || 'default',
			...(options.verbosity && { verbosity: options.verbosity }),
		},
	};
}

export async function query(
	fn: Fn,
	statement: Statement,
	options: QueryOptions = {},
): Promise<Result> {
	const r = await request(fn, { ...(await queryRequest(fn, statement, options)), json: true });
	const body = r.body as unknown as Result & ErrorBody;
	if (!succeeded(r)) throw apiError(fn, r.statusCode, body, options.itemIndex, options.operation);
	return body;
}

export type Upload = { id: string; reference: string };

export async function upload(
	fn: IExecuteFunctions,
	name: string,
	body: Buffer | NodeJS.ReadableStream,
	size: number,
	itemIndex: number,
): Promise<Upload> {
	const r = await request(fn, {
		// The server does not read "+" as a space, so the name is encoded here and not by the client.
		path: `/v1/uploads?name=${encodeURIComponent(name)}`,
		method: 'POST',
		headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': size },
		body: body as Buffer,
		// Following redirects would keep every byte sent, to send it again: the file stays a stream.
		disableFollowRedirect: true,
	});
	const json = (typeof r.body === 'string' ? JSON.parse(r.body) : r.body) as unknown as ErrorBody & {
		upload_id: string;
	};
	if (!succeeded(r)) throw apiError(fn, r.statusCode, json, itemIndex);
	return { id: json.upload_id, reference: `upload:${json.upload_id}/${name}` };
}

export async function discard(fn: IExecuteFunctions, upload: Upload): Promise<void> {
	// Best effort: an unused upload expires by itself.
	await request(fn, { path: `/v1/uploads/${upload.id}`, method: 'DELETE' }).catch(() => undefined);
}

export async function download(
	fn: IExecuteFunctions,
	statement: Statement,
	itemIndex: number,
): Promise<{ stream: NodeJS.ReadableStream; headers: IDataObject }> {
	const r = await request(fn, {
		...(await queryRequest(fn, statement, {})),
		body: JSON.stringify((await queryRequest(fn, statement, {})).body),
		encoding: 'stream',
	});
	const stream = r.body as unknown as NodeJS.ReadableStream;
	// A file is told apart by its hash header, never by Content-Type (that is the file's own type).
	if (succeeded(r) && r.headers['x-4alldb-hash']) {
		return { stream, headers: r.headers as IDataObject };
	}
	const text = (await fn.helpers.binaryToBuffer(stream as never)).toString();
	throw apiError(fn, r.statusCode, JSON.parse(text || '{}') as ErrorBody, itemIndex);
}
