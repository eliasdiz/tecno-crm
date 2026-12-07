import { getSettings } from '@/lib/crm/settings.js'
import { requirePanel } from '@/lib/session.js'
import { PageTitle, plain } from '@/components/ui.jsx'
import SettingsForm from './SettingsForm.jsx'

export default async function ConfigPage() {
  const { storeId, store } = await requirePanel('config')
  const settings = { ...(await getSettings(storeId)), managerPhone: store.whatsapp.managerPhone }
  return (
    <div className="space-y-6">
      <PageTitle>Configuración</PageTitle>
      <SettingsForm settings={plain(settings)} />
    </div>
  )
}
