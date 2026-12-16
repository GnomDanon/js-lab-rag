export function request<T = void>(path: string, init?: RequestInit): Promise<T>

export async function request(path: string, init?: RequestInit): Promise<unknown> {
	let response: Response;

	try {
		response = await fetch('/api/' + path, init);
	} catch {
		throw new Error('Нет связи с сервером. Проверьте, запущено ли приложение.');
	}

	if (!response.ok) {
		const data = await response.json().catch(() => ({}));
		throw new Error(data.error || 'Сервис недоступен. Повторите попытку позже.');
	}

	return response.status === 204 ? undefined : response.json();
}

export function message(error: unknown) {
	return error instanceof Error ? error.message : 'Не удалось выполнить операцию.';
}

const materials = import.meta.glob('../demo/*.md', {
	query: '?raw',
	import: 'default',
	eager: true
}) as Record<string, string>;

export const demoFiles = Object.entries(materials).map(([path, content]) =>
	new File([content], path.split('/').at(-1)!, { type: 'text/markdown' }));
