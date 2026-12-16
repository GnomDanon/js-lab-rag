import { useRef, useState } from 'react';
import {
	Button,
	CircularProgress,
	Dialog,
	DialogActions,
	DialogContent,
	DialogTitle,
	IconButton,
	LinearProgress,
	Tooltip
} from '@mui/material';
import { Boxes, CheckCircle2, CircleAlert, CloudUpload, FileText, FolderOpen, Plus, Trash2 } from 'lucide-react';
import { maxQueued, type FileInfo } from '../shared/types';
import { demoFiles, message, request } from './api';

interface Props {
	files: FileInfo[];
	refresh: () => Promise<void>;
	onError: (value: string) => void;
	disabled: boolean;
	uploading: boolean;
	setUploading: (value: boolean) => void;
	limit: number;
	showChat: () => void;
}

function FileRow({ file, remove, locked }: { file: FileInfo, remove: () => void, locked: boolean }) {
	const ext = file.name.split('.').at(-1)?.toLowerCase();
	const percent = file.chunks ? Math.floor(file.indexed / file.chunks * 100) : 0;
	const isReady = file.status === 'ready';

	return <li>
		<div className={ 'file-icon ' + ext }><FileText size={ 20 }/></div>
		<div className="file-info">
			<strong title={ file.name }>{ file.name }</strong>
			{ isReady && <small><CheckCircle2 size={ 14 }/>Готово<span>·</span>{ file.chunks } фр.</small> }
			{ file.status === 'indexing' && <>
				<small>Индексация { file.chunks ? percent + '%' : '…' }</small>
				<LinearProgress variant={ percent ? 'determinate' : 'indeterminate' } value={ percent }/>
			</> }
			{ file.status === 'queued' && <small>В очереди</small> }
			{ file.status === 'error' && <small className="failed"><CircleAlert size={ 15 }/>{ file.error }</small> }
		</div>
		{ (isReady || file.status === 'error') && <Tooltip title="Удалить">
		<span><IconButton disabled={ locked } onClick={ remove } aria-label={ 'Удалить ' + file.name }>
			<Trash2 size={ 17 }/>
		</IconButton></span>
		</Tooltip> }
	</li>;
}

export function Library({ files, refresh, onError, disabled, limit, uploading, setUploading, showChat }: Props) {
	const input = useRef<HTMLInputElement>(null);
	const [dragging, setDragging] = useState(false);
	const [target, setTarget] = useState<FileInfo>();
	const [deleting, setDeleting] = useState(false);
	const locked = disabled || uploading || deleting;
	const indexing = files.some(f => f.status === 'queued' || f.status === 'indexing');
	const demo = demoFiles.filter(d => !files.some(f => f.name === d.name));

	async function add(selected: File[]) {
		if (locked || !selected.length) {
			return;
		}

		const available = maxQueued - files.filter(f => f.status === 'queued' || f.status === 'indexing').length;

		if (selected.length > available) {
			onError('В очереди может быть до 8 файлов. Добавляйте документы небольшими группами.');
			return;
		}

		setUploading(true);
		const failures: string[] = [];

		for (const file of selected) {
			try {
				if (file.size > limit * 1024 ** 2) {
					throw new Error(`Размер файла превышает ${ limit } МБ.`);
				}

				const body = new FormData();
				body.append('file', file);
				await request('documents', { method: 'POST', body });
			} catch (err) {
				failures.push(`${ file.name } — ${ message(err) }`);
			}
		}

		await refresh();
		setUploading(false);

		if (failures.length) {
			onError(failures.join(' '));
		}
	}

	async function remove() {
		if (!target) {
			return;
		}

		setDeleting(true);

		try {
			await request('documents/' + target.id, { method: 'DELETE' });
			await refresh();
		} catch (err) {
			onError(message(err));
		} finally {
			setTarget(undefined);
			setDeleting(false);
		}
	}

	return <aside className="panel documents">
		<div className="panel-title">
			<FolderOpen/><h2>Документы</h2><span className="count">{ files.length }</span>
		</div>
		<input ref={ input } type="file" multiple hidden accept=".pdf,.txt,.md,.markdown"
			   onChange={ e => {
				   void add(Array.from(e.target.files ?? []));
				   e.target.value = '';
			   } }/>
		<button className={ 'drop ' + (dragging ? 'dragging' : '') } disabled={ locked }
				onClick={ () => input.current?.click() }
				onDragOver={ e => {
					e.preventDefault();
					setDragging(true);
				} }
				onDragLeave={ () => setDragging(false) }
				onDrop={ e => {
					e.preventDefault();
					setDragging(false);
					void add(Array.from(e.dataTransfer.files));
				} }>
			{ uploading ? <CircularProgress size={ 30 }/> : <CloudUpload size={ 33 } strokeWidth={ 1.7 }/> }
			<b>{ uploading ? 'Загрузка…' : dragging ? 'Отпустите файлы' : 'Загрузить файлы' }</b>
			<span>или перетащите их сюда</span>
			<small>PDF, MD, TXT · до { limit } МБ</small>
		</button>
		<div className="library-body" aria-live="polite">
			{ files.length === 0
				? <p className="no-files">Загруженных документов пока нет</p>
				: <ul>{ files.map(f => <FileRow key={ f.id } file={ f } remove={ () => setTarget(f) }
												locked={ locked || indexing }/>) }</ul> }
		</div>
		{ demo.length > 0 && <section className="demo">
			<h3><Boxes size={ 21 }/>Демо-база Docker</h3>
			<p>7 материалов из документации Docker и Docker Compose</p>
			<Button variant="outlined" fullWidth onClick={ () => add(demo) } disabled={ locked || indexing }
					startIcon={ <Plus size={ 17 }/> }>
				{ demo.length === 7 ? 'Добавить демо-базу' : 'Дополнить демо-базу' }
			</Button>
		</section> }
		{ files.some(f => f.status === 'ready') &&
			<Button className="mobile-next" variant="contained" onClick={ showChat }>Перейти к чату</Button> }
		<Dialog open={ !!target } onClose={ () => setTarget(undefined) } maxWidth="xs" fullWidth>
			<DialogTitle>Удалить документ?</DialogTitle>
			<DialogContent>Файл «{ target?.name }» и все его фрагменты будут удалены из базы знаний.</DialogContent>
			<DialogActions>
				<Button onClick={ () => setTarget(undefined) } disabled={ deleting }>Отмена</Button>
				<Button color="error" variant="contained" onClick={ remove } disabled={ deleting }>Удалить</Button>
			</DialogActions>
		</Dialog>
	</aside>;
}
