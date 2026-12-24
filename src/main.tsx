import {createRoot} from 'react-dom/client'
import {BrowserRouter} from 'react-router'
import '@fontsource-variable/inter/index.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import './style.css'
import './dialogs.css'
import {Studio} from './Studio'
import './motion.css'
createRoot(document.getElementById('root')!).render(<BrowserRouter><Studio/></BrowserRouter>)

