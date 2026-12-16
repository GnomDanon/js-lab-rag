import { QdrantClient } from '@qdrant/js-client-rest';
import { QdrantVectorStore } from '@langchain/qdrant';
import { Document } from '@langchain/core/documents';
import type { Embeddings } from '@langchain/core/embeddings';
import type { FileInfo, Source } from '../shared/types.js';
import type { Config } from './config.js';

export type RecordInfo = FileInfo & { hash: string, embedding: string }

export async function openIndex(config: Config, embeddings: Embeddings) {
	const collectionName = config.COLLECTION;
	const client = new QdrantClient({ url: config.QDRANT_URL, timeout: 10000 });

	const store = await QdrantVectorStore.fromExistingCollection(embeddings, {
		client, collectionName,
		collectionConfig: {
			vectors: { size: config.EMBEDDING_SIZE, distance: 'Cosine' },
			on_disk_payload: true,
		},
	});

	const { config: collection } = await client.getCollection(collectionName);
	const vectors = collection.params.vectors;

	if (vectors?.size !== config.EMBEDDING_SIZE || vectors.distance !== 'Cosine') {
		throw new Error('Другая размерность или метрика в Qdrant. Задайте новую COLLECTION.');
	}

	// Служебные точки без вектора не участвуют в семантическом поиске.
	async function save(record: RecordInfo) {
		await client.upsert(collectionName, {
			wait: true, points: [{ id: record.id, vector: {}, payload: { kind: 'file', record } }],
		});
	}

	async function load() {
		const records: RecordInfo[] = [];
		let offset: string | number | Record<string, unknown> | undefined;

		do {
			const page = await client.scroll(collectionName, {
				filter: { must: [{ key: 'kind', match: { value: 'file' } }] },
				with_payload: true, with_vector: false, limit: 100, offset,
			});

			for (const point of page.points) {
				records.push(point.payload?.record as RecordInfo);
			}

			offset = page.next_page_offset ?? undefined;
		} while (offset !== undefined);

		return records;
	}

	async function add(file: FileInfo, chunks: { text: string, page?: number }[]) {
		const docs = chunks.map(({ text, page }, i) => new Document({
			pageContent: text,
			metadata: { documentId: file.id, name: file.name, page, chunk: file.indexed + i + 1 },
		}));

		await store.addDocuments(docs);
	}

	async function remove(id: string, includeRecord: boolean) {
		await store.delete({
			filter: {
				should: [
					{ key: 'metadata.documentId', match: { value: id } },
					...(includeRecord ? [{ has_id: [id] }] : []),
				],
			},
		});
	}

	async function search(question: string, ids: string[]): Promise<Source[]> {
		if (!ids.length) {
			return [];
		}

		const hits = await store.similaritySearchWithScore(question, config.TOP_K, {
			must: [{ key: 'metadata.documentId', match: { any: ids } }],
		});

		return hits.map(([doc, score]) => ({
			documentId: doc.metadata.documentId, name: doc.metadata.name, chunk: doc.metadata.chunk,
			page: doc.metadata.page, text: doc.pageContent, score,
		}));
	}

	const ping = () => client.getCollection(collectionName);

	return { save, load, add, remove, search, ping };
}
