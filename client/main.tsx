import { createRoot } from 'react-dom/client';
import { CssBaseline, ThemeProvider, createTheme } from '@mui/material';
import '@fontsource-variable/inter';
import '@fontsource-variable/manrope';
import { App } from './App';
import './styles.css';

const theme = createTheme({
	palette: {
		primary: { main: '#6254de' },
		text: { primary: '#202338', secondary: '#677188' },
		background: { default: '#f5f6fb' },
	},
	shape: { borderRadius: 12 },
	typography: {
		fontFamily: '"Inter Variable", Arial, sans-serif',
		button: { textTransform: 'none', fontWeight: 600, letterSpacing: 0 },
		h6: { fontWeight: 700, letterSpacing: '-0.4px' },
	},
	components: {
		MuiButton: { defaultProps: { disableElevation: true } },
		MuiIconButton: { styleOverrides: { root: { borderRadius: 10 } } },
	},
});

createRoot(document.getElementById('root')!).render(
	<ThemeProvider theme={ theme }><CssBaseline/><App/></ThemeProvider>,
);
