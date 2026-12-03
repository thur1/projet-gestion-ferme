import { Compass } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/feedback'

export default function NotFound() {
  return (
    <Card>
      <EmptyState icon={Compass} title="Page introuvable" description="Le lien est peut-être erroné ou la page a été déplacée." action={<Link to="/"><Button>Retour au tableau de bord</Button></Link>} />
    </Card>
  )
}
