import { Navigate } from "react-router-dom";
import type { ReactNode } from "react";
import { useAgency } from "../lib/agency/useAgency";
import { hasPerm } from "../lib/agency/rules";
import type { AgencyPerm } from "../lib/agency/types";
import { postAgencyLoginPath } from "../lib/agency/store";
import Spinner from "./Spinner";

interface Props {
  children: ReactNode;
  /** Permission requise (null = tout staff actif) */
  perm?: AgencyPerm | null;
  /** Réservé au rôle admin d'agence */
  adminOnly?: boolean;
}

/** Garde de route espace agence (ne se fie pas seulement au menu). */
export default function AgencyPermRoute({
  children,
  perm = null,
  adminOnly = false,
}: Props) {
  const { staff, agency, loading } = useAgency();

  if (loading) return <Spinner />;
  if (!staff || !agency || agency.status !== "approved" || !staff.active) {
    return <Navigate to="/login" replace />;
  }
  if (adminOnly && staff.role !== "admin") {
    return <Navigate to={postAgencyLoginPath(staff)} replace />;
  }
  if (perm && !hasPerm(staff, perm)) {
    return <Navigate to={postAgencyLoginPath(staff)} replace />;
  }
  return <>{children}</>;
}
