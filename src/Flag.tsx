import { COUNTRIES, FLAG_URL } from './geo'

export function Flag({ country, size = 16 }: { country: string | null; size?: number }) {
  const url = country ? FLAG_URL[country] : undefined
  const title = country ? COUNTRIES[country] ?? country.toUpperCase() : 'Unknown country'
  if (!url) {
    return (
      <span className="flag flag-unknown" style={{ width: size, height: size }} title={title}>
        ?
      </span>
    )
  }
  return <img className="flag" src={url} width={size} height={size} alt={title} title={title} draggable={false} />
}
