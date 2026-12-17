import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
} from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import type { Filter, Statement } from '../query';
import { ident, int, Params, where } from '../query';
import { query, type QueryOptions, type Result } from '../transport';

export type Ctx = {
	fn: IExecuteFunctions;
	i: number;
	get: <T = string>(name: string, fallback?: unknown) => T;
	send: (statement: Statement, options?: QueryOptions) => Promise<Result>;
	fail: (message: string, description?: string) => NodeOperationError;
};

export type Operation = {
	name: string;
	value: string;
	action: string;
	description: string;
	/** Enterprise capability the connected server must report. */
	capability?: string;
	properties: INodeProperties[];
	run?: (ctx: Ctx) => Promise<INodeExecutionData[]>;
	/** Set instead of `run` when the operation handles all input items at once. */
	runAll?: (fn: IExecuteFunctions) => Promise<INodeExecutionData[]>;
};

export type Resource = {
	name: string;
	value: string;
	notice?: string;
	operations: Operation[];
};

export function context(fn: IExecuteFunctions, i: number, operation: string): Ctx {
	return {
		fn,
		i,
		get: <T>(name: string, fallback?: unknown) =>
			fn.getNodeParameter(name, i, fallback, { extractValue: true }) as T,
		send: (statement, options) => query(fn, statement, { itemIndex: i, operation, ...options }),
		fail: (message, description) =>
			new NodeOperationError(fn.getNode(), message, { itemIndex: i, description }),
	};
}

export const item = (ctx: Ctx, json: IDataObject): INodeExecutionData => ({
	json,
	pairedItem: { item: ctx.i },
});

const warned = (r: Result): IDataObject =>
	r.warnings.length ? { _warnings: r.warnings.map((w) => `${w.code}: ${w.message}`) } : {};

/** One item per row; `extra` holds what a statement without rows returns. */
export function rowItems(ctx: Ctx, r: Result): INodeExecutionData[] {
	return r.rows.map((row) => item(ctx, row));
}

/** One item with the outcome of a statement that returns no rows. */
export function summaryItem(ctx: Ctx, r: Result): INodeExecutionData[] {
	return [
		item(ctx, {
			success: true,
			...r.counts,
			...(r.ids.length && { ids: r.ids }),
			...(r.summary && { summary: r.summary }),
			...warned(r),
		}),
	];
}

/** Outcome of an evidence or derived statement, keeping rows and the evidence bundle. */
export function evidenceItem(ctx: Ctx, r: Result): INodeExecutionData[] {
	return [
		item(ctx, {
			success: true,
			...r.counts,
			...(r.rows.length && { rows: r.rows }),
			...(r.extra?.evidence && { evidence: r.extra.evidence as IDataObject }),
			...(r.extra?.derived && { derived: r.extra.derived as IDataObject }),
			...(r.summary && { summary: r.summary }),
			...warned(r),
		}),
	];
}

/** Rows if there are any, else the summary. */
export const anyItems = (ctx: Ctx, r: Result) =>
	r.rows.length ? rowItems(ctx, r) : summaryItem(ctx, r);

/** A record row as `{ id, ...document }` (Simplified) or the row as sent by the server. */
export function recordItems(ctx: Ctx, r: Result): INodeExecutionData[] {
	const output = ctx.get('output', 'simplified');
	if (output === 'raw') return [item(ctx, r as unknown as IDataObject)];
	return r.rows.map((row) => {
		if (output !== 'simplified') return item(ctx, row);
		const { id, doc, ...rest } = row as IDataObject & { doc?: IDataObject };
		return item(ctx, { id, ...doc, ...rest });
	});
}

export function locator(
	displayName: string,
	name: string,
	method: string,
	placeholder: string,
): INodeProperties {
	return {
		displayName,
		name,
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		required: true,
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: { searchListMethod: method, searchable: true },
			},
			{ displayName: 'By Name', name: 'name', type: 'string', placeholder },
		],
	};
}

export const collection = locator('Collection', 'collection', 'getCollections', 'e.g. books');

export const collectionName = (ctx: Ctx) => ident(ctx.get('collection'), 'collection');

export const text = (
	displayName: string,
	name: string,
	placeholder: string,
	extra: Partial<INodeProperties> = {},
): INodeProperties => ({
	displayName,
	name,
	type: 'string',
	default: '',
	placeholder,
	required: true,
	...extra,
});

export const notice = (displayName: string, name: string): INodeProperties => ({
	displayName,
	name,
	type: 'notice',
	default: '',
});

export const conditionProperties: INodeProperties[] = [
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		default: {},
		placeholder: 'Add Filter',
		description: 'Conditions over the document. Values travel as parameters, never inside the text.',
		options: [
			{
				displayName: 'Filter',
				name: 'filter',
				values: [
					{
						displayName: 'Field',
						name: 'field',
						type: 'string',
						default: '',
						placeholder: 'e.g. year, author.name or META.updated',
					},
					{
						displayName: 'Operator',
						name: 'operator',
						type: 'options',
						options: [
							{ name: 'Contains', value: 'contains' },
							{ name: 'Does Not Exist', value: 'notExists' },
							{ name: 'Equal', value: 'eq' },
							{ name: 'Exists', value: 'exists' },
							{ name: 'Greater Than', value: 'gt' },
							{ name: 'Greater Than or Equal', value: 'ge' },
							{ name: 'Is One Of', value: 'in' },
							{ name: 'Less Than', value: 'lt' },
							{ name: 'Less Than or Equal', value: 'le' },
							{ name: 'Not Equal', value: 'ne' },
						],
						default: 'eq',
					},
					{
						displayName: 'Value Type',
						name: 'type',
						type: 'options',
						options: [
							{ name: 'Boolean', value: 'boolean' },
							{ name: 'JSON', value: 'json' },
							{ name: 'Null', value: 'null' },
							{ name: 'Number', value: 'number' },
							{ name: 'String', value: 'string' },
						],
						default: 'string',
						description: 'Values of different types never match each other',
					},
					{
						displayName: 'Value',
						name: 'value',
						type: 'string',
						default: '',
						placeholder: 'e.g. 1965, or ["a", "b"] for Is One Of',
					},
				],
			},
		],
	},
	{
		displayName: 'Combine Filters',
		name: 'combine',
		type: 'options',
		options: [
			{ name: 'AND', value: 'AND' },
			{ name: 'OR', value: 'OR' },
		],
		default: 'AND',
	},
	{
		displayName: 'Raw 4QL Condition',
		name: 'rawCondition',
		type: 'string',
		default: '',
		placeholder: "e.g. DOC.year >= 1960 AND NOT DOC.draft EXISTS",
		description:
			'Added with AND. This text is part of the statement: do not build it from untrusted data.',
	},
];

export function filtersOf(ctx: Ctx): Filter[] {
	return ctx.get<{ filter?: Filter[] }>('filters', {}).filter ?? [];
}

export function conditionOf(ctx: Ctx, p: Params, extra: string[] = []): string {
	return where(p, filtersOf(ctx), ctx.get('combine', 'AND'), ctx.get('rawCondition', ''), extra);
}

export const maxAffected: INodeProperties = {
	displayName: 'Max Affected',
	name: 'maxAffected',
	type: 'number',
	typeOptions: { minValue: 1 },
	default: 1,
	description: 'The statement changes nothing if it would affect more records than this',
};

export const limitClause = (ctx: Ctx, name: string, keyword: string) =>
	` ${keyword} ${int(ctx.get(name), keyword, 1)}`;
