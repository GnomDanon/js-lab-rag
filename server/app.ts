import express, { type ErrorRequestHandler } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { maxQuestion, type ServiceStatus } from '../shared/types.js';
import { AppError, type Config } from './config.js';
import { createLibrary } from './library.js';

async function modelIssues(config: Config) {
	try {
		const response = await fetch(new URL('/api/tags', config.OLLAMA_URL), { signal: AbortSignal.timeout(4000) });

		if (!response.ok) {
			throw new Error();
		}

		const tags = z.object({ models: z.array(z.object({ name: z.string() })) }).parse(await response.json());

		return [config.CHAT_MODEL, config.EMBEDDING_MODEL]
			.filter(name => !tags.models.some(m => m.name === name || m.name === name + ':latest'))
			.map(name => `Нет модели ${ name }. Проверьте том ollama и список моделей.`);
	} catch {
		return ['Нет связи с Ollama. Проверьте, запущен ли контейнер.'];
	}
}

export async function createApp(config: Config) {
	const library = await createLibrary(config);
	const app = express();

	app.disable('x-powered-by');
	app.use(express.json({ limit: '12kb' }));

	const upload = multer({
		storage: multer.memoryStorage(),
		defParamCharset: 'utf8',
		limits: { files: 1, fileSize: config.MAX_FILE_MB * 1024 ** 2, fields: 0 },
	});

	app.get('/api/status', async (_req, res) => {
		const issues = await modelIssues(config);

		try {
			await library.ping();
		} catch {
			issues.push('Нет связи с Qdrant. Проверьте контейнер базы данных.');
		}

		res.json({
			model: config.CHAT_MODEL, embedding: config.EMBEDDING_MODEL,
			maxFileMB: config.MAX_FILE_MB, issues,
		} satisfies ServiceStatus);
	});

	app.get('/api/documents', (_req, res) => res.json(library.list()));

	app.post('/api/documents', upload.single('file'), (req, res) => {
		if (!req.file) {
			throw new AppError('Выберите файл.');
		}

		const id = library.upload(req.file.originalname, req.file.buffer);
		res.status(202).json({ id });
	});

	app.delete('/api/documents/:id', async (req, res) => {
		await library.remove(req.params.id);
		res.status(204).end();
	});

	app.post('/api/chat', async (req, res) => {
		const body = z.object({ question: z.string().trim().min(1).max(maxQuestion) }).safeParse(req.body);

		if (!body.success) {
			throw new AppError(`Введите вопрос длиной до ${ maxQuestion } символов.`);
		}

		res.json(await library.ask(body.data.question));
	});

	app.use(express.static('dist/client'));

	const handleError: ErrorRequestHandler = (err, _req, res, next) => {
		if (res.headersSent) {
			return next(err);
		}

		if (err instanceof AppError) {
			return res.status(err.status).json({ error: err.message });
		}

		if (err instanceof multer.MulterError) {
			const large = err.code === 'LIMIT_FILE_SIZE';
			return res.status(large ? 413 : 400).json({
				error: large ? `Максимальный размер файла — ${ config.MAX_FILE_MB } МБ.` : 'Загрузите один файл в поле file.',
			});
		}

		if (err.status === 400 || err.status === 413) {
			return res.status(err.status).json({ error: 'Проверьте содержимое и размер запроса.' });
		}

		console.error(err);
		res.status(503).json({ error: 'Ошибка запроса. Проверьте доступность Ollama и Qdrant.' });
	};

	app.use(handleError);
	return app;
}
