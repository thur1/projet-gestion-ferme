import { RotateCcw, TriangleAlert } from 'lucide-react'
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from './ui/button'
import { Card } from './ui/card'

interface State {
  error: Error | null
}

/** Évite l'écran blanc : une page en erreur n'emporte pas toute l'application. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Erreur d’affichage', error, info.componentStack)
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <Card className="mx-auto max-w-lg p-8 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-danger-soft text-danger">
          <TriangleAlert className="size-6" />
        </span>
        <h2 className="mt-4 text-lg font-semibold">Cette page a rencontré un problème</h2>
        <p className="mt-1 text-sm text-muted">Vos données ne sont pas affectées. Réessayez ou revenez au tableau de bord.</p>
        <div className="mt-6 flex justify-center gap-2">
          <Button variant="secondary" onClick={() => (window.location.href = '/')}>Tableau de bord</Button>
          <Button onClick={() => this.setState({ error: null })}><RotateCcw /> Réessayer</Button>
        </div>
      </Card>
    )
  }
}
