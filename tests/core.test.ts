import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readConfig } from '../server/config.js';
import { splitFile } from '../server/extract.js';
import { checkAnswer, chooseSources } from '../server/rag.js';
import { serialQueue } from '../server/library.js';

const cfg = readConfig({});
const hit = { documentId: 'a', name: 'note.md', chunk: 1, text: 'Встреча пройдёт\nв четверг.', score: 0.86 };

test('Лимит контекста и порог исключают неподходящие фрагменты целиком', () => {
	const candidates = [hit, { ...hit, score: 0.1 }, { ...hit, text: 'A'.repeat(100) }];
	assert.deepEqual(chooseSources(candidates, { ...cfg, CONTEXT_CHARS: 100 }), [hit]);
	assert.deepEqual(chooseSources(candidates, { ...cfg, TOP_K: 1 }), [hit]);
	assert.throws(() => readConfig({ CHUNK_SIZE: '100', CHUNK_OVERLAP: '100' }));
});

test('Проверка цитаты допускает переносы строк, но исключает выдуманный текст', () => {
	const result = checkAnswer('Когда?', [hit], '{"quote":"пройдёт в четверг","answer":"В четверг."}');
	assert.equal(result.evidence, 0);
	assert.equal(result.answer, 'В четверг.');
	for (const raw of ['{"quote":"во вторник","answer":"Во вторник."}', '{}', '...']) {
		const reply = checkAnswer('Когда?', [hit], raw);
		assert.match(reply.answer, /недостаточно/);
		assert.deepEqual(reply.sources, [hit]);
	}
	assert.match(checkAnswer('Where?', []).answer, /not contain enough/);
});

test('Длинный Markdown делится на части, пустой и двоичный текст отклоняются', async () => {
	const parts = await splitFile('test.md', Buffer.from('# Заголовок\n\n' + 'текст '.repeat(350)), cfg);
	assert.ok(parts.length > 2 && parts.every(p => p.text.length <= cfg.CHUNK_SIZE));
	await assert.rejects(splitFile('test.txt', Buffer.from('  '), cfg), /Текст не найден/);
	await assert.rejects(splitFile('test.txt', Buffer.from([255]), cfg), /UTF-8/);
});

test('Очередь продолжает работу после ошибки и исключает параллельные операции', async () => {
	const queue = serialQueue();
	const events: number[] = [];
	const first = queue(async () => {
		events.push(1);
		await new Promise(resolve => setTimeout(resolve, 10));
		events.push(2);
		throw new Error('test');
	});
	const second = queue(async () => events.push(3));
	await assert.rejects(first, /test/);
	await second;
	assert.deepEqual(events, [1, 2, 3]);
});
