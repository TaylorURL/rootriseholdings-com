import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/auth/AuthContext'
import { Skeleton, SkeletonRegion } from '../ui/Skeleton'

/**
 * Guards /app. Signed-out visitors go to sign-in carrying where they were headed, so they return
 * there. It waits for the saved session to load first, or a reload would look signed out.
 */
export default function RequireAuth() {
  const { isAuthenticated, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <SkeletonRegion
        label="Restoring your session"
        className="flex min-h-dvh flex-col gap-4 bg-bg p-6"
      >
        <Skeleton className="h-8 w-48 rounded-control" />
        <Skeleton className="h-64 w-full rounded-card" />
      </SkeletonRegion>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />
  }

  return <Outlet />
}
