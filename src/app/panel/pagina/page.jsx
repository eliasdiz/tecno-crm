import { requirePanel } from '@/lib/session.js'
import { PageTitle, plain } from '@/components/ui.jsx'
import { contentToForm } from '@/lib/storeContent.js'
import { storeUrl } from '@/lib/stores.js'
import BrandForm from '../config/BrandForm.jsx'
import PageEditor from './PageEditor.jsx'

// "Mi página": el dueño edita su landing con formularios (sin JSON).
export default async function PagePage() {
  const { store } = await requirePanel('pagina')
  return (
    <div>
      <PageTitle>Mi página</PageTitle>
      <PageEditor
        initial={plain(contentToForm(store))}
        storeUrl={`/${store._id}`}
        publicUrl={storeUrl(store)}
        brandSection={<BrandForm name={store.name} primary={store.landing?.theme?.primary ?? ''} logo={store.landing?.logo ?? ''} />}
      />
    </div>
  )
}
