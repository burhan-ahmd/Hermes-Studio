import { Suspense, lazy } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { usePageTitle } from '@/hooks/use-page-title'
const MemoryBrowserScreen = lazy(async () => {
  const module = await import('@/screens/memory/memory-browser-screen')
  return { default: module.MemoryBrowserScreen }
})
export const Route = createFileRoute('/memory')({
  ssr: false,
  component: function MemoryRoute() {
    usePageTitle('Memory')
    return (
      <Suspense fallback={<div className="flex h-full items-center justify-center text-sm" style={{color:'var(--theme-muted)'}}>Loading memory…</div>}>
        <MemoryBrowserScreen />
      </Suspense>
    )
  },
})
