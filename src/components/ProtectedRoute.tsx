import { Navigate, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "../hooks/useAuth";
import type { UserRole } from "../lib/types";
import Spinner from "./Spinner";

interface Props {
  children: ReactNode;
  roles?: UserRole[];
  /** Si true, un chauffeur non-approuvé est redirigé vers /driver (page d'attente) */
  requireDriverApproved?: boolean;
}

export default function ProtectedRoute({
  children,
  roles,
  requireDriverApproved,
}: Props) {
  const { authReady, loading, user, role, profile } = useAuth();
  const location = useLocation();

  if (loading || (user && !authReady)) return <Spinner />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  // Fail-closed : rôle requis mais pas encore chargé / absent → pas d'accès
  if (roles && roles.length > 0) {
    if (!role || !roles.includes(role)) {
      return <Navigate to="/" replace />;
    }
  }
  // Admin autorisé à publier un voyage (/driver/trips/new), mais l'accueil
  // chauffeur ne doit pas remplacer le tableau de bord admin.
  if (role === "admin" && location.pathname === "/driver") {
    return <Navigate to="/admin" replace />;
  }
  if (
    requireDriverApproved &&
    role === "driver" &&
    profile?.driver_status !== "approved"
  ) {
    return <Navigate to="/driver" replace />;
  }
  return <>{children}</>;
}
