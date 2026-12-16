import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Snackbar } from '@mui/material';
import { BookOpen, Check, FileUp, MessageCircle, ScanSearch, X } from 'lucide-react';
import type { FileInfo, ServiceStatus } from '../shared/types';
import { message, request } from './api';
import { Library } from './Library';
import { Chat } from './Chat';

function Help({ close }: { close: () => void }) {
	return <Dialog open onClose={ close } maxWidth="xs" fullWidth>
		<DialogTitle className="dialog-title">Как пользоваться
			<IconButton aria-label="Закрыть" onClick={ close }><X size={ 19 }/></IconButton>
		</DialogTitle>
		<DialogContent className="guide">
			<section><FileUp/>
				<div><b>Добавьте документы</b>
					<p>Загрузите PDF с текстом, Markdown или TXT в UTF-8. Для знакомства подойдёт демо-база Docker.</p>
				</div>
			</section>
			<section><Check/>
				<div><b>Дождитесь индексации</b>
					<p>Файлы обрабатываются по очереди. Готовые документы отмечены зелёной галочкой и сохраняются между
						запусками.</p>
				</div>
			</section>
			<section><MessageCircle/>
				<div><b>Задайте вопрос</b>
					<p>Пишите по-русски или по-английски. Каждый вопрос обрабатывается отдельно, поэтому указывайте в
						нём все важные детали.</p>
				</div>
			</section>
			<section><ScanSearch/>
				<div><b>Проверьте источники</b>
					<p>Раскройте фрагменты под ответом, чтобы сверить формулировки с документами. Модель может
						ошибаться.</p>
				</div>
			</section>
		</DialogContent>
		<DialogActions><Button onClick={ close } variant="contained">Понятно</Button></DialogActions>
	</Dialog>;
}

export function App() {
	const [files, setFiles] = useState<FileInfo[]>([]);
	const [status, setStatus] = useState<ServiceStatus>();
	const [offline, setOffline] = useState(false);
	const [help, setHelp] = useState(false);
	const [error, setError] = useState('');
	const [uploading, setUploading] = useState(false);
	const [asking, setAsking] = useState(false);
	const [mobileChat, setMobileChat] = useState(false);

	const indexing = files.some(f => f.status === 'queued' || f.status === 'indexing');

	const refresh = useCallback(async () => {
		try {
			setFiles(await request<FileInfo[]>('documents'));
			setOffline(false);
		} catch {
			setOffline(true);
		}
	}, []);

	useEffect(() => {
		void refresh();
		const id = setInterval(refresh, indexing ? 900 : 10000);
		return () => clearInterval(id);
	}, [indexing, refresh]);

	useEffect(() => {
		async function update() {
			try {
				setStatus(await request<ServiceStatus>('status'));
			} catch (err) {
				setError(message(err));
				setStatus(undefined);
			}
		}

		void update();
		const id = setInterval(update, 15000);
		return () => clearInterval(id);
	}, []);

	const issue = offline ? 'Нет связи с сервером. Проверьте контейнер приложения.' : status?.issues.join(' ');
	const ready = !!status && !issue;

	return <>
		<header className="top">
			<div className="wrap top-content">
				<div className="brand"><img width="39" height="39" src="/mark.svg" alt=""/>Фолио</div>
				<span className="tagline">Локальная база знаний</span>
				<div className={ 'health ' + (ready ? 'online' : issue ? 'offline' : '') }>
					<i/>{ ready ? 'Система готова' : issue ? 'Нет подключения' : 'Подключение…' }
				</div>
				<Button className="help" onClick={ () => setHelp(true) } aria-label="Как пользоваться">
					<BookOpen size={ 18 }/><span>Как пользоваться</span>
				</Button>
			</div>
		</header>
		<main className="wrap workspace">
			{ issue && <Alert severity="warning">{ issue }</Alert> }
			<nav className="mobile-tabs" aria-label="Разделы">
				<button aria-current={ !mobileChat } onClick={ () => setMobileChat(false) }>Документы
					· { files.length }</button>
				<button aria-current={ mobileChat } onClick={ () => setMobileChat(true) }>Чат</button>
			</nav>
			<div className={ 'panels ' + (mobileChat ? 'show-chat' : 'show-library') }>
				<Library files={ files } refresh={ refresh } onError={ setError } limit={ status?.maxFileMB ?? 8 }
						 disabled={ !ready || asking } uploading={ uploading } setUploading={ setUploading }
						 showChat={ () => setMobileChat(true) }/>
				<Chat files={ files } model={ status?.model } busy={ indexing || uploading } ready={ ready }
					  asking={ asking } setAsking={ setAsking }/>
			</div>
		</main>
		{ help && <Help close={ () => setHelp(false) }/> }
		<Snackbar open={ !!error } onClose={ () => setError('') } autoHideDuration={ 7000 }>
			<Alert severity="error" onClose={ () => setError('') }>{ error }</Alert>
		</Snackbar>
	</>;
}
