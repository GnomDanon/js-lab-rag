import { useEffect, useRef, useState } from 'react';
import { Alert, Button, CircularProgress, IconButton, InputBase, Tooltip } from '@mui/material';
import { ArrowUp, ArrowUpRight, ChevronDown, Cpu, FileText, MessageSquare, RotateCcw, Trash2 } from 'lucide-react';
import { maxQuestion, type FileInfo, type Reply } from '../shared/types';
import { message, request } from './api';

interface Turn {
	question: string;
	result?: Reply;
	error?: string;
}

interface Props {
	files: FileInfo[];
	model?: string;
	busy: boolean;
	ready: boolean;
	asking: boolean;
	setAsking: (value: boolean) => void;
}

const examples = [
	'Чем образ отличается от контейнера?',
	'Что произойдёт с томом после удаления контейнера?',
	'What is the difference between RUN and CMD?',
];

function Sources({ reply }: { reply: Reply }) {
	if (!reply.sources.length) {
		return null;
	}

	return <details className="sources">
		<summary><FileText size={ 16 }/>Источники <span>{ reply.sources.length }</span><ChevronDown size={ 16 }/>
		</summary>
		{ reply.sources.map((s, i) =>
			<div className="source" key={ i }>
				<div><b>{ s.name }</b>{ s.page && <span>стр. { s.page }</span> }<span>фрагмент { s.chunk }</span></div>
				<p>{ s.text }</p>
				<small>Сходство { s.score.toFixed(3) }{ i === reply.evidence && ' · Цитата найдена в тексте' }</small>
			</div>) }
	</details>;
}

export function Chat({ files, model, busy, ready, asking, setAsking }: Props) {
	const [turns, setTurns] = useState<Turn[]>([]);
	const [question, setQuestion] = useState('');
	const input = useRef<HTMLTextAreaElement>(null);
	const history = useRef<HTMLDivElement>(null);
	const hasFiles = files.some(f => f.status === 'ready');
	const canAsk = ready && hasFiles && !asking && !busy;
	const demoReady = ['01-containers.md', '03-volumes.md', '06-dockerfile.md']
		.every(name => files.some(f => f.status === 'ready' && name === f.name));

	useEffect(() => {
		const node = history.current;
		if (node?.lastElementChild) {
			node.lastElementChild.scrollIntoView({ block: 'nearest' });
		}
		if (!asking && turns.length) {
			input.current?.focus();
		}
	}, [turns, asking]);

	async function ask(value: string) {
		const q = value.trim();

		if (!canAsk || !q) {
			return;
		}

		setAsking(true);
		setQuestion('');
		setTurns([...turns, { question: q }]);

		try {
			const result = await request<Reply>('chat', {
				method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q }),
			});
			setTurns([...turns, { question: q, result }]);
		} catch (err) {
			setTurns([...turns, { question: q, error: message(err) }]);
		} finally {
			setAsking(false);
		}
	}

	return <section className="panel chat">
		<div className="panel-title">
			<MessageSquare/><h2>Чат с документами</h2>
			{ model && <span className="model"><Cpu size={ 15 }/>{ model }</span> }
			<Tooltip title="Очистить чат">
				<span className="clear"><IconButton aria-label="Очистить чат" disabled={ !turns.length || asking }
											onClick={ () => setTurns([]) }><Trash2 size={ 18 }/></IconButton></span>
			</Tooltip>
		</div>
		{ !turns.length
			? <div className="welcome">
				<img src="/search.svg" alt="" width="250" height="186"/>
				<h1>{ busy ? 'Готовим документы' : 'Спросите о документах' }</h1>
				<p>{ busy ? 'Индексация идёт по очереди. Чат станет доступен, когда обработка завершится.'
					: hasFiles ? 'Задайте вопрос на русском или английском. В ответе можно будет проверить источники.'
						: 'Загрузите файлы или добавьте демо‑базу, чтобы задать первый вопрос.' }</p>
				{ canAsk && demoReady && <div className="examples">{ examples.map(q =>
					<button key={ q } onClick={ () => ask(q) }>{ q }<ArrowUpRight size={ 16 }/></button>) }</div> }
			</div>
			: <div ref={ history } className="history" role="log" aria-live="polite">
				{ turns.map(({ question: q, result, error }, i) =>
					<article key={ i }>
						<div className="question">{ q }</div>
						<div className="response">
							<img src="/mark.svg" width="29" height="29" alt="Фолио"/>
							{ error ? <Alert severity="error">{ error }
								<Button onClick={ () => setQuestion(q) } startIcon={ <RotateCcw size={ 15 }/> }>Вернуть
									вопрос</Button>
							</Alert> : result
								? <div className="answer"><p>{ result.answer }</p><Sources reply={ result }/></div>
								:
								<div className="thinking"><CircularProgress size={ 16 }/>Ищу фрагменты и готовлю ответ…
								</div> }
						</div>
					</article>) }
			</div> }
		<form className="composer" onSubmit={ e => {
			e.preventDefault();
			void ask(question);
		} }>
			<div className="input-wrap">
				<InputBase placeholder="Задайте вопрос по документам…" multiline maxRows={ 5 }
						   inputRef={ input } fullWidth value={ question } readOnly={ asking }
						   inputProps={ { maxLength: maxQuestion, 'aria-label': 'Вопрос по документам' } }
						   onChange={ e => setQuestion(e.target.value) }
						   onKeyDown={ e => {
							   if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
								   e.preventDefault();
								   void ask(question);
							   }
						   } }/>
				<IconButton className="send" aria-label="Отправить вопрос" disabled={ !canAsk || !question.trim() }
							type="submit">
					{ asking ? <CircularProgress color="inherit" size={ 21 }/> :
						<ArrowUp size={ 23 } strokeWidth={ 2.2 }/> }
				</IconButton>
			</div>
			<div className="hints"><span>Enter — отправить <span>·</span> Shift + Enter — новая строка</span>
				<span>{ question.length } / { maxQuestion }</span></div>
		</form>
	</section>;
}
