export type UserRole = 'admin' | 'ihmcl' | 'toll_plaza';

export interface AssignedStretch {
  id: number;
  stretchCode: string;
  stretchName: string | null;
}

export interface AssignedPlaza {
  plazaId: number;
  stretchId: number;
  stretchCode: string;
  plazaOrder: number;
  plazaName: string;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string | null;
  role: UserRole;
  isVerified: boolean;
  canViewDashboard: boolean;
  createdAt: string;
  assignedStretchIds: number[];
  assignedPlazaIds: number[];
  assignedStretches: AssignedStretch[];
  assignedPlazas: AssignedPlaza[];
}

export interface StretchRecord {
  id: number;
  stretchCode: string;
  stretchName: string | null;
  createdAt: string;
}

export interface PlazaRecord {
  plazaId: number;
  stretchId: number;
  stretchCode: string;
  plazaOrder: number;
  plazaName: string;
}
