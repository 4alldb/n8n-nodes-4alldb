import type { INodeProperties } from 'n8n-workflow';
import {
	adminResource,
	databaseResource,
	dumpResource,
	maskResource,
	tokenResource,
	userResource,
} from './admin';
import { binary } from './binary';
import { notice, type Operation, type Resource } from './common';
import { discoveryResource } from './discovery';
import { evidenceResource } from './evidence';
import { record } from './record';
import {
	collectionResource,
	graphResource,
	indexResource,
	queryResource,
	systemResource,
} from './schema';

export const resources: Resource[] = [
	adminResource,
	binary,
	collectionResource,
	databaseResource,
	discoveryResource,
	dumpResource,
	evidenceResource,
	graphResource,
	indexResource,
	maskResource,
	queryResource,
	record,
	systemResource,
	tokenResource,
	userResource,
];

export function findOperation(resource: string, operation: string): Operation | undefined {
	return resources
		.find((r) => r.value === resource)
		?.operations.find((o) => o.value === operation);
}

/** Resource and operation selectors, then the fields of every operation. */
export function buildProperties(): INodeProperties[] {
	const properties: INodeProperties[] = [
		{
			displayName: 'Resource',
			name: 'resource',
			type: 'options',
			noDataExpression: true,
			options: resources.map(({ name, value }) => ({ name, value })),
			default: 'record',
		},
	];
	for (const resource of resources) {
		const selector: INodeProperties = {
			displayName: 'Operation',
			name: 'operation',
			type: 'options',
			noDataExpression: true,
			displayOptions: { show: { resource: [resource.value] } },
			options: resource.operations.map(({ name, value, action, description }) => ({
				name,
				value,
				action,
				description,
			})),
			default: '',
		};
		// The linter wants a literal default; the real one is the first operation.
		selector.default = resource.operations[0].value;
		properties.push(selector);
	}
	for (const resource of resources) {
		for (const operation of resource.operations) {
			const show = { resource: [resource.value], operation: [operation.value] };
			const fields = [...operation.properties];
			if (operation.capability) {
				fields.unshift(
					notice(
						'This operation requires 4allDB Enterprise. A Community server refuses it.',
						'enterpriseNotice',
					),
				);
			}
			for (const field of fields) {
				properties.push({
					...field,
					displayOptions: { show: { ...field.displayOptions?.show, ...show } },
				});
			}
		}
	}
	return properties;
}
