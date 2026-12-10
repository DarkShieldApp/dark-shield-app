import PermissionGuard from '../../../components/PermissionGuard';
import AbusePanel from './AbusePanel';
export const metadata = { title: 'Administración anti-abuso' };
export default function AbusePage() {
  return (
    <div className="reading">
      <PermissionGuard permission="users.read" returnTo="/admin/abuse">
        <AbusePanel />
      </PermissionGuard>
    </div>
  );
}
