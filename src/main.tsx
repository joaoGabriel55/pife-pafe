import '@fontsource/shrikhand'
import '@fontsource/barlow-semi-condensed/latin-500.css'
import '@fontsource/barlow-semi-condensed/latin-700.css'
import './style.css'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { detectLocale } from './i18n'

detectLocale()
// As cartas são desenhadas em canvas, que não espera a fonte carregar sozinho.
Promise.allSettled([
  document.fonts.load('40px Shrikhand'),
  document.fonts.load('700 40px "Barlow Semi Condensed"'),
]).then(() => createRoot(document.getElementById('root')!).render(<App />))
