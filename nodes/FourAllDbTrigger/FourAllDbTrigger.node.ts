import type {
	IDataObject,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	IPollFunctions,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';
import { collection, conditionProperties } from '../FourAllDb/actions/common';
import { listSearch } from '../FourAllDb/listSearch';
import { type Filter, ident, Params, where } from '../FourAllDb/query';
import { query } from '../FourAllDb/transport';
import { advance, type Events, type Mark, type Row } from './watermark';

const PAGE = 500;

export class FourAllDbTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: '4allDB Trigger',
		name: 'fourAllDbTrigger',
		icon: { light: 'file:../FourAllDb/4alldb.svg', dark: 'file:../FourAllDb/4alldb.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["event"]}}',
		description: 'Starts the workflow when records are created or updated in 4allDB',
		defaults: { name: '4allDB Trigger' },
		polling: true,
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'fourAllDbApi', required: true }],
		properties: [
			{
				displayName:
					'Each poll reads the collection for changes. Deletions are not detected. Large collections make each poll slower, because update times cannot be indexed.',
				name: 'pollNotice',
				type: 'notice',
				default: '',
			},
			collection,
			{
				displayName: 'Trigger On',
				name: 'event',
				type: 'options',
				options: [
					{ name: 'Record Created', value: 'created' },
					{ name: 'Record Created or Updated', value: 'both' },
					{ name: 'Record Updated', value: 'updated' },
				],
				default: 'created',
			},
			...conditionProperties,
		],
	};

	methods = { listSearch };

	async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
		const name = ident(
			this.getNodeParameter('collection', '', { extractValue: true }),
			'collection',
		);
		const event = this.getNodeParameter('event') as Events;
		const filters = (this.getNodeParameter('filters', {}) as { filter?: Filter[] }).filter ?? [];
		const combine = this.getNodeParameter('combine', 'AND') as string;
		const raw = this.getNodeParameter('rawCondition', '') as string;

		const find = async (since: string | undefined, order: string, limit: number, skip = 0) => {
			const p = new Params();
			const extra = since === undefined ? [] : [`META.updated >= ${p.add(since)}`];
			const filter = where(p, filters, combine, raw, extra);
			const r = await query(
				this,
				p.statement(
					`FIND IN ${name}${filter && ` WHERE ${filter}`} ORDER BY ${order} SKIP ${skip} LIMIT ${limit}`,
				),
			);
			return r.rows as unknown as Row[];
		};
		const emit = (rows: Row[]) =>
			rows.length
				? [
						this.helpers.returnJsonArray(
							rows.map(({ id, doc }) => ({ id, ...(doc as IDataObject) })),
						),
					]
				: null;

		// "Fetch Test Event": show the latest record without moving the mark.
		if (this.getMode() === 'manual') {
			return emit(await find(undefined, 'META.updated DESC, ID DESC', 1));
		}

		const data = this.getWorkflowStaticData('node') as { mark?: Mark };
		if (!data.mark) {
			// First activation: remember where the collection stands, report nothing.
			const last = await find(undefined, 'META.updated DESC, ID DESC', 1);
			const updated = String(last[0]?.doc._updated ?? '');
			const same = updated ? await find(updated, 'ID', PAGE) : [];
			data.mark = { updated, ids: same.map((r) => r.id) };
			return null;
		}

		const rows: Row[] = [];
		for (let skip = 0; ; skip += PAGE) {
			const page = await find(data.mark.updated, 'META.updated ASC, ID', PAGE, skip);
			rows.push(...page);
			if (page.length < PAGE) break;
		}
		const next = advance(data.mark, rows, event);
		data.mark = next.mark;
		return emit(next.wanted);
	}
}
