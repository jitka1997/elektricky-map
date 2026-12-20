import { travelIcon, TravelMode } from '@/lib/travel'

interface Props {
  mode?: TravelMode
  className?: string
}

// Renders a travel mode's emoji.
const TravelModeIcon = ({ mode, className = '' }: Props) => (
  <span aria-hidden className={className}>
    {travelIcon(mode)}
  </span>
)

export default TravelModeIcon
