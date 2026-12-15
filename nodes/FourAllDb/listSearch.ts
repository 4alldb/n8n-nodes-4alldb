import type { ILoadOptionsFunctions, INodeListSearchResult } from 'n8n-workflow';
import { ident } from './query';
import { query } from './transport';

async function names(
	fn: ILoadOptionsFunctions,
	text: string,
	filter?: string,
): Promise<INodeListSearchResult> {
	const r = await query(fn, { text, params: {} });
	return {
		results: r.rows
			.map((row) => String(row.name))
			.filter((name) => !filter || name.toLowerCase().includes(filter.toLowerCase()))
			.sort()
			.map((name) => ({ name, value: name })),
	};
}

export const listSearch = {
	async getCollections(this: ILoadOptionsFunctions, filter?: string) {
		return await names(this, 'SHOW COLLECTIONS', filter);
	},
	async getDatabases(this: ILoadOptionsFunctions, filter?: string) {
		return await names(this, 'SHOW DATABASES', filter);
	},
	async getIndexes(this: ILoadOptionsFunctions, filter?: string) {
		const collection = this.getNodeParameter('collection', '', { extractValue: true }) as string;
		return await names(this, `SHOW INDEXES ON ${ident(collection, 'collection')}`, filter);
	},
};
