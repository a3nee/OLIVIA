// Ficheiros descarregados dos sites das próprias empresas. As marcas são dos respetivos donos.
import calendar from '../assets/logos/calendar.png'
import imagens from '../assets/logos/cloudflare.png'
import drive from '../assets/logos/drive.png'
import github from '../assets/logos/github.svg'
import gmail from '../assets/logos/gmail.png'
import maps from '../assets/logos/maps.png'
import notion from '../assets/logos/notion.ico'
import spotify from '../assets/logos/spotify.png'
import whatsapp from '../assets/logos/whatsapp.svg'
import wikipedia from '../assets/logos/wikipedia.ico'
import youtube from '../assets/logos/youtube.png'

export const BRANDS = { gmail, calendar, drive, wikipedia, imagens, github, notion, spotify, youtube, maps, whatsapp }

export function BrandLogo({ id }: { id: keyof typeof BRANDS }) {
  return <img className={`plugin-logo ${id}`} src={BRANDS[id]} width="20" height="20" alt="" />
}
