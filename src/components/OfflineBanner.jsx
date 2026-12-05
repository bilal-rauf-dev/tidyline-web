export function OfflineBanner({ isAuthenticated, offlineReady }) {
  return (
    <div className="offline-banner" role="status">
      You appear offline.
      {' '}{offlineReady ? 'An offline copy is available.' : 'Keep this page open. Reloading may need a connection.'}
      {' '}{isAuthenticated ? 'Task changes will sync when your connection returns.' : 'Guest tasks stay in this browser.'}
    </div>
  )
}
