import { createHash, randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { maxQueued } from '../shared/types.js';
import { AppError, type Config } from './config.js';
import { splitFile } from './extract.js';
import { openIndex, type RecordInfo } from './storage.js';
import { chooseSources, models } from './rag.js';

// Один процесс, одна очередь для эмбеддингов, генерации и изменений в Qdrant.
export function serialQueue() {
	let tail = Promise.resolve();

	return function enqueue<T>(task: () => Promise<T>) {
		const result = tail.then(task);

		tail = result.then(() => {
		}, () => {
		});

		return result;
	};
}

export async function createLibrary(config: Config) {
	const { embeddings, answer } = models(config);
	const index = await openIndex(config, embeddings);
	const queue = serialQueue();
	const files = new Map<string, RecordInfo>();

	for (const file of await index.load()) {
		if (file.embedding !== config.EMBEDDING_MODEL) {
			throw new Error('Для другой модели эмбеддингов задайте новую COLLECTION.');
		}

		if (file.status === 'indexing' || file.status === 'queued') {
			await index.remove(file.id, false);
			file.status = 'error';
			file.error = 'Индексация прервана. Удалите запись и загрузите файл заново.';
			await index.save(file);
		}

		files.set(file.id, file);
	}

	async function processFile(file: RecordInfo, data: Buffer) {
		try {
			file.status = 'indexing';

			await index.save(file);
			const chunks = await splitFile(file.name, data, config);

			file.chunks = chunks.length;

			while (file.indexed < chunks.length) {
				const batch = chunks.slice(file.indexed, file.indexed + config.BATCH_SIZE);
				await index.add(file, batch);
				file.indexed += batch.length;
			}

			await index.save({ ...file, status: 'ready' });
			file.status = 'ready';
		} catch (error) {
			console.error('Ошибка индексации', error);

			file.status = 'error';
			file.indexed = 0;
			file.error = error instanceof AppError ? error.message : 'Не удалось создать индекс. Проверьте Ollama и Qdrant.';

			await index.remove(file.id, false);
			await index.save(file);
		}
	}

	function upload(name: string, data: Buffer) {
		if (!['.md', '.markdown', '.txt', '.pdf'].includes(extname(name).toLowerCase())) {
			throw new AppError('Поддерживаются только PDF, Markdown и TXT.', 415);
		}

		if (!data.length) {
			throw new AppError('Выбран пустой файл.');
		}

		const hash = createHash('sha256').update(data).digest('hex');
		const list = [...files.values()];
		const duplicate = list.find(f => f.hash === hash);

		if (duplicate) {
			throw new AppError(duplicate.status === 'error'
				? 'Сначала удалите запись с ошибкой и повторите загрузку.'
				: `Этот файл уже добавлен как «${ duplicate.name }».`, 409);
		}

		if (list.filter(f => f.status === 'queued' || f.status === 'indexing').length >= maxQueued) {
			throw new AppError('Очередь заполнена. Дождитесь окончания индексации.', 429);
		}

		const file: RecordInfo = {
			id: randomUUID(), name, bytes: data.length, hash, embedding: config.EMBEDDING_MODEL,
			createdAt: new Date().toISOString(), status: 'queued', chunks: 0, indexed: 0,
		};

		files.set(file.id, file);
		void queue(() => processFile(file, data)).catch(error => console.error('Сбой записи в Qdrant', error));

		return file.id;
	}

	function remove(id: string) {
		return queue(async () => {
			if (!files.has(id)) {
				throw new AppError('Документ не найден.', 404);
			}

			await index.remove(id, true);
			files.delete(id);
		});
	}

	function ask(question: string) {
		return queue(async () => {
			const ready = [...files.values()].filter(f => f.status === 'ready').map(f => f.id);
			const hits = await index.search(question, ready);
			return answer(question, chooseSources(hits, config));
		});
	}

	function list() {
		return [...files.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
			.map(({ id, name, bytes, createdAt, status, chunks, indexed, error }) =>
				({ id, name, bytes, createdAt, status, chunks, indexed, error }));
	}

	return { upload, remove, ask, list, ping: index.ping };
}
