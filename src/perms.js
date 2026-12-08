// Role hierarchy helpers:
// user < moderator < staff < admin < platform_admin < super_admin
export const ROLES = ['user', 'moderator', 'staff', 'admin', 'platform_admin', 'super_admin'];
export const isSuperAdmin = (u) => u?.role === 'super_admin';
export const isPlatformAdmin = (u) => ['platform_admin', 'super_admin'].includes(u?.role);
export const isAdmin = (u) => ['admin', 'platform_admin', 'super_admin'].includes(u?.role);
export const isStaff = (u) => ['moderator', 'staff', 'admin', 'platform_admin', 'super_admin'].includes(u?.role);
