import { useQueryClient } from '@tanstack/react-query'
import { Download, MapPin, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { handleApiError } from '@/components/forms/util'
import { Members } from '@/components/members'
import { PageHeader } from '@/components/page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Confirm } from '@/components/ui/confirm'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { useAuth } from '@/context/auth'
import { useFarm } from '@/context/farm'
import { useOrganizations } from '@/hooks/api'
import { api, ApiError, download } from '@/lib/api'
import { CURRENCIES } from '@/lib/labels'
import type { Farm, Organization, User } from '@/lib/types'

type Tab = 'profil' | 'fermes' | 'organisation' | 'membres' | 'exports'

function Profile() {
  const { user, setUser } = useAuth()
  const profile = useForm({ values: { first_name: user?.first_name ?? '', last_name: user?.last_name ?? '', phone: user?.phone ?? '' } })
  const password = useForm({ defaultValues: { current_password: '', new_password: '' } })
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title="Informations personnelles" description={user?.email} />
        <CardBody>
          <form
            className="space-y-4"
            onSubmit={profile.handleSubmit(async (v) => {
              try {
                setUser(await api.patch<User>('auth/me/', v))
                toast.success('Profil mis à jour')
              } catch (e) {
                handleApiError(e, profile.setError, ['first_name', 'last_name', 'phone'])
              }
            })}
          >
            <div className="grid grid-cols-2 gap-3">
              <Field label="Prénom"><Input {...profile.register('first_name')} /></Field>
              <Field label="Nom"><Input {...profile.register('last_name')} /></Field>
            </div>
            <Field label="Téléphone"><Input type="tel" {...profile.register('phone')} /></Field>
            <Button type="submit" loading={profile.formState.isSubmitting}>Enregistrer</Button>
          </form>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Mot de passe" description="Utilisez au moins 8 caractères." />
        <CardBody>
          <form
            className="space-y-4"
            onSubmit={password.handleSubmit(async (v) => {
              try {
                await api.post('auth/password/', v)
                password.reset()
                toast.success('Mot de passe modifié')
              } catch (e) {
                handleApiError(e, password.setError, ['current_password', 'new_password'])
              }
            })}
          >
            <Field label="Mot de passe actuel" error={password.formState.errors.current_password?.message}>
              <Input type="password" autoComplete="current-password" {...password.register('current_password', { required: true })} />
            </Field>
            <Field label="Nouveau mot de passe" error={password.formState.errors.new_password?.message}>
              <Input type="password" autoComplete="new-password" {...password.register('new_password', { required: true, minLength: { value: 8, message: '8 caractères minimum' } })} />
            </Field>
            <Button type="submit" loading={password.formState.isSubmitting}>Changer le mot de passe</Button>
          </form>
        </CardBody>
      </Card>
    </div>
  )
}

function FarmDialog({ open, onOpenChange, farm, orgs }: { open: boolean; onOpenChange: (o: boolean) => void; farm?: Farm; orgs: Organization[] }) {
  const qc = useQueryClient()
  const { select } = useFarm()
  const managed = orgs.filter((o) => o.role === 'owner' || o.role === 'manager')
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    values: farm
      ? { organization: farm.organization, name: farm.name, code: farm.code, location: farm.location, area_ha: farm.area_ha ?? '', description: farm.description }
      : { organization: managed[0]?.id ?? '', name: '', code: '', location: '', area_ha: '', description: '' },
  })
  const submit = handleSubmit(async (v) => {
    try {
      const body = { ...v, area_ha: v.area_ha === '' ? null : v.area_ha }
      const saved = farm ? await api.patch<Farm>(`farms/${farm.id}/`, body) : await api.post<Farm>('farms/', body)
      await qc.invalidateQueries({ queryKey: ['farms'] })
      if (!farm) select(saved.id)
      toast.success(farm ? 'Ferme mise à jour' : 'Ferme créée')
      onOpenChange(false)
    } catch (e) {
      handleApiError(e, setError, ['organization', 'name', 'code', 'location', 'area_ha'])
    }
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={farm ? `Modifier ${farm.name}` : 'Nouvelle ferme'} footer={<><Button variant="secondary" onClick={() => onOpenChange(false)}>Annuler</Button><Button onClick={submit} loading={isSubmitting}>Enregistrer</Button></>}>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        {!farm && (
          <Field label="Organisation" className="sm:col-span-2">
            <Select {...register('organization')}>
              {managed.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Nom" error={errors.name?.message} required><Input {...register('name', { required: 'Requis' })} /></Field>
        <Field label="Code court" hint="2-4 lettres"><Input maxLength={10} {...register('code')} /></Field>
        <Field label="Localisation"><Input {...register('location')} /></Field>
        <Field label="Surface"><Input type="number" step="0.01" {...register('area_ha')} suffix="ha" /></Field>
        <Field label="Description" className="sm:col-span-2"><Textarea rows={2} {...register('description')} /></Field>
      </form>
    </Dialog>
  )
}

function Farms({ orgs }: { orgs: Organization[] }) {
  const { farms, farm: current, select } = useFarm()
  const qc = useQueryClient()
  const [edit, setEdit] = useState<Farm | undefined>()
  const [open, setOpen] = useState(false)
  const canCreate = orgs.some((o) => o.role === 'owner' || o.role === 'manager')
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Fermes" description="Sites d’exploitation de vos organisations" action={canCreate && <Button size="sm" onClick={() => { setEdit(undefined); setOpen(true) }}><Plus /> Nouvelle ferme</Button>} />
      <ul className="mt-3 divide-y divide-border border-t border-border">
        {farms.map((f) => (
          <li key={f.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-sm font-bold text-primary">{(f.code || f.name).slice(0, 2).toUpperCase()}</span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 font-semibold">{f.name} {f.id === current?.id && <Badge tone="primary">Active</Badge>}</p>
              <p className="flex items-center gap-1 text-[13px] text-muted"><MapPin className="size-3.5" />{f.location || 'Non renseignée'} · {f.organization_name} · {f.buildings_count} bâtiment(s) · {f.active_batches} lot(s)</p>
            </div>
            <div className="flex gap-2">
              {f.id !== current?.id && <Button size="sm" variant="secondary" onClick={() => select(f.id)}>Ouvrir</Button>}
              {(f.role === 'owner' || f.role === 'manager') && <Button size="sm" variant="ghost" onClick={() => { setEdit(f); setOpen(true) }}><Pencil /> Modifier</Button>}
              {f.role === 'owner' && farms.length > 1 && (
                <Confirm
                  title={`Supprimer ${f.name} ?`}
                  description="Tous les lots, saisies, stocks et opérations de cette ferme seront définitivement supprimés."
                  onConfirm={async () => {
                    try {
                      await api.delete(`farms/${f.id}/`)
                      await qc.invalidateQueries({ queryKey: ['farms'] })
                      toast.success('Ferme supprimée')
                    } catch (e) {
                      toast.error((e as ApiError).message)
                    }
                  }}
                  trigger={(o) => <Button size="sm" variant="ghost" className="hover:text-danger" onClick={o}><Trash2 /></Button>}
                />
              )}
            </div>
          </li>
        ))}
      </ul>
      <FarmDialog open={open} onOpenChange={setOpen} farm={edit} orgs={orgs} />
    </Card>
  )
}

function OrganizationSettings({ org }: { org: Organization }) {
  const qc = useQueryClient()
  const isOwner = org.role === 'owner'
  const { register, handleSubmit, setError, formState } = useForm({ values: { name: org.name, currency: org.currency, legal_id: org.legal_id, address: org.address } })
  return (
    <Card>
      <CardHeader title="Organisation" description={`${org.farms_count} ferme(s) · ${org.members_count} membre(s)`} />
      <CardBody>
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={handleSubmit(async (v) => {
            try {
              await api.patch(`organizations/${org.id}/`, v)
              qc.invalidateQueries()
              toast.success('Organisation mise à jour')
            } catch (e) {
              handleApiError(e, setError, ['name', 'currency', 'legal_id', 'address'])
            }
          })}
        >
          <Field label="Raison sociale"><Input disabled={!isOwner} {...register('name')} /></Field>
          <Field label="Devise" hint="Modifiable tant qu’aucun montant n’est enregistré (les montants ne sont pas convertis)."><Select disabled={!isOwner} {...register('currency')}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <Field label="Identifiant légal" hint="SIRET, n° EDE, RCCM…"><Input disabled={!isOwner} {...register('legal_id')} /></Field>
          <Field label="Adresse"><Input disabled={!isOwner} {...register('address')} /></Field>
          {isOwner && <div className="sm:col-span-2"><Button type="submit" loading={formState.isSubmitting}>Enregistrer</Button></div>}
        </form>
      </CardBody>
    </Card>
  )
}

function Exports() {
  const { farmId, farm } = useFarm()
  const items = [
    { kind: 'registre-sanitaire', title: 'Registre sanitaire', text: 'Toutes les interventions : vaccins, traitements, délais d’attente.' },
    { kind: 'lots', title: 'Registre des lots', text: 'Effectifs, mortalité, alimentation, IC, GMQ, production et marge par lot.' },
    { kind: 'operations', title: 'Opérations financières', text: 'Journal des recettes et dépenses, compatible tableur.' },
  ]
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {items.map((it) => (
        <Card key={it.kind} className="flex flex-col p-5">
          <p className="font-semibold">{it.title}</p>
          <p className="mt-1 flex-1 text-[13px] text-muted">{it.text}</p>
          <Button
            variant="secondary"
            className="mt-4"
            onClick={() => download(`exports/${it.kind}.csv`, { farm: farmId }, `${it.kind}-${farm?.code || 'ferme'}.csv`).catch((e) => toast.error(e.message))}
          >
            <Download /> Télécharger (CSV)
          </Button>
        </Card>
      ))}
    </div>
  )
}

export default function SettingsPage() {
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab) ?? 'profil'
  const { farm, full } = useFarm()
  const { data: orgs = [] } = useOrganizations()
  const org = orgs.find((o) => o.id === farm?.organization) ?? orgs[0]

  return (
    <>
      <PageHeader title="Paramètres" description="Compte, fermes, organisation, équipe et exports." />
      <div className="mb-5 overflow-x-auto">
        <Segmented
          value={tab}
          onChange={(t) => setParams({ tab: t })}
          options={[
            { value: 'profil', label: 'Mon profil' },
            { value: 'fermes', label: 'Fermes' },
            { value: 'organisation', label: 'Organisation' },
            { value: 'membres', label: 'Membres' },
            ...(full ? [{ value: 'exports' as Tab, label: 'Exports' }] : []),
          ]}
        />
      </div>
      {tab === 'profil' && <Profile />}
      {tab === 'fermes' && <Farms orgs={orgs} />}
      {tab === 'organisation' && org && <OrganizationSettings org={org} />}
      {tab === 'membres' && org && <Members org={org} />}
      {tab === 'exports' && full && <Exports />}
    </>
  )
}
