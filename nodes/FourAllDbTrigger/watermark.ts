// What the trigger remembers between polls: the latest META.updated and the IDs seen at it.
export type Mark = { updated: string; ids: string[] };

export type Row = { id: string; doc: { _created?: string; _updated?: string } };

export type Events = 'created' | 'updated' | 'both';

/** Drops rows already reported, keeps those of the wanted events and moves the mark forward. */
export function advance(mark: Mark, rows: Row[], events: Events) {
	const fresh = rows.filter(
		(r) => !(r.doc._updated === mark.updated && mark.ids.includes(r.id)),
	);
	const wanted = fresh.filter((r) => {
		const created =
			String(r.doc._created) > mark.updated ||
			(r.doc._created === mark.updated && !mark.ids.includes(r.id));
		return events === 'both' || (events === 'created') === created;
	});
	const updated = rows.reduce((max, r) => {
		const u = String(r.doc._updated);
		return u > max ? u : max;
	}, mark.updated);
	const atMark = rows.filter((r) => r.doc._updated === updated).map((r) => r.id);
	const ids = updated === mark.updated ? [...new Set([...mark.ids, ...atMark])] : atMark;
	return { wanted, mark: { updated, ids } };
}
