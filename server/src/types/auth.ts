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

export interface UserProfileRecord {
  id: string;
  email: string;
  fullName: string | null;
  role: UserRole;
  isVerified: boolean;
  canViewDashboard: boolean;
  createdAt: string;
}

export interface AuthenticatedUser extends UserProfileRecord {
  assignedStretchIds: number[];
  assignedPlazaIds: number[];
  assignedStretches: AssignedStretch[];
  assignedPlazas: AssignedPlaza[];
}
