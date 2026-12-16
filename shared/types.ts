export type FileStatus = 'queued' | 'indexing' | 'ready' | 'error'

export interface FileInfo {
	id: string;
	name: string;
	bytes: number;
	createdAt: string;
	status: FileStatus;
	chunks: number;
	indexed: number;
	error?: string;
}

export interface Source {
	documentId: string;
	name: string;
	chunk: number;
	page?: number;
	text: string;
	score: number;
}

export interface Reply {
	answer: string;
	sources: Source[];
	evidence?: number; // Индекс фрагмента, в котором сервер нашёл цитату.
}

export interface ServiceStatus {
	model: string;
	embedding: string;
	maxFileMB: number;
	issues: string[];
}

export const maxQuestion = 600;
export const maxQueued = 8;
