// Pure 4QL builders. Values always travel in $params; names are validated because they cannot.
export type Statement = { text: string; params: Record<string, unknown> };

export type ValueType = 'string' | 'number' | 'boolean' | 'null' | 'json';

export type Filter = { field: string; operator: string; type?: ValueType; value?: unknown };

const IDENT = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;

export function ident(name: unknown, what = 'name'): string {
	const s = String(name ?? '').trim();
	if (!IDENT.test(s)) {
		throw new Error(
			`Invalid ${what} "${s}": use letters, digits and _ (up to 64), not starting with a digit`,
		);
	}
	return s;
}

/** "a.b", "DOC.a.b" or "META.x" -> validated document path reference. */
export function fieldRef(path: unknown): string {
	const parts = String(path ?? '')
		.trim()
		.split('.');
	const prefix = /^(doc|meta)$/i.test(parts[0]) ? parts.shift()!.toUpperCase() : 'DOC';
	if (!parts.length) throw new Error(`Invalid field "${path}"`);
	return [prefix, ...parts.map((p) => ident(p, 'field'))].join('.');
}

/** Index paths have no DOC prefix. */
export function indexPath(path: unknown): string {
	return String(path ?? '')
		.trim()
		.split('.')
		.map((p) => ident(p, 'field'))
		.join('.');
}

export function coerce(value: unknown, type: ValueType = 'string'): unknown {
	if (type === 'null') return null;
	if (type === 'string') return String(value ?? '');
	if (type === 'number') {
		const n = typeof value === 'number' ? value : Number(String(value).trim() || NaN);
		if (!Number.isFinite(n)) throw new Error(`"${value}" is not a number`);
		return n;
	}
	if (type === 'boolean') {
		if (typeof value === 'boolean') return value;
		if (/^(true|false)$/i.test(String(value).trim()))
			return String(value).trim().toLowerCase() === 'true';
		throw new Error(`"${value}" is not a boolean`);
	}
	return typeof value === 'string' ? JSON.parse(value) : value;
}

export function int(value: unknown, what: string, min = 0): number {
	const n = Number(value);
	if (!Number.isInteger(n) || n < min) throw new Error(`${what} must be an integer >= ${min}`);
	return n;
}

export class Params {
	readonly values: Record<string, unknown> = {};
	private n = 0;

	add(value: unknown): string {
		const name = `p${this.n++}`;
		this.values[name] = value;
		return `$${name}`;
	}

	statement(text: string): Statement {
		return { text, params: this.values };
	}
}

// Operator values are names: n8n reads a parameter that starts with "=" as an expression.
const COMPARATORS: Record<string, string> = {
	eq: '=',
	ne: '!=',
	lt: '<',
	le: '<=',
	gt: '>',
	ge: '>=',
};

export function condition(filter: Filter, p: Params): string {
	const ref = fieldRef(filter.field);
	const { operator } = filter;
	if (operator === 'exists') return `${ref} EXISTS`;
	if (operator === 'notExists') return `NOT ${ref} EXISTS`;
	if (operator === 'in') {
		const list = coerce(filter.value, 'json');
		if (!Array.isArray(list) || !list.length) throw new Error('"is one of" needs a JSON array');
		return `${ref} IN [${list.map((v) => p.add(v)).join(', ')}]`;
	}
	const value = p.add(coerce(filter.value, filter.type));
	if (operator === 'contains') return `${ref} CONTAINS ${value}`;
	if (!Object.prototype.hasOwnProperty.call(COMPARATORS, operator)) throw new Error(`Unknown operator "${operator}"`);
	return `${ref} ${COMPARATORS[operator]} ${value}`;
}

/** AND of: the visual filters (joined by `combine`), a raw condition and extra clauses. */
export function where(
	p: Params,
	filters: Filter[] = [],
	combine = 'AND',
	raw = '',
	extra: string[] = [],
): string {
	const visual = filters.map((f) => condition(f, p)).join(combine === 'OR' ? ' OR ' : ' AND ');
	const parts = [...extra];
	if (visual) parts.push(combine === 'OR' && filters.length > 1 ? `(${visual})` : visual);
	if (raw.trim()) parts.push(`(${raw.trim()})`);
	return parts.join(' AND ');
}

/** One collection, a list, `*`, or a pattern such as `liv*`. */
export function scope(value: unknown, p: Params): string {
	const s = String(value ?? '').trim();
	if (s === '*') return '*';
	if (s.includes('*')) return p.add(s);
	return s
		.split(',')
		.map((c) => ident(c, 'collection'))
		.join(', ');
}

/** RETURN items: ID, DOC, NOTE, GRAPH, SCORE, COLLECTION, BINARY[.x], field paths. */
export function projection(items: string[]): string {
	return items
		.map((item) => item.trim())
		.filter(Boolean)
		.map((item) => {
			if (/^(id|doc|note|graph|score|collection|binary)$/i.test(item)) return item.toUpperCase();
			const binary = /^binary\.(.+)$/i.exec(item);
			return binary ? `BINARY.${ident(binary[1], 'binary field')}` : fieldRef(item);
		})
		.join(', ');
}
