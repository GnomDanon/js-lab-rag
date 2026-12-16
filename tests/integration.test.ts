import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import express from 'express';
import { QdrantClient } from '@qdrant/js-client-rest';
import { createApp } from '../server/app.js';
import { readConfig } from '../server/config.js';
import type { FileInfo, Reply } from '../shared/types.js';

const url = process.env.QDRANT_TEST_URL;

async function listen(app: express.Express) {
	const server = app.listen(0, '127.0.0.1');
	await once(server, 'listening');
	const address = server.address();
	if (!address || typeof address === 'string') {
		throw new Error('Нет порта');
	}
	return { base: 'http://127.0.0.1:' + address.port, close: () => server.close() };
}

test('Express + LangChain + реальный Qdrant, HTTP-имитация Ollama', { skip: !url }, async t => {
	const db = new QdrantClient({ url });
	const collection = 'test_' + randomUUID();
	const mock = express();
	const requests: string[][] = [];
	const prompts: string[] = [];
	mock.use(express.json());
	mock.post('/api/embed', (req, res) => {
		const input: string[] = req.body.input;
		requests.push(input);
		const embeddings = input.map(s => /Марс/.test(s) ? [0, 0, 1] : /чай|tea/i.test(s) ? [0, 1, 0] : [1, 0, 0]);
		res.json({ embeddings, model: req.body.model });
	});
	mock.post('/api/chat', (req, res) => {
		const prompt = req.body.messages.at(-1).content;
		prompts.push(prompt);
		const content = prompt.includes('цена') ? '{"quote":"","answer":""}'
			: '{"quote":"Зелёный чай","answer":"Green tea."}';
		res.type('application/x-ndjson').end(JSON.stringify({
			model: req.body.model, message: { role: 'assistant', content }, done: true, done_reason: 'stop',
		}) + '\n');
	});
	const ollama = await listen(mock);
	const config = readConfig({
		QDRANT_URL: url, COLLECTION: collection, OLLAMA_URL: ollama.base,
		EMBEDDING_SIZE: '3', CHUNK_SIZE: '140', CHUNK_OVERLAP: '20'
	});
	let api = await listen(await createApp(config));
	t.after(async () => {
		api.close();
		ollama.close();
		await db.deleteCollection(collection);
	});

	function upload(name: string, text: string) {
		const body = new FormData();
		body.append('file', new Blob([text]), name);
		return fetch(api.base + '/api/documents', { method: 'POST', body });
	}

	async function ask(question: string): Promise<Reply> {
		const response = await fetch(api.base + '/api/chat', {
			method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question }),
		});
		assert.equal(response.status, 200);
		return response.json();
	}

	async function files(): Promise<FileInfo[]> {
		return (await fetch(api.base + '/api/documents')).json();
	}

	assert.deepEqual((await ask('Чай?')).sources, []);
	assert.equal(requests.length, 0);
	const tea = 'Зелёный чай заваривают две минуты.';
	assert.equal((await upload('чай.md', tea)).status, 202);
	assert.equal((await upload('дубль.txt', tea)).status, 409);
	assert.equal((await upload('film.mp4', 'A')).status, 415);
	assert.equal((await upload('other.txt', 'Футбол. '.repeat(90))).status, 202);
	for (let i = 0; i < 100 && !(await files()).every(f => f.status === 'ready'); i++) {
		await delay(50);
	}
	const list = await files();
	assert.equal(list.length, 2);
	assert.ok(list.every(f => f.status === 'ready'));
	const doc = list.find(f => f.name === 'чай.md');
	assert.ok(doc);
	assert.ok(requests.every(batch => batch.length <= 2) && requests.some(batch => batch.length === 2));

	// Имитируем завершение процесса после записи первой порции векторов.
	const interrupted = randomUUID();
	await db.upsert(collection, {
		wait: true,
		points: [
			{
				id: interrupted, vector: {}, payload: {
					kind: 'file', record: {
						...doc,
						id: interrupted,
						name: 'partial.txt',
						status: 'indexing',
						embedding: 'bge-m3',
						hash: 'partial',
					}
				}
			},
			{
				id: randomUUID(),
				vector: [0, 1, 0],
				payload: { content: 'Не завершён', metadata: { documentId: interrupted } }
			},
		],
	});
	const before = requests.length;
	api.close();
	api = await listen(await createApp(config));
	const restored = await files();
	assert.equal(restored.find(f => f.id === interrupted)?.status, 'error');
	assert.deepEqual(restored.filter(f => f.id !== interrupted), list);
	assert.equal((await db.count(collection, {
		filter: { must: [{ key: 'metadata.documentId', match: { value: interrupted } }] }, exact: true,
	})).count, 0);
	await fetch(api.base + '/api/documents/' + interrupted, { method: 'DELETE' });
	assert.equal(requests.length, before);
	const reply = await ask('What kind of tea?');
	assert.equal(reply.answer, 'Green tea.');
	assert.equal(reply.evidence, 0);
	assert.deepEqual(reply.sources, [{ documentId: doc.id, name: doc.name, chunk: 1, text: tea, score: 1 }]);
	assert.ok(prompts[0]?.includes(tea) && !prompts[0].includes('Футбол'));
	assert.match((await ask('Где Марс?')).answer, /недостаточно/);
	assert.equal(prompts.length, 1);
	assert.match((await ask('Какова цена чая?')).answer, /недостаточно/);
	assert.equal(prompts.length, 2);

	assert.equal((await fetch(api.base + '/api/documents/' + doc.id, { method: 'DELETE' })).status, 204);
	assert.deepEqual((await ask('Tea?')).sources, []);
	assert.equal((await files()).length, 1);
	assert.equal((await db.count(collection, { exact: true })).count, list.find(f => f.name === 'other.txt')!.chunks + 1);
});
