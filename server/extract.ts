import { extname } from 'node:path';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { AppError, type Config } from './config.js';

const maxText = 500_000;
const tooLong = 'Слишком много текста. Разделите файл на части до 500 000 символов.';
type Page = { text: string, page?: number }

async function readPdf(buffer: Buffer): Promise<Page[]> {
	// PDF.js и его модуль обработки загружаются только для PDF.
	const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
	const task = getDocument({ data: new Uint8Array(buffer), useSystemFonts: false, verbosity: 0 });

	try {
		const pdf = await task.promise;
		const pages: Page[] = [];
		let length = 0;

		for (let page = 1; page <= pdf.numPages; page++) {
			const current = await pdf.getPage(page);
			const { items } = await current.getTextContent();
			const text = items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : '') : '').join('').trim();

			current.cleanup();

			if (text) {
				pages.push({ text, page });
			}

			length += text.length;

			if (length > maxText) {
				throw new AppError(tooLong);
			}
		}
		return pages;
	} catch (error) {
		if (error instanceof AppError) {
			throw error;
		}

		throw new AppError('Не удалось открыть PDF. Проверьте файл и снимите защиту паролем.');
	} finally {
		await task.destroy();
	}
}

function readText(buffer: Buffer): Page[] {
	try {
		const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer).replaceAll('\r\n', '\n').trim();

		if (text.includes('\0')) {
			throw new Error();
		}

		return [{ text }];
	} catch {
		throw new AppError('Сохраните текстовый файл в кодировке UTF-8.');
	}
}

export async function splitFile(name: string, data: Buffer, config: Config) {
	const pages = extname(name).toLowerCase() === '.pdf' ? await readPdf(data) : readText(data);

	const splitter = new RecursiveCharacterTextSplitter({
		chunkSize: config.CHUNK_SIZE,
		chunkOverlap: config.CHUNK_OVERLAP,
	});

	const chunks: Page[] = [];

	for (const { text, page } of pages) {
		if (text.length > maxText) {
			throw new AppError(tooLong);
		}

		for (const chunk of await splitter.splitText(text)) {
			if (chunk.trim()) {
				chunks.push({ text: chunk, page });
			}
		}
	}

	if (!chunks.length) {
		throw new AppError('Текст не найден. Для скана сначала выполните распознавание текста.');
	}

	return chunks;
}
