import type {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { buildProperties, findOperation } from './actions';
import { context, type Operation } from './actions/common';
import { listSearch } from './listSearch';
import { serverInfo, type ServerInfo } from './transport';

/** Refuses an enterprise operation before anything is sent. */
function requireCapability(
	fn: IExecuteFunctions,
	operation: Operation,
	itemIndex: number,
	info?: ServerInfo,
) {
	if (info && operation.capability && !info.capabilities.includes(operation.capability)) {
		const name = operation.name.replace(' (Enterprise)', '');
		throw new NodeOperationError(
			fn.getNode(),
			`'${name}' requires 4allDB Enterprise. The connected server is ${info.edition}.`,
			{ itemIndex },
		);
	}
}

export class FourAllDb implements INodeType {
	description: INodeTypeDescription = {
		displayName: '4allDB',
		name: 'fourAllDb',
		icon: { light: 'file:4alldb.svg', dark: 'file:4alldb.dark.svg' },
		group: ['input'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Store and search documents, notes, graphs and files in 4allDB',
		defaults: { name: '4allDB' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'fourAllDbApi', required: true }],
		properties: buildProperties(),
	};

	methods = { listSearch };

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const resource = this.getNodeParameter('resource', 0) as string;
		const value = this.getNodeParameter('operation', 0) as string;
		const operation = findOperation(resource, value);
		if (!operation) {
			throw new NodeOperationError(this.getNode(), `Unknown operation "${resource}.${value}"`);
		}
		// Asked once per execution, only when the operation needs it.
		const info = operation.capability ? await serverInfo(this) : undefined;
		if (operation.runAll) return [await operation.runAll(this)];

		const out: INodeExecutionData[] = [];
		for (let i = 0; i < items.length; i++) {
			try {
				requireCapability(this, operation, i, info);
				const ctx = context(this, i, operation.name);
				out.push(...(await operation.run!(ctx)));
			} catch (error) {
				if (this.continueOnFail()) {
					out.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				// Wrapping keeps the message and the hint of an API error.
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}
		return [out];
	}
}
