import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarClock, Copy, Eye, Pencil, ShieldCheck, Trash2, UserPlus, Wallet, Wrench, Crown, type LucideIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { SpeciesIcon } from '@/components/species'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { Confirm } from '@/components/ui/confirm'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { Table, Td, Th, Tr } from '@/components/ui/table'
import { useAuth } from '@/context/auth'
import { useFarm } from '@/context/farm'
import { useMembers } from '@/hooks/api'
import { api, ApiError } from '@/lib/api'
import { cn } from '@/lib/cn'
import { date, relative } from '@/lib/format'
import { ROLE_LABEL } from '@/lib/labels'
import type { Batch, Member, Organization, Paginated, Role } from '@/lib/types'

const ROLES: { value: Role; icon: LucideIcon; title: string; can: string[]; cannot?: string }[] = [
  { value: 'owner', icon: Crown, title: 'Propriétaire', can: ['Tous les droits', 'Gère les membres et l’organisation'], cannot: 'Toujours sur toute l’organisation' },
  { value: 'manager', icon: ShieldCheck, title: 'Gestionnaire', can: ['Crée et modifie lots, bâtiments, stocks', 'Ventes, finances, personnel', 'Invite opérateurs et lecteurs'] },
  { value: 'worker', icon: Wrench, title: 'Opérateur', can: ['Saisie du jour, soins, reproduction', 'Sorties de stock vers ses lots'], cannot: 'Ne crée ni ne supprime de lot' },
  { value: 'viewer', icon: Eye, title: 'Lecteur', can: ['Consulte les données de son périmètre'], cannot: 'Aucune modification (ex. vétérinaire, conseiller)' },
]

type ScopeKind = 'all' | 'farms' | 'batches'

function MemberDialog({
  open,
  onOpenChange,
  org,
  member,
  actorRole,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  org: Organization
  member?: Member
  actorRole: Role
}) {
  const qc = useQueryClient()
  const { farms } = useFarm()
  const orgFarms = farms.filter((f) => f.organization === org.id)
  const { data: allBatches = [] } = useQuery({
    queryKey: ['batches', 'org', org.id],
    queryFn: () => api.get<Paginated<Batch>>('batches/', { page_size: 500 }),
    select: (d) => d.results.filter((b) => orgFarms.some((f) => f.id === b.farm)),
    enabled: open,
  })

  const [email, setEmail] = useState(member?.email ?? '')
  const [firstName, setFirstName] = useState('')
  const [role, setRole] = useState<Role>(member?.role ?? 'worker')
  const [scopeKind, setScopeKind] = useState<ScopeKind>(member?.batches.length ? 'batches' : member?.farms.length ? 'farms' : 'all')
  const [farmIds, setFarmIds] = useState<string[]>(member?.farms ?? [])
  const [batchIds, setBatchIds] = useState<string[]>(member?.batches ?? [])
  const [finance, setFinance] = useState<boolean | null>(member ? member.can_view_finances : null)
  const [expires, setExpires] = useState(member?.expires_at ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState<Member | null>(null)

  const effectiveFinance = role === 'owner' ? true : finance ?? (role === 'manager')
  const roles = ROLES.filter((r) => actorRole === 'owner' || r.value === 'worker' || r.value === 'viewer')
  const toggle = (list: string[], set: (v: string[]) => void, id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id])
  const byFarm = useMemo(
    () => orgFarms.map((f) => ({ farm: f, batches: allBatches.filter((b) => b.farm === f.id && (b.status === 'active' || batchIds.includes(b.id))) })),
    [orgFarms, allBatches, batchIds],
  )

  const submit = async () => {
    setBusy(true)
    setErrors({})
    const body = {
      ...(member ? {} : { email, first_name: firstName }),
      role,
      farms: role !== 'owner' && scopeKind === 'farms' ? farmIds : [],
      batches: role !== 'owner' && scopeKind === 'batches' ? batchIds : [],
      can_view_finances: effectiveFinance,
      expires_at: expires || null,
    }
    try {
      const url = `organizations/${org.id}/members/`
      const res = member ? await api.patch<Member>(`${url}${member.id}/`, body) : await api.post<Member>(url, body)
      qc.invalidateQueries({ queryKey: ['members', org.id] })
      if (res.temporary_password) setCreated(res)
      else {
        toast.success(member ? 'Droits mis à jour' : `${res.full_name} a été ajouté`)
        onOpenChange(false)
      }
    } catch (e) {
      const err = e as ApiError
      setErrors(err.fieldErrors)
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (created) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange} title="Compte créé" size="sm" footer={<Button onClick={() => onOpenChange(false)}>Terminé</Button>}>
        <p className="text-sm text-muted">Transmettez ces identifiants à <strong className="text-fg">{created.full_name}</strong>. Le mot de passe ne sera plus affiché ; il pourra le changer dans son profil.</p>
        <div className="mt-4 space-y-2 rounded-xl bg-surface-2 p-4 font-mono text-[13px] ring-1 ring-border">
          <p>{created.email}</p>
          <p className="flex items-center justify-between">
            {created.temporary_password}
            <Button size="sm" variant="ghost" onClick={() => { navigator.clipboard?.writeText(created.temporary_password ?? ''); toast.success('Copié') }}><Copy /> Copier</Button>
          </p>
        </div>
        <p className="mt-3 text-xs text-subtle">Accès : {ROLE_LABEL[created.role]} · {created.scope}{created.expires_at ? ` · jusqu’au ${date(created.expires_at)}` : ''}</p>
      </Dialog>
    )
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={member ? `Droits de ${member.full_name}` : 'Ajouter un membre'}
      description="Le rôle définit ce que la personne peut faire ; le périmètre, sur quoi."
      footer={<><Button variant="secondary" onClick={() => onOpenChange(false)}>Annuler</Button><Button onClick={submit} loading={busy}>{member ? 'Enregistrer' : 'Ajouter'}</Button></>}
    >
      <div className="space-y-6">
        {!member && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="E-mail" error={errors.email} required><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="prenom@exemple.com" /></Field>
            <Field label="Prénom" hint="Si la personne n’a pas encore de compte"><Input value={firstName} onChange={(e) => setFirstName(e.target.value)} /></Field>
          </div>
        )}

        <section>
          <p className="mb-2 text-[13px] font-semibold">1. Rôle</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {roles.map((r) => (
              <button
                key={r.value}
                type="button"
                onClick={() => setRole(r.value)}
                className={cn('rounded-xl border p-3 text-left transition', role === r.value ? 'border-primary bg-primary-soft ring-1 ring-primary/30' : 'border-border hover:bg-surface-2')}
              >
                <p className="flex items-center gap-2 text-sm font-semibold"><r.icon className="size-4 text-primary" /> {r.title}</p>
                <ul className="mt-1 space-y-0.5 text-xs text-muted">
                  {r.can.map((c) => <li key={c}>✓ {c}</li>)}
                  {r.cannot && <li className="text-subtle">— {r.cannot}</li>}
                </ul>
              </button>
            ))}
          </div>
          {errors.role && <p className="mt-1 text-xs font-medium text-danger">{errors.role}</p>}
        </section>

        {role !== 'owner' && (
          <section>
            <p className="mb-2 text-[13px] font-semibold">2. Périmètre</p>
            <Segmented
              value={scopeKind}
              onChange={setScopeKind}
              options={[
                { value: 'all', label: 'Toute l’organisation' },
                { value: 'farms', label: 'Certaines fermes' },
                { value: 'batches', label: 'Certains lots' },
              ]}
            />
            {scopeKind === 'farms' && (
              <div className="mt-3 flex flex-wrap gap-2">
                {orgFarms.map((f) => (
                  <button type="button" key={f.id} onClick={() => toggle(farmIds, setFarmIds, f.id)} className={cn('rounded-xl border px-3 py-2 text-[13px] transition', farmIds.includes(f.id) ? 'border-primary bg-primary-soft text-primary' : 'border-border hover:bg-surface-2')}>
                    {f.name}
                  </button>
                ))}
              </div>
            )}
            {scopeKind === 'batches' && (
              <div className="mt-3 space-y-3">
                {byFarm.filter((g) => g.batches.length).map(({ farm, batches }) => (
                  <div key={farm.id}>
                    <p className="mb-1.5 text-xs font-medium text-subtle">{farm.name}</p>
                    <div className="flex flex-wrap gap-2">
                      {batches.map((b) => (
                        <button type="button" key={b.id} onClick={() => toggle(batchIds, setBatchIds, b.id)} className={cn('flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-[13px] transition', batchIds.includes(b.id) ? 'border-primary bg-primary-soft text-primary' : 'border-border hover:bg-surface-2')}>
                          <SpeciesIcon category={b.species_category} size="sm" className="size-5 rounded-md [&_svg]:size-3" />
                          {b.code}
                          <span className="text-xs text-subtle">{b.name || b.species_name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <p className="mt-2 text-xs text-muted">
              {scopeKind === 'all' && 'Accès à toutes les fermes, y compris celles créées plus tard.'}
              {scopeKind === 'farms' && 'Accès complet aux fermes choisies (lots, bâtiments, stocks).'}
              {scopeKind === 'batches' && 'Ne voit que ces lots et leurs données ; les stocks de la ferme sont consultables pour les saisies.'}
            </p>
            {errors.farms && <p className="mt-1 text-xs font-medium text-danger">{errors.farms}</p>}
          </section>
        )}

        <section className="grid gap-4 sm:grid-cols-2">
          <label className={cn('flex items-start gap-3 rounded-xl border border-border p-3', role === 'owner' && 'opacity-60')}>
            <input type="checkbox" className="mt-0.5 size-4 accent-[hsl(var(--primary))]" disabled={role === 'owner'} checked={effectiveFinance} onChange={(e) => setFinance(e.target.checked)} />
            <span>
              <span className="flex items-center gap-1.5 text-sm font-semibold"><Wallet className="size-4 text-primary" /> Accès aux finances</span>
              <span className="text-xs text-muted">Montants, ventes, marges, salaires. Sinon : données techniques uniquement.</span>
            </span>
          </label>
          <Field label="Accès jusqu’au (optionnel)" hint="Pour un vétérinaire, un stagiaire, un saisonnier…" error={errors.expires_at}>
            <Input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
          </Field>
        </section>
      </div>
    </Dialog>
  )
}

export function Members({ org }: { org: Organization }) {
  const qc = useQueryClient()
  const { user } = useAuth()
  const { full } = useFarm()
  const { data = [] } = useMembers(org.id)
  const [dialog, setDialog] = useState<{ open: boolean; member?: Member }>({ open: false })
  const actorRole = org.role
  const canManage = (actorRole === 'owner' || actorRole === 'manager') && full
  const editable = (m: Member) => canManage && m.user !== user?.id && (actorRole === 'owner' || (m.role !== 'owner' && m.role !== 'manager'))

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Membres et droits"
        description="Rôle, périmètre (fermes ou lots), accès aux finances et durée d’accès de chaque personne."
        action={canManage && <Button size="sm" onClick={() => setDialog({ open: true })}><UserPlus /> Ajouter</Button>}
      />
      <div className="mt-3">
        <Table>
          <thead><tr><Th>Membre</Th><Th>Rôle</Th><Th>Périmètre</Th><Th>Finances</Th><Th>Dernière connexion</Th><Th /></tr></thead>
          <tbody>
            {data.map((m) => (
              <Tr key={m.id} className={cn(m.is_expired && 'opacity-60')}>
                <Td>
                  <p className="font-medium">{m.full_name}{m.user === user?.id && <span className="ml-1.5 text-xs text-subtle">(vous)</span>}</p>
                  <p className="text-xs text-muted">{m.email}</p>
                </Td>
                <Td><Badge tone={m.role === 'owner' ? 'primary' : m.role === 'manager' ? 'info' : 'neutral'}>{ROLE_LABEL[m.role]}</Badge></Td>
                <Td className="max-w-[260px] whitespace-normal text-[13px]">
                  {m.scope}
                  {m.expires_at && (
                    <p className={cn('mt-0.5 flex items-center gap-1 text-xs', m.is_expired ? 'text-danger' : 'text-warning')}>
                      <CalendarClock className="size-3.5" /> {m.is_expired ? 'Expiré le' : 'Jusqu’au'} {date(m.expires_at)}
                    </p>
                  )}
                </Td>
                <Td>{m.role === 'owner' || m.can_view_finances ? <Badge tone="success">Oui</Badge> : <Badge>Non</Badge>}</Td>
                <Td className="text-muted">{m.last_login ? relative(m.last_login) : 'Jamais'}</Td>
                <Td align="right">
                  {editable(m) && (
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" className="size-8" aria-label="Modifier les droits" onClick={() => setDialog({ open: true, member: m })}><Pencil /></Button>
                      <Confirm
                        title={`Retirer ${m.full_name} ?`}
                        description="La personne perd immédiatement l’accès. Son historique de saisies est conservé."
                        confirmLabel="Retirer"
                        onConfirm={async () => {
                          try {
                            await api.delete(`organizations/${org.id}/members/${m.id}/`)
                            qc.invalidateQueries({ queryKey: ['members', org.id] })
                            toast.success('Membre retiré')
                          } catch (e) {
                            toast.error((e as ApiError).message)
                          }
                        }}
                        trigger={(o) => <Button variant="ghost" size="icon" className="size-8 hover:text-danger" aria-label="Retirer" onClick={o}><Trash2 /></Button>}
                      />
                    </div>
                  )}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </div>
      <div className="grid gap-3 border-t border-border bg-surface-2/50 p-5 sm:grid-cols-2 lg:grid-cols-4">
        {ROLES.map((r) => (
          <div key={r.value}>
            <p className="flex items-center gap-1.5 text-[13px] font-semibold"><r.icon className="size-3.5 text-primary" /> {r.title}</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted">{r.can.join(' · ')}</p>
          </div>
        ))}
      </div>
      {dialog.open && (
        <MemberDialog
          key={dialog.member?.id ?? 'new'}
          open={dialog.open}
          onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))}
          org={org}
          member={dialog.member}
          actorRole={actorRole}
        />
      )}
    </Card>
  )
}
