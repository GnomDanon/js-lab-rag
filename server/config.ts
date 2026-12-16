import { z } from 'zod';

const integer = (min: number, max: number) => z.coerce.number().int().min(min).max(max);

const schema = z.object({
	PORT: integer(1, 65535).default(3000),
	QDRANT_URL: z.url().default('http://127.0.0.1:6333'),
	COLLECTION: z.string().regex(/^[a-zA-Z0-9_-]+$/).default('folio'),
	OLLAMA_URL: z.url().default('http://127.0.0.1:11434'),
	CHAT_MODEL: z.string().min(1).default('qwen2.5:3b'),
	EMBEDDING_MODEL: z.string().min(1).default('bge-m3'),
	EMBEDDING_SIZE: integer(1, 8192).default(1024),
	CHUNK_SIZE: integer(100, 1500).default(750),
	CHUNK_OVERLAP: integer(0, 500).default(100),
	BATCH_SIZE: integer(1, 8).default(2),
	TOP_K: integer(1, 10).default(4),
	MIN_SCORE: z.coerce.number().min(0).max(1).default(0.45),
	CONTEXT_CHARS: integer(100, 6000).default(3000),
	NUM_CTX: integer(2048, 32768).default(4096),
	NUM_PREDICT: integer(128, 1024).default(512),
	MAX_FILE_MB: integer(1, 20).default(8),
}).refine(c => c.CHUNK_OVERLAP <= c.CHUNK_SIZE / 2, 'Перекрытие больше половины фрагмента')
	.refine(c => c.CHUNK_SIZE <= c.CONTEXT_CHARS, 'Фрагмент не помещается в контекст')
	.refine(c => c.CONTEXT_CHARS + c.NUM_PREDICT + 500 <= c.NUM_CTX,
		'Уменьшите CONTEXT_CHARS или увеличьте NUM_CTX');

export type Config = z.infer<typeof schema>

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
	return schema.parse(env);
}

export class AppError extends Error {
	constructor(message: string, readonly status = 400) {
		super(message);
	}
}
